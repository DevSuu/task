import SwiftUI

struct CreateEventSheet: View {
    @EnvironmentObject var auth: AuthManager
    @Environment(\.dismiss) private var dismiss

    let rooms: [RoomItem]
    var preselectedRoomId: String? = nil
    var onCreated: () -> Void

    @State private var title: String = ""
    @State private var chair: String = ""
    @State private var description: String = ""
    @State private var startDate: Date = Date()
    @State private var endDate: Date = Calendar.current.date(byAdding: .hour, value: 1, to: Date()) ?? Date()
    @State private var participantCount: Int = 6
    @State private var selectedRoomId: String = ""
    @State private var meetingLink: String = ""
    @State private var isPrivate: Bool = false
    @State private var members: [SimpleUser] = []
    @State private var selectedAttendeeIds: Set<String> = []
    @State private var suggestionNote: String?
    @State private var swapProposal: SwapProposalItem?
    @State private var isSuggesting: Bool = false
    @State private var isSubmitting: Bool = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Thông tin lịch họp") {
                    TextField("Tiêu đề cuộc họp *", text: $title)
                    TextField("Người chủ trì (Chair)", text: $chair)
                    DatePicker("Bắt đầu", selection: $startDate)
                    DatePicker("Kết thúc", selection: $endDate)
                    Stepper("Số người dự kiến: \(participantCount)", value: $participantCount, in: 1...200)
                }

                Section("Phòng họp & Trợ lý đề xuất") {
                    Picker("Chọn phòng", selection: $selectedRoomId) {
                        Text("Không chọn phòng (Họp Online)").tag("")
                        ForEach(rooms) { room in
                            Text("\(room.name) (\(room.capacity) chỗ)").tag(room.id)
                        }
                    }

                    Button {
                        Task { await suggestRoom() }
                    } label: {
                        HStack {
                            Image(systemName: "wand.and.stars")
                            Text(isSuggesting ? "Đang phân tích phòng trống..." : "Gợi ý phòng thông minh")
                        }
                        .foregroundColor(AppTheme.primary)
                    }
                    .disabled(isSuggesting)

                    if let note = suggestionNote {
                        Text(note)
                            .font(.caption)
                            .foregroundColor(AppTheme.success)
                    }
                    if let swap = swapProposal {
                        Text("Có thể đề xuất đổi phòng với cuộc họp \"\(swap.smallEventTitle)\" (\(swap.targetRoom.name) ⇄ \(swap.fallbackRoom.name)) sau khi tạo lịch.")
                            .font(.caption2)
                            .foregroundColor(AppTheme.warning)
                    }

                    TextField("Link họp trực tuyến (Google Meet / Zoom)", text: $meetingLink)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                }

                if !members.isEmpty {
                    Section("Thành viên tham dự (\(selectedAttendeeIds.count))") {
                        ForEach(members.prefix(30)) { u in
                            Button {
                                if selectedAttendeeIds.contains(u.id) {
                                    selectedAttendeeIds.remove(u.id)
                                } else {
                                    selectedAttendeeIds.insert(u.id)
                                }
                            } label: {
                                HStack {
                                    Text(u.name ?? u.email ?? u.id).foregroundColor(AppTheme.textPrimary)
                                    Spacer()
                                    if selectedAttendeeIds.contains(u.id) {
                                        Image(systemName: "checkmark.circle.fill").foregroundColor(AppTheme.primary)
                                    }
                                }
                            }
                        }
                    }
                }

                Section("Ghi chú & Quyền riêng tư") {
                    TextField("Nội dung chuẩn bị...", text: $description, axis: .vertical)
                        .lineLimit(2...5)
                    Toggle("Lịch họp riêng tư", isOn: $isPrivate)
                }

                if let err = errorMessage {
                    Section {
                        Text(err).font(.caption).foregroundColor(AppTheme.danger)
                    }
                }
            }
            .navigationTitle("Trợ lý Lên lịch")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Hủy") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(isSubmitting ? "Đang tạo..." : "Tạo") {
                        Task { await createEvent() }
                    }
                    .disabled(isSubmitting || title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .task {
                if selectedRoomId.isEmpty, let pre = preselectedRoomId, !pre.isEmpty {
                    selectedRoomId = pre
                }
                if let dir: DirectoryResponse = try? await APIClient.shared.request("/api/directory", baseURL: auth.serverURL, token: auth.token) {
                    members = dir.members
                }
            }
        }
    }

    private func suggestRoom() async {
        guard let token = auth.token else { return }
        isSuggesting = true
        suggestionNote = nil
        swapProposal = nil
        defer { isSuggesting = false }

        let body = RoomSuggestRequest(
            startTime: DateFormatting.isoString(from: startDate),
            endTime: DateFormatting.isoString(from: endDate),
            participantCount: participantCount,
            selectedRoomId: selectedRoomId.isEmpty ? nil : selectedRoomId
        )

        do {
            let res: RoomSuggestResponse = try await APIClient.shared.request(
                "/api/calendar/rooms",
                method: "POST",
                body: body,
                baseURL: auth.serverURL,
                token: token
            )
            swapProposal = res.swapProposal
            if let suggested = res.suggestedRoom {
                selectedRoomId = suggested.id
                suggestionNote = "Đề xuất phòng tối ưu: \(suggested.name) (\(suggested.capacity) chỗ)"
            } else if let alt = res.alternativeRoom {
                selectedRoomId = alt.id
                suggestionNote = "Phòng đã chọn bị trùng. Đã chuyển sang phòng thay thế: \(alt.name)"
            } else if res.capacityWarning == true {
                suggestionNote = "Cảnh báo: Sức chứa phòng hiện tại nhỏ hơn số người tham gia."
            } else {
                suggestionNote = selectedRoomId.isEmpty ? "Hiện không còn phòng trống khung giờ này." : "Phòng bạn chọn đang trống & phù hợp!"
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func createEvent() async {
        guard let token = auth.token else { return }
        let cleanTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanTitle.isEmpty, endDate > startDate else {
            errorMessage = "Vui lòng kiểm tra tiêu đề và thời gian kết thúc."
            return
        }

        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }

        let body = CreateEventRequest(
            title: cleanTitle,
            description: description.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : description,
            startTime: DateFormatting.isoString(from: startDate),
            endTime: DateFormatting.isoString(from: endDate),
            chair: chair.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : chair,
            isPrivate: isPrivate,
            meetingLink: meetingLink.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : meetingLink,
            roomId: selectedRoomId.isEmpty ? nil : selectedRoomId,
            attendeeIds: Array(selectedAttendeeIds)
        )

        do {
            let created: CalendarEventItem = try await APIClient.shared.request(
                "/api/calendar/events",
                method: "POST",
                body: body,
                baseURL: auth.serverURL,
                token: token
            )
            if let swap = swapProposal {
                let _: EmptyResponse? = try? await APIClient.shared.request(
                    "/api/calendar/swaps",
                    method: "POST",
                    body: CreateSwapRequest(
                        largeEventId: created.id,
                        smallEventId: swap.smallEventId,
                        targetRoomId: swap.targetRoom.id,
                        fallbackRoomId: swap.fallbackRoom.id
                    ),
                    baseURL: auth.serverURL,
                    token: token
                )
            }
            onCreated()
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

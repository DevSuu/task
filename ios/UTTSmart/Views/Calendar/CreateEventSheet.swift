import SwiftUI

struct CreateEventSheet: View {
    @EnvironmentObject var auth: AuthManager
    @Environment(\.dismiss) private var dismiss

    let rooms: [RoomItem]
    var onCreated: () -> Void

    @State private var title: String = ""
    @State private var descriptionText: String = ""
    @State private var startTime: Date = Date().addingTimeInterval(3600)
    @State private var endTime: Date = Date().addingTimeInterval(7200)
    @State private var selectedRoomId: String = ""
    @State private var participantCount: Int = 6
    @State private var meetingLink: String = ""
    @State private var isPrivate: Bool = false
    @State private var suggestionNote: String?
    @State private var isSubmitting: Bool = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Thông tin lịch họp") {
                    TextField("Tên cuộc họp / sự kiện *", text: $title)
                    TextField("Ghi chú / Nội dung", text: $descriptionText, axis: .vertical)
                        .lineLimit(2...5)
                    TextField("Link họp trực tuyến (nếu có)", text: $meetingLink)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                    Toggle("Lịch riêng tư", isOn: $isPrivate)
                }

                Section("Thời gian") {
                    DatePicker("Bắt đầu", selection: $startTime, displayedComponents: [.date, .hourAndMinute])
                    DatePicker("Kết thúc", selection: $endTime, displayedComponents: [.date, .hourAndMinute])
                    Stepper("Số người dự kiến: \(participantCount)", value: $participantCount, in: 1...200)
                }

                Section("Phòng họp") {
                    Picker("Chọn phòng", selection: $selectedRoomId) {
                        Text("Không đặt phòng (Trực tuyến)").tag("")
                        ForEach(rooms) { room in
                            Text("\(room.name) (\(room.capacity) chỗ)").tag(room.id)
                        }
                    }

                    Button {
                        Task { await suggestRoom() }
                    } label: {
                        Label("Gợi ý phòng trống thông minh", systemImage: "wand.and.stars")
                            .foregroundColor(AppTheme.info)
                    }

                    if let note = suggestionNote {
                        Text(note)
                            .font(.caption)
                            .foregroundColor(AppTheme.success)
                    }
                }

                if let err = errorMessage {
                    Section {
                        Text(err)
                            .foregroundColor(AppTheme.danger)
                            .font(.caption)
                    }
                }
            }
            .navigationTitle("Đặt lịch & Phòng họp")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Hủy") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Đặt lịch") {
                        Task { await submit() }
                    }
                    .disabled(isSubmitting || title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
        }
    }

    private func suggestRoom() async {
        guard let token = auth.token else { return }
        errorMessage = nil
        do {
            let res: RoomSuggestResponse = try await APIClient.shared.request(
                "/api/calendar/rooms",
                method: "POST",
                body: RoomSuggestRequest(
                    startTime: DateFormatting.isoString(from: startTime),
                    endTime: DateFormatting.isoString(from: endTime),
                    participantCount: participantCount,
                    selectedRoomId: selectedRoomId.isEmpty ? nil : selectedRoomId
                ),
                baseURL: auth.serverURL,
                token: token
            )
            if let room = res.suggestedRoom ?? res.alternativeRoom {
                selectedRoomId = room.id
                suggestionNote = "Đã chọn phòng phù hợp: \(room.name) (\(room.capacity) chỗ)"
            } else {
                suggestionNote = "Phòng đang chọn còn trống hoặc chưa cần đổi."
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func submit() async {
        guard let token = auth.token else { return }
        guard endTime > startTime else {
            errorMessage = "Thời gian kết thúc phải sau thời gian bắt đầu."
            return
        }

        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }

        let payload = CreateEventRequest(
            title: title.trimmingCharacters(in: .whitespacesAndNewlines),
            description: descriptionText.trimmingCharacters(in: .whitespacesAndNewlines),
            startTime: DateFormatting.isoString(from: startTime),
            endTime: DateFormatting.isoString(from: endTime),
            isPrivate: isPrivate,
            meetingLink: meetingLink.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : meetingLink,
            roomId: selectedRoomId.isEmpty ? nil : selectedRoomId,
            attendeeIds: []
        )

        do {
            let _: CalendarEventItem = try await APIClient.shared.request(
                "/api/calendar/events",
                method: "POST",
                body: payload,
                baseURL: auth.serverURL,
                token: token
            )
            onCreated()
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

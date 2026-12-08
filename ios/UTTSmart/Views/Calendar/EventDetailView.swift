import SwiftUI

struct EventDetailView: View {
    @EnvironmentObject var auth: AuthManager
    @Environment(\.dismiss) private var dismiss

    @State var event: CalendarEventItem
    var onChanged: () -> Void

    @State private var announcementText: String = ""
    @State private var feedback: String?
    @State private var errorMessage: String?
    @State private var isBusy: Bool = false

    private var canManage: Bool {
        auth.currentUser?.isAdmin == true || auth.currentUser?.id == event.organizerId
    }

    private var isRoomApprover: Bool {
        auth.currentUser?.isAdmin == true || auth.currentUser?.id == event.room?.approverId
    }

    var body: some View {
        ZStack {
            AppTheme.background.ignoresSafeArea()

            GeometryReader { geo in
                ScrollView(.vertical, showsIndicators: true) {
                    VStack(alignment: .leading, spacing: 16) {
                        VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            StatusPill(text: event.approvalStatus ?? "APPROVED", color: AppTheme.info)
                            Spacer()
                            if event.isPrivate == true {
                                StatusPill(text: "Riêng tư", color: AppTheme.textSecondary)
                            }
                        }

                        Text(event.title)
                            .font(.title3.bold())
                            .foregroundColor(AppTheme.textPrimary)

                        Label(DateFormatting.formatTimeRange(start: event.startTime, end: event.endTime), systemImage: "clock")
                            .font(.subheadline.weight(.semibold))
                            .foregroundColor(AppTheme.primary)

                        if let roomName = event.room?.name {
                            Label(roomName, systemImage: "building.2.fill")
                                .font(.subheadline)
                                .foregroundColor(AppTheme.success)
                        }

                        if let link = event.meetingLink, let url = URL(string: link) {
                            Link(destination: url) {
                                Label("Tham gia họp trực tuyến", systemImage: "video.fill")
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundColor(AppTheme.info)
                            }
                        }

                        if let desc = event.description, !desc.isEmpty {
                            Text(desc)
                                .font(.subheadline)
                                .foregroundColor(AppTheme.textSecondary)
                        }
                    }
                    .padding(16)
                    .background(AppTheme.surface)
                    .cornerRadius(14)
                    .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))

                    // RSVP card
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Phản hồi tham dự (RSVP)")
                            .font(.headline)
                        HStack(spacing: 8) {
                            rsvpBtn(status: "ACCEPTED", title: "Tham gia", color: AppTheme.success)
                            rsvpBtn(status: "TENTATIVE", title: "Có thể", color: AppTheme.warning)
                            rsvpBtn(status: "DECLINED", title: "Từ chối", color: AppTheme.danger)
                        }
                    }
                    .padding(16)
                    .background(AppTheme.surface)
                    .cornerRadius(14)

                    if isRoomApprover && event.approvalStatus == "PENDING_ROOM_APPROVAL" {
                        VStack(alignment: .leading, spacing: 10) {
                            Text("Phê duyệt sử dụng phòng họp")
                                .font(.headline)
                                .foregroundColor(AppTheme.warning)
                            HStack(spacing: 10) {
                                Button("Duyệt phòng") {
                                    Task { await setRoomApproval("APPROVED") }
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(AppTheme.success)

                                Button("Từ chối", role: .destructive) {
                                    Task { await setRoomApproval("CANCELLED") }
                                }
                                .buttonStyle(.bordered)
                            }
                        }
                        .padding(16)
                        .background(AppTheme.surface)
                        .cornerRadius(14)
                    }

                    if canManage && event.approvalStatus != "CANCELLED" {
                        VStack(alignment: .leading, spacing: 10) {
                            Text("Gửi thông báo tới thành viên")
                                .font(.headline)
                            TextField("Nội dung thông báo cuộc họp...", text: $announcementText, axis: .vertical)
                                .padding(10)
                                .background(AppTheme.surfaceElevated)
                                .cornerRadius(10)
                            HStack {
                                Button("Gửi thông báo") {
                                    Task { await sendAnnouncement() }
                                }
                                .buttonStyle(.borderedProminent)
                                .disabled(isBusy || announcementText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)

                                Spacer()

                                Button("Hủy cuộc họp", role: .destructive) {
                                    Task { await cancelMeeting() }
                                }
                                .buttonStyle(.bordered)
                            }
                        }
                        .padding(16)
                        .background(AppTheme.surface)
                        .cornerRadius(14)
                    }

                    if let fb = feedback {
                        Text(fb).font(.caption.weight(.bold)).foregroundColor(AppTheme.success)
                    }
                    if let err = errorMessage {
                        Text(err).font(.caption).foregroundColor(AppTheme.danger)
                    }
                    }
                    .padding(16)
                    .frame(width: geo.size.width, alignment: .topLeading)
                    .clipped()
                }
                .frame(width: geo.size.width, height: geo.size.height)
            }
        }
        .navigationTitle("Chi tiết Cuộc họp")
        .navigationBarTitleDisplayMode(.inline)
        .task { await reloadDetail() }
    }

    private func rsvpBtn(status: String, title: String, color: Color) -> some View {
        Button {
            Task { await sendRsvp(status) }
        } label: {
            Text(title)
                .font(.caption.weight(.bold))
                .frame(maxWidth: .infinity)
                .padding(.vertical, 10)
                .background(color.opacity(0.2))
                .foregroundColor(color)
                .cornerRadius(10)
        }
        .disabled(isBusy)
    }

    private func reloadDetail() async {
        guard let token = auth.token else { return }
        if let fresh: CalendarEventItem = try? await APIClient.shared.request(
            "/api/calendar/events/\(event.id)",
            baseURL: auth.serverURL,
            token: token
        ) {
            event = fresh
        }
    }

    private func sendRsvp(_ status: String) async {
        guard let token = auth.token else { return }
        isBusy = true
        defer { isBusy = false }
        do {
            try await APIClient.shared.send(
                "/api/calendar/events/\(event.id)/rsvp",
                method: "POST",
                body: EventRsvpRequest(status: status),
                baseURL: auth.serverURL,
                token: token
            )
            feedback = "Đã cập nhật trạng thái tham dự."
            onChanged()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func setRoomApproval(_ status: String) async {
        guard let token = auth.token else { return }
        isBusy = true
        defer { isBusy = false }
        do {
            try await APIClient.shared.send(
                "/api/calendar/events/\(event.id)",
                method: "PATCH",
                body: PatchEventApprovalRequest(approvalStatus: status, reason: status == "CANCELLED" ? "Không duyệt trên iOS" : nil),
                baseURL: auth.serverURL,
                token: token
            )
            feedback = "Đã cập nhật phê duyệt phòng."
            onChanged()
            await reloadDetail()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func sendAnnouncement() async {
        guard let token = auth.token else { return }
        isBusy = true
        defer { isBusy = false }
        do {
            try await APIClient.shared.send(
                "/api/calendar/events/\(event.id)/announcement",
                method: "POST",
                body: EventAnnouncementRequest(message: announcementText.trimmingCharacters(in: .whitespacesAndNewlines)),
                baseURL: auth.serverURL,
                token: token
            )
            announcementText = ""
            feedback = "Đã gửi thông báo cuộc họp."
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func cancelMeeting() async {
        guard let token = auth.token else { return }
        isBusy = true
        defer { isBusy = false }
        do {
            try await APIClient.shared.send(
                "/api/calendar/events/\(event.id)",
                method: "DELETE",
                baseURL: auth.serverURL,
                token: token
            )
            onChanged()
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

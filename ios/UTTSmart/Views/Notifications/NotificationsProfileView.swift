import SwiftUI

struct NotificationsProfileView: View {
    @EnvironmentObject var auth: AuthManager
    @Binding var unreadCount: Int

    @State private var notifications: [NotificationItem] = []
    @State private var weeklyReminderEnabled: Bool = true
    @State private var isAdminUser: Bool = false
    @State private var isSavingPref: Bool = false
    @State private var isLoading: Bool = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            ZStack {
                AppTheme.background.ignoresSafeArea()

                List {
                    profileSection
                    preferencesSection
                    notificationsSection
                }
                .listStyle(.insetGrouped)
                .scrollContentBackground(.hidden)
                .refreshable {
                    await loadAll()
                }
            }
            .navigationTitle("Thông báo & Tài khoản")
            .task {
                await loadAll()
            }
        }
    }

    private var profileSection: some View {
        Section {
            HStack(spacing: 14) {
                ZStack {
                    Circle()
                        .fill(AppTheme.primary.opacity(0.2))
                        .frame(width: 52, height: 52)
                    Text(String((auth.currentUser?.displayName ?? "U").prefix(1)).uppercased())
                        .font(.title3.bold())
                        .foregroundColor(AppTheme.primary)
                }

                VStack(alignment: .leading, spacing: 3) {
                    Text(auth.currentUser?.displayName ?? "Người dùng UTT")
                        .font(.headline)
                        .foregroundColor(AppTheme.textPrimary)
                    Text(auth.currentUser?.email ?? "")
                        .font(.caption)
                        .foregroundColor(AppTheme.textSecondary)
                    HStack(spacing: 6) {
                        if let role = auth.currentUser?.role, !role.isEmpty {
                            StatusPill(text: role, color: AppTheme.info)
                        }
                        if let dept = auth.currentUser?.department, !dept.isEmpty {
                            Text(dept)
                                .font(.caption2)
                                .foregroundColor(AppTheme.textSecondary)
                        }
                    }
                }
            }
            .padding(.vertical, 4)

            HStack {
                Text("Máy chủ kết nối")
                    .font(.subheadline)
                    .foregroundColor(AppTheme.textSecondary)
                Spacer()
                Text(auth.serverURL)
                    .font(.caption)
                    .foregroundColor(AppTheme.info)
            }

            Button(role: .destructive) {
                auth.signOut()
            } label: {
                Label("Đăng xuất tài khoản", systemImage: "rectangle.portrait.and.arrow.right")
                    .foregroundColor(AppTheme.danger)
            }
        } header: {
            Text("Tài khoản")
        }
    }

    private var preferencesSection: some View {
        Section {
            Toggle(isOn: Binding(
                get: { weeklyReminderEnabled },
                set: { nextVal in
                    Task { await updateWeeklyPreference(nextVal) }
                }
            )) {
                VStack(alignment: .leading, spacing: 3) {
                    Text("Email nhắc việc đầu tuần (T2 • 07:30)")
                        .font(.subheadline.weight(.semibold))
                        .foregroundColor(AppTheme.textPrimary)
                    Text(isAdminUser
                         ? "Tài khoản Quản trị mặc định không nhận email nhắc việc tuần"
                         : "Nhận tổng hợp công việc & lịch họp mỗi sáng Thứ Hai")
                        .font(.caption)
                        .foregroundColor(AppTheme.textSecondary)
                }
            }
            .disabled(isSavingPref || isAdminUser)
            .tint(AppTheme.primary)
        } header: {
            Text("Tùy chọn thông báo")
        }
    }

    private var notificationsSection: some View {
        Section {
            if let err = errorMessage {
                Text(err)
                    .font(.caption)
                    .foregroundColor(AppTheme.danger)
            }

            if isLoading && notifications.isEmpty {
                HStack {
                    Spacer()
                    ProgressView()
                    Spacer()
                }
            } else if notifications.isEmpty {
                Text("Bạn đã đọc hết mọi thông báo!")
                    .font(.subheadline)
                    .foregroundColor(AppTheme.textSecondary)
            } else {
                ForEach(notifications) { item in
                    Button {
                        if !item.isRead {
                            Task { await markRead(item.id) }
                        }
                    } label: {
                        VStack(alignment: .leading, spacing: 5) {
                            HStack(alignment: .top, spacing: 6) {
                                if !item.isRead {
                                    Circle()
                                        .fill(AppTheme.primary)
                                        .frame(width: 8, height: 8)
                                        .padding(.top, 5)
                                }
                                Text(item.content)
                                    .font(.subheadline)
                                    .fontWeight(item.isRead ? .regular : .semibold)
                                    .foregroundColor(item.isRead ? AppTheme.textSecondary : AppTheme.textPrimary)
                            }
                            Text(DateFormatting.formatDateTime(item.createdAt))
                                .font(.caption2)
                                .foregroundColor(AppTheme.textSecondary)
                        }
                        .padding(.vertical, 3)
                    }
                }
            }
        } header: {
            HStack {
                Text("Thông báo gần đây (\(unreadCount) chưa đọc)")
                Spacer()
                if unreadCount > 0 {
                    Button("Đánh dấu đã đọc") {
                        Task { await markAllRead() }
                    }
                    .font(.caption2.weight(.bold))
                    .foregroundColor(AppTheme.info)
                }
                if notifications.contains(where: { $0.isRead }) {
                    Button("Xóa đã đọc") {
                        Task { await clearRead() }
                    }
                    .font(.caption2.weight(.bold))
                    .foregroundColor(AppTheme.danger)
                }
            }
        }
    }

    private func loadAll() async {
        guard let token = auth.token else { return }
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        do {
            async let notifReq: [NotificationItem] = APIClient.shared.request(
                "/api/notifications?limit=30",
                baseURL: auth.serverURL,
                token: token
            )
            async let prefReq: UserPreferencesResponse = APIClient.shared.request(
                "/api/users/preferences",
                baseURL: auth.serverURL,
                token: token
            )

            let (fetchedNotifs, pref) = try await (notifReq, prefReq)
            self.notifications = fetchedNotifs
            self.unreadCount = fetchedNotifs.filter { !$0.isRead }.count

            let adminRole = (pref.role ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "admin" ||
                            (pref.pvcRole ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "admin"
            self.isAdminUser = adminRole
            self.weeklyReminderEnabled = adminRole ? false : (pref.weeklyBriefingEnabled ?? pref.dailyBriefingEnabled ?? true)
        } catch APIError.unauthorized {
            auth.signOut()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func updateWeeklyPreference(_ nextValue: Bool) async {
        guard let token = auth.token, !isAdminUser else { return }
        let previous = weeklyReminderEnabled
        weeklyReminderEnabled = nextValue
        isSavingPref = true
        defer { isSavingPref = false }

        do {
            let updated: UserPreferencesResponse = try await APIClient.shared.request(
                "/api/users/preferences",
                method: "PATCH",
                body: UpdateWeeklyPrefRequest(weeklyBriefingEnabled: nextValue),
                baseURL: auth.serverURL,
                token: token
            )
            weeklyReminderEnabled = updated.weeklyBriefingEnabled ?? updated.dailyBriefingEnabled ?? nextValue
        } catch {
            weeklyReminderEnabled = previous
            errorMessage = error.localizedDescription
        }
    }

    private func markRead(_ id: String) async {
        guard let token = auth.token else { return }
        if let idx = notifications.firstIndex(where: { $0.id == id }) {
            notifications[idx].isRead = true
            unreadCount = notifications.filter { !$0.isRead }.count
        }
        try? await APIClient.shared.send(
            "/api/notifications",
            method: "PATCH",
            body: MarkNotificationReadRequest(id: id, markAllRead: nil),
            baseURL: auth.serverURL,
            token: token
        )
    }

    private func markAllRead() async {
        guard let token = auth.token else { return }
        for idx in notifications.indices {
            notifications[idx].isRead = true
        }
        unreadCount = 0
        try? await APIClient.shared.send(
            "/api/notifications",
            method: "PATCH",
            body: MarkNotificationReadRequest(id: nil, markAllRead: true),
            baseURL: auth.serverURL,
            token: token
        )
    }

    private func clearRead() async {
        guard let token = auth.token else { return }
        notifications.removeAll { $0.isRead }
        unreadCount = notifications.filter { !$0.isRead }.count
        try? await APIClient.shared.send(
            "/api/notifications",
            method: "DELETE",
            baseURL: auth.serverURL,
            token: token
        )
    }
}

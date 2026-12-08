import SwiftUI

struct WorkspaceHubView: View {
    @EnvironmentObject var auth: AuthManager
    @Binding var unreadCount: Int

    @State private var notifications: [NotificationItem] = []
    @State private var weeklyEmailEnabled: Bool = false
    @State private var hubSection: Int = 0
    @State private var isLoading: Bool = false
    @State private var errorMessage: String?

    private let columns = [
        GridItem(.flexible(), spacing: 10),
        GridItem(.flexible(), spacing: 10)
    ]

    var body: some View {
        NavigationStack {
            ZStack {
                AppTheme.background.ignoresSafeArea()

                VStack(spacing: 0) {
                    Picker("Chế độ", selection: $hubSection) {
                        Text("Tiện ích").tag(0)
                        Text("Thông báo (\(unreadCount))").tag(1)
                    }
                    .pickerStyle(.segmented)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 8)

                    GeometryReader { geo in
                        ScrollView(.vertical, showsIndicators: true) {
                            VStack(alignment: .leading, spacing: 16) {
                                if hubSection == 0 {
                                    profileCard
                                    if unreadCount > 0 {
                                        Button {
                                            hubSection = 1
                                        } label: {
                                            HStack {
                                                Label("Bạn có \(unreadCount) thông báo mới", systemImage: "bell.badge.fill")
                                                    .font(.subheadline.weight(.bold))
                                                    .foregroundColor(AppTheme.primary)
                                                Spacer()
                                                Text("Xem →")
                                                    .font(.caption.weight(.bold))
                                                    .foregroundColor(AppTheme.info)
                                            }
                                            .padding(14)
                                            .background(AppTheme.surface)
                                            .cornerRadius(14)
                                            .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.primary.opacity(0.5), lineWidth: 1))
                                        }
                                    }
                                    modulesGrid
                                } else {
                                    notificationsSection
                                }
                            }
                            .padding(16)
                            .frame(width: geo.size.width, alignment: .topLeading)
                            .clipped()
                        }
                        .frame(width: geo.size.width, height: geo.size.height)
                        .refreshable { await loadHub() }
                    }
                }
            }
            .navigationTitle("Tổng hợp & Tiện ích")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    if unreadCount > 0 {
                        Button("Đọc hết") { Task { await markAllRead() } }
                            .font(.caption.weight(.bold))
                            .foregroundColor(AppTheme.info)
                    }
                    Button {
                        Task { await clearNotifications() }
                    } label: {
                        Image(systemName: "trash")
                            .foregroundColor(AppTheme.danger)
                    }
                }
            }
            .task { await loadHub() }
        }
    }

    private var profileCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                Image(systemName: "person.crop.circle.fill")
                    .font(.system(size: 40))
                    .foregroundColor(AppTheme.primary)
                VStack(alignment: .leading, spacing: 3) {
                    Text(auth.currentUser?.displayName ?? "Người dùng UTT")
                        .font(.headline)
                        .foregroundColor(AppTheme.textPrimary)
                    Text(auth.currentUser?.email ?? "")
                        .font(.caption)
                        .foregroundColor(AppTheme.textSecondary)
                }
                Spacer()
                StatusPill(
                    text: (auth.currentUser?.role ?? "STAFF").uppercased(),
                    color: AppTheme.info
                )
            }

            Divider().background(AppTheme.border)

            Toggle("Nhận email tổng hợp công việc sáng thứ 2", isOn: $weeklyEmailEnabled)
                .font(.caption)
                .foregroundColor(AppTheme.textPrimary)
                .tint(AppTheme.primary)
                .onChange(of: weeklyEmailEnabled) { newVal in
                    Task { await updateWeeklyPref(newVal) }
                }

            HStack {
                Text("Máy chủ: \(auth.serverURL)")
                    .font(.caption2)
                    .foregroundColor(AppTheme.textSecondary)
                    .lineLimit(1)
                Spacer()
                Button("Đăng xuất") { auth.signOut() }
                    .font(.caption.weight(.bold))
                    .foregroundColor(AppTheme.danger)
            }
        }
        .padding(14)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
    }

    private var modulesGrid: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Chức năng hệ thống (100% Native)")
                .font(.headline)
                .foregroundColor(AppTheme.textPrimary)

            LazyVGrid(columns: columns, spacing: 10) {
                NavigationLink { RoadmapNativeView() } label: {
                    moduleTile(icon: "map.fill", title: "Lộ trình", subtitle: "Tải việc & KPI", color: AppTheme.info)
                }
                NavigationLink { PvcNativeView() } label: {
                    moduleTile(icon: "checkmark.seal.fill", title: "Định mức PVCD", subtitle: "Khai báo & Duyệt", color: AppTheme.success)
                }
                NavigationLink { WikiNativeView() } label: {
                    moduleTile(icon: "book.closed.fill", title: "Kho Wiki", subtitle: "Tài liệu nội bộ", color: AppTheme.warning)
                }
                NavigationLink { AnalyticsNativeView() } label: {
                    moduleTile(icon: "chart.bar.xaxis", title: "Phân tích KPI", subtitle: "Biểu đồ L1–L4", color: AppTheme.primary)
                }
                NavigationLink { TeamNativeView() } label: {
                    moduleTile(icon: "person.3.fill", title: "Nhân sự & Tổ chức", subtitle: "Thành viên & Khoa", color: AppTheme.info)
                }
                if (auth.currentUser?.isEquipStaff ?? false) || (auth.currentUser?.isAdmin ?? false) {
                    NavigationLink { AdminSuiteNativeView() } label: {
                        moduleTile(icon: "gearshape.2.fill", title: "Quản trị Hệ thống", subtitle: "Thiết bị & Nhãn UI", color: AppTheme.danger)
                    }
                }
            }
        }
    }

    private func moduleTile(icon: String, title: String, subtitle: String, color: Color) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Image(systemName: icon)
                .font(.title3)
                .foregroundColor(color)
            Text(title)
                .font(.subheadline.weight(.bold))
                .foregroundColor(AppTheme.textPrimary)
            Text(subtitle)
                .font(.caption2)
                .foregroundColor(AppTheme.textSecondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
    }

    private var notificationsSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Hộp thư Thông báo (\(unreadCount) chưa đọc)")
                    .font(.headline)
                    .foregroundColor(AppTheme.textPrimary)
                Spacer()
                if isLoading {
                    ProgressView().tint(AppTheme.primary)
                }
            }

            if let err = errorMessage {
                Text(err).font(.caption).foregroundColor(AppTheme.danger)
            }

            if notifications.isEmpty {
                EmptyStateView(
                    systemImage: "bell.slash",
                    title: "Không có thông báo mới",
                    subtitle: "Các nhắc việc, lịch họp và yêu cầu đổi phòng sẽ hiển thị tại đây."
                )
            } else {
                ForEach(notifications) { item in
                    VStack(alignment: .leading, spacing: 8) {
                        HStack(alignment: .top) {
                            Circle()
                                .fill(item.isRead ? Color.clear : AppTheme.primary)
                                .frame(width: 8, height: 8)
                                .padding(.top, 5)
                            VStack(alignment: .leading, spacing: 4) {
                                Text(item.content)
                                    .font(.subheadline)
                                    .foregroundColor(item.isRead ? AppTheme.textSecondary : AppTheme.textPrimary)
                                Text(DateFormatting.formatDateTime(item.createdAt))
                                    .font(.caption2)
                                    .foregroundColor(AppTheme.textSecondary)
                            }
                            Spacer()
                            if !item.isRead {
                                Button("Đã đọc") { Task { await markRead(item.id) } }
                                    .font(.caption2.weight(.bold))
                                    .foregroundColor(AppTheme.info)
                            }
                        }

                        if item.type == "SWAP_REQUEST", let swapId = item.actionLinkId, !swapId.isEmpty {
                            HStack(spacing: 10) {
                                Button("Chấp nhận đổi phòng") {
                                    Task { await handleSwap(swapId: swapId, action: "APPROVE", notifId: item.id) }
                                }
                                .font(.caption.weight(.bold))
                                .padding(.horizontal, 10).padding(.vertical, 6)
                                .background(AppTheme.success.opacity(0.2)).foregroundColor(AppTheme.success).cornerRadius(8)

                                Button("Từ chối") {
                                    Task { await handleSwap(swapId: swapId, action: "REJECT", notifId: item.id) }
                                }
                                .font(.caption.weight(.bold))
                                .padding(.horizontal, 10).padding(.vertical, 6)
                                .background(AppTheme.danger.opacity(0.2)).foregroundColor(AppTheme.danger).cornerRadius(8)
                            }
                        }
                    }
                    .padding(12)
                    .background(AppTheme.surface)
                    .cornerRadius(12)
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(AppTheme.border, lineWidth: 1))
                }
            }
        }
    }

    private func loadHub() async {
        guard let token = auth.token else { return }
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            async let notifReq: [NotificationItem] = APIClient.shared.request("/api/notifications?limit=30", baseURL: auth.serverURL, token: token)
            async let prefReq: UserPreferencesResponse = APIClient.shared.request("/api/users/preferences", baseURL: auth.serverURL, token: token)
            let (items, pref) = try await (notifReq, prefReq)
            notifications = items
            unreadCount = items.filter { !$0.isRead }.count
            weeklyEmailEnabled = pref.weeklyBriefingEnabled ?? false
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func markRead(_ id: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/notifications", method: "PATCH",
                body: MarkNotificationReadRequest(id: id, markAllRead: nil),
                baseURL: auth.serverURL, token: token
            )
            await loadHub()
        } catch { errorMessage = error.localizedDescription }
    }

    private func markAllRead() async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/notifications", method: "PATCH",
                body: MarkNotificationReadRequest(id: nil, markAllRead: true),
                baseURL: auth.serverURL, token: token
            )
            await loadHub()
        } catch { errorMessage = error.localizedDescription }
    }

    private func clearNotifications() async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send("/api/notifications", method: "DELETE", baseURL: auth.serverURL, token: token)
            notifications = []
            unreadCount = 0
        } catch { errorMessage = error.localizedDescription }
    }

    private func updateWeeklyPref(_ enabled: Bool) async {
        guard let token = auth.token else { return }
        try? await APIClient.shared.send(
            "/api/users/preferences", method: "PATCH",
            body: UpdateWeeklyPrefRequest(weeklyBriefingEnabled: enabled),
            baseURL: auth.serverURL, token: token
        )
    }

    private func handleSwap(swapId: String, action: String, notifId: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/calendar/swaps", method: "PATCH",
                body: PatchSwapRequest(swapRequestId: swapId, action: action),
                baseURL: auth.serverURL, token: token
            )
            await markRead(notifId)
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

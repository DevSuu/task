import SwiftUI

struct MainTabView: View {
    @EnvironmentObject var auth: AuthManager
    @State private var selectedTab: Int = 0
    @State private var unreadNotificationsCount: Int = 0

    var body: some View {
        ZStack {
            TabView(selection: $selectedTab) {
                TasksBoardView()
                    .tabItem {
                        Label("Công việc", systemImage: "checklist")
                    }
                    .tag(0)

                CalendarScheduleView()
                    .tabItem {
                        Label("Lịch & Phòng", systemImage: "calendar")
                    }
                    .tag(1)

                QRScannerTabView()
                    .tabItem {
                        Label("Quét QR", systemImage: "qrcode.viewfinder")
                    }
                    .tag(2)

                EquipmentDirectoryView()
                    .tabItem {
                        Label("Thiết bị", systemImage: "cpu.fill")
                    }
                    .tag(3)

                WorkspaceHubView(unreadCount: $unreadNotificationsCount)
                    .tabItem {
                        Label("Tổng hợp", systemImage: "square.grid.2x2.fill")
                    }
                    .badge(unreadNotificationsCount > 0 ? unreadNotificationsCount : 0)
                    .tag(4)
            }

            FloatingAiBubbleOverlay()
        }
        .task {
            await refreshUnreadCount()
        }
    }

    private func refreshUnreadCount() async {
        guard let token = auth.token else { return }
        do {
            let items: [NotificationItem] = try await APIClient.shared.request(
                "/api/notifications?limit=30",
                baseURL: auth.serverURL,
                token: token
            )
            unreadNotificationsCount = items.filter { !$0.isRead }.count
        } catch {
            // Keep badge count silent on transient errors
        }
    }
}

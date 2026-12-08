import SwiftUI

@main
struct UTTSmartApp: App {
    @StateObject private var auth = AuthManager()

    init() {
        let memoryCapacity = 50 * 1024 * 1024
        let diskCapacity = 150 * 1024 * 1024
        URLCache.shared = URLCache(
            memoryCapacity: memoryCapacity,
            diskCapacity: diskCapacity,
            diskPath: "UTTSmartURLCache"
        )
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if auth.isAuthenticated {
                    MainTabView()
                        .environmentObject(auth)
                        .task {
                            await auth.refreshSessionIfNeeded()
                        }
                } else {
                    LoginView()
                        .environmentObject(auth)
                }
            }
            .preferredColorScheme(.dark)
            .tint(AppTheme.primary)
        }
    }
}

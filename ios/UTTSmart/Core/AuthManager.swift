import Foundation
import SwiftUI

@MainActor
final class AuthManager: ObservableObject {
    private static let tokenAccount = "jwt_session_token"
    private static let userCacheKey = "auth_current_user"
    private static let serverURLDefaultsKey = "utt_smart_server_url"
    static let defaultServerURL = "https://task.i4t.pro.vn"

    @Published var token: String?
    @Published var currentUser: MobileUser?
    @Published var serverURL: String
    @Published var isLoading: Bool = false
    @Published var errorMessage: String?

    var isAuthenticated: Bool {
        guard let t = token, !t.isEmpty else { return false }
        return true
    }

    nonisolated init() {
        let savedURL = UserDefaults.standard.string(forKey: Self.serverURLDefaultsKey)?
            .trimmingCharacters(in: .whitespacesAndNewlines)
        self.serverURL = (savedURL?.isEmpty == false) ? savedURL! : Self.defaultServerURL
        self.token = KeychainHelper.read(account: Self.tokenAccount)
        self.currentUser = DiskCache.load(MobileUser.self, key: Self.userCacheKey)
    }

    func updateServerURL(_ raw: String) {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        let normalized = trimmed.hasPrefix("http://") || trimmed.hasPrefix("https://")
            ? trimmed
            : "https://\(trimmed)"
        self.serverURL = normalized
        UserDefaults.standard.set(normalized, forKey: Self.serverURLDefaultsKey)
    }

    func signIn(email: String, password: String) async {
        let cleanEmail = email.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !cleanEmail.isEmpty, !password.isEmpty else {
            errorMessage = "Vui lòng nhập đầy đủ Email và Mật khẩu."
            return
        }

        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        do {
            let payload = LoginRequest(email: cleanEmail, password: password)
            let response: LoginResponse = try await APIClient.shared.request(
                "/api/mobile/auth/login",
                method: "POST",
                body: payload,
                baseURL: serverURL,
                token: nil
            )
            self.token = response.token
            self.currentUser = response.user
            KeychainHelper.save(response.token, account: Self.tokenAccount)
            DiskCache.save(response.user, key: Self.userCacheKey)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func refreshSessionIfNeeded() async {
        guard let token = token, !token.isEmpty else { return }
        do {
            let res: MobileMeResponse = try await APIClient.shared.request(
                "/api/mobile/auth/login",
                method: "GET",
                baseURL: serverURL,
                token: token
            )
            self.currentUser = res.user
            DiskCache.save(res.user, key: Self.userCacheKey)
        } catch APIError.unauthorized {
            signOut()
        } catch {
            // Keep cached session offline/temporarily unreachable
        }
    }

    func signOut() {
        token = nil
        currentUser = nil
        errorMessage = nil
        KeychainHelper.delete(account: Self.tokenAccount)
        DiskCache.clearAll()
    }
}

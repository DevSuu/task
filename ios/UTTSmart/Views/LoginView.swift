import SwiftUI

struct LoginView: View {
    @EnvironmentObject var auth: AuthManager

    @State private var email: String = ""
    @State private var password: String = ""
    @State private var showServerConfig: Bool = false
    @State private var customURL: String = ""

    var body: some View {
        NavigationStack {
            ZStack {
                AppTheme.background.ignoresSafeArea()

                ScrollView {
                    VStack(spacing: 24) {
                        Spacer(minLength: 28)

                        VStack(spacing: 12) {
                            ZStack {
                                Circle()
                                    .fill(
                                        LinearGradient(
                                            colors: [AppTheme.primary.opacity(0.28), AppTheme.info.opacity(0.18)],
                                            startPoint: .topLeading,
                                            endPoint: .bottomTrailing
                                        )
                                    )
                                    .frame(width: 84, height: 84)
                                Image(systemName: "qrcode.viewfinder")
                                    .font(.system(size: 38, weight: .semibold))
                                    .foregroundColor(AppTheme.primary)
                            }

                            Text("UTT-Smart")
                                .font(.system(size: 30, weight: .bold))
                                .foregroundColor(AppTheme.textPrimary)

                            Text("Quản lý Công việc, Lịch họp & Thiết bị Thí nghiệm")
                                .font(.subheadline)
                                .foregroundColor(AppTheme.textSecondary)
                                .multilineTextAlignment(.center)
                        }

                        VStack(spacing: 16) {
                            VStack(alignment: .leading, spacing: 6) {
                                Text("Email tài khoản")
                                    .font(.caption.weight(.semibold))
                                    .foregroundColor(AppTheme.textSecondary)
                                TextField("ten@utt.edu.vn", text: $email)
                                    .keyboardType(.emailAddress)
                                    .textInputAutocapitalization(.never)
                                    .autocorrectionDisabled()
                                    .padding(14)
                                    .background(AppTheme.surfaceElevated)
                                    .cornerRadius(12)
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 12)
                                            .stroke(AppTheme.border, lineWidth: 1)
                                    )
                            }

                            VStack(alignment: .leading, spacing: 6) {
                                Text("Mật khẩu")
                                    .font(.caption.weight(.semibold))
                                    .foregroundColor(AppTheme.textSecondary)
                                SecureField("Nhập mật khẩu", text: $password)
                                    .padding(14)
                                    .background(AppTheme.surfaceElevated)
                                    .cornerRadius(12)
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 12)
                                            .stroke(AppTheme.border, lineWidth: 1)
                                    )
                            }

                            if let err = auth.errorMessage, !err.isEmpty {
                                HStack(spacing: 8) {
                                    Image(systemName: "exclamationmark.triangle.fill")
                                        .foregroundColor(AppTheme.danger)
                                    Text(err)
                                        .font(.caption)
                                        .foregroundColor(AppTheme.danger)
                                }
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(12)
                                .background(AppTheme.danger.opacity(0.12))
                                .cornerRadius(10)
                            }

                            Button {
                                Task {
                                    await auth.signIn(email: email, password: password)
                                }
                            } label: {
                                HStack {
                                    if auth.isLoading {
                                        ProgressView()
                                            .tint(.white)
                                    } else {
                                        Image(systemName: "arrow.right.circle.fill")
                                        Text("Đăng nhập")
                                            .fontWeight(.bold)
                                    }
                                }
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 14)
                                .background(AppTheme.primary)
                                .foregroundColor(.white)
                                .cornerRadius(12)
                            }
                            .disabled(auth.isLoading)

                            Button {
                                auth.useWebLoginFlow = true
                            } label: {
                                Label("Đăng nhập qua Web / Google OAuth", systemImage: "globe")
                                    .font(.subheadline.weight(.semibold))
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 12)
                                    .background(AppTheme.surfaceElevated)
                                    .foregroundColor(AppTheme.info)
                                    .cornerRadius(12)
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 12)
                                            .stroke(AppTheme.info.opacity(0.35), lineWidth: 1)
                                    )
                            }
                        }
                        .padding(20)
                        .background(AppTheme.surface)
                        .cornerRadius(16)
                        .overlay(
                            RoundedRectangle(cornerRadius: 16)
                                .stroke(AppTheme.border, lineWidth: 1)
                        )

                        DisclosureGroup("Cấu hình địa chỉ máy chủ", isExpanded: $showServerConfig) {
                            VStack(alignment: .leading, spacing: 10) {
                                TextField("https://task.i4t.pro.vn", text: $customURL)
                                    .keyboardType(.URL)
                                    .textInputAutocapitalization(.never)
                                    .autocorrectionDisabled()
                                    .padding(12)
                                    .background(AppTheme.surfaceElevated)
                                    .cornerRadius(10)

                                HStack {
                                    Button("Áp dụng URL") {
                                        auth.updateServerURL(customURL)
                                    }
                                    .font(.caption.weight(.bold))
                                    .foregroundColor(AppTheme.info)

                                    Spacer()

                                    Button("Mặc định") {
                                        customURL = AuthManager.defaultServerURL
                                        auth.updateServerURL(AuthManager.defaultServerURL)
                                    }
                                    .font(.caption)
                                    .foregroundColor(AppTheme.textSecondary)
                                }
                            }
                            .padding(.top, 10)
                        }
                        .font(.footnote.weight(.medium))
                        .foregroundColor(AppTheme.textSecondary)
                        .padding(16)
                        .background(AppTheme.surface)
                        .cornerRadius(14)

                        Text("Kết nối trực tiếp với \(auth.serverURL)")
                            .font(.caption2)
                            .foregroundColor(AppTheme.textSecondary)
                    }
                    .padding(20)
                }
            }
            .onAppear {
                customURL = auth.serverURL
            }
        }
    }
}

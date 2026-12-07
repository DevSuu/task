import SwiftUI

struct QRScannerTabView: View {
    @EnvironmentObject var auth: AuthManager

    @State private var isTorchOn: Bool = false
    @State private var isScanning: Bool = true
    @State private var permissionDenied: Bool = false
    @State private var manualToken: String = ""
    @State private var isLookingUp: Bool = false
    @State private var lookupError: String?
    @State private var scannedMachine: MachineItem?
    @State private var scannedBookings: [BookingItem] = []

    var body: some View {
        NavigationStack {
            ZStack {
                AppTheme.background.ignoresSafeArea()

                VStack(spacing: 16) {
                    if permissionDenied {
                        VStack(spacing: 14) {
                            Image(systemName: "camera.metering.none")
                                .font(.system(size: 46))
                                .foregroundColor(AppTheme.warning)
                            Text("Chưa có quyền truy cập Camera")
                                .font(.headline)
                                .foregroundColor(AppTheme.textPrimary)
                            Text("Vui lòng bật quyền Camera cho UTT-Smart trong Cài đặt iPhone hoặc nhập mã QR bên dưới.")
                                .font(.caption)
                                .foregroundColor(AppTheme.textSecondary)
                                .multilineTextAlignment(.center)
                                .padding(.horizontal)
                        }
                        .frame(maxWidth: .infinity)
                        .frame(height: 300)
                        .background(AppTheme.surface)
                        .cornerRadius(18)
                    } else {
                        ZStack {
                            CameraQRScannerView(
                                isTorchOn: isTorchOn,
                                isScanning: isScanning && scannedMachine == nil,
                                onCodeScanned: { raw in
                                    Task { await resolveQR(raw) }
                                },
                                onPermissionDenied: {
                                    permissionDenied = true
                                }
                            )

                            RoundedRectangle(cornerRadius: 20)
                                .stroke(AppTheme.primary, lineWidth: 3)
                                .frame(width: 220, height: 220)
                                .shadow(color: AppTheme.primary.opacity(0.6), radius: 10)

                            VStack {
                                Spacer()
                                HStack {
                                    Text("Đưa mã QR thiết bị vào khung ngắm")
                                        .font(.caption.weight(.semibold))
                                        .foregroundColor(.white)
                                        .padding(.horizontal, 12)
                                        .padding(.vertical, 6)
                                        .background(Color.black.opacity(0.65))
                                        .cornerRadius(20)
                                }
                                .padding(.bottom, 16)
                            }
                        }
                        .frame(maxWidth: .infinity)
                        .frame(height: 360)
                        .clipShape(RoundedRectangle(cornerRadius: 18))
                        .overlay(
                            RoundedRectangle(cornerRadius: 18)
                                .stroke(AppTheme.border, lineWidth: 1)
                        )
                    }

                    HStack(spacing: 12) {
                        Button {
                            isTorchOn.toggle()
                        } label: {
                            Label(isTorchOn ? "Tắt đèn" : "Bật đèn pin", systemImage: isTorchOn ? "flashlight.on.fill" : "flashlight.off.fill")
                                .font(.subheadline.weight(.semibold))
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 12)
                                .background(isTorchOn ? AppTheme.warning.opacity(0.22) : AppTheme.surface)
                                .foregroundColor(isTorchOn ? AppTheme.warning : AppTheme.textPrimary)
                                .cornerRadius(12)
                                .overlay(
                                    RoundedRectangle(cornerRadius: 12)
                                        .stroke(AppTheme.border, lineWidth: 1)
                                )
                        }

                        Button {
                            isScanning = true
                            lookupError = nil
                        } label: {
                            Label("Quét lại", systemImage: "arrow.clockwise")
                                .font(.subheadline.weight(.semibold))
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 12)
                                .background(AppTheme.surface)
                                .foregroundColor(AppTheme.info)
                                .cornerRadius(12)
                                .overlay(
                                    RoundedRectangle(cornerRadius: 12)
                                        .stroke(AppTheme.border, lineWidth: 1)
                                )
                        }
                    }

                    VStack(alignment: .leading, spacing: 8) {
                        Text("Hoặc nhập mã QR / đường dẫn thiết bị")
                            .font(.caption.weight(.semibold))
                            .foregroundColor(AppTheme.textSecondary)

                        HStack(spacing: 8) {
                            TextField("Ví dụ: qr-a5-01-cd101d4f", text: $manualToken)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .padding(12)
                                .background(AppTheme.surfaceElevated)
                                .cornerRadius(10)

                            Button {
                                Task { await resolveQR(manualToken) }
                            } label: {
                                if isLookingUp {
                                    ProgressView()
                                        .tint(.white)
                                        .padding(.horizontal, 12)
                                } else {
                                    Text("Mở máy")
                                        .font(.subheadline.weight(.bold))
                                        .padding(.horizontal, 14)
                                }
                            }
                            .frame(height: 44)
                            .background(AppTheme.primary)
                            .foregroundColor(.white)
                            .cornerRadius(10)
                            .disabled(isLookingUp || manualToken.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        }

                        if let err = lookupError {
                            Text(err)
                                .font(.caption)
                                .foregroundColor(AppTheme.danger)
                        }
                    }
                    .padding(14)
                    .background(AppTheme.surface)
                    .cornerRadius(14)
                    .overlay(
                        RoundedRectangle(cornerRadius: 14)
                            .stroke(AppTheme.border, lineWidth: 1)
                    )

                    Spacer()
                }
                .padding(16)
            }
            .navigationTitle("Quét QR Thiết bị")
            .sheet(item: $scannedMachine, onDismiss: {
                isScanning = true
            }) { machine in
                NavigationStack {
                    MachineDetailView(
                        machine: machine,
                        bookings: scannedBookings.filter { $0.machineId == machine.id }
                    ) {
                        Task { await refreshBookingsOnly() }
                    }
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("Đóng") {
                                scannedMachine = nil
                            }
                        }
                    }
                }
                .environmentObject(auth)
            }
        }
    }

    static func extractToken(from raw: String) -> String {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if let url = URL(string: trimmed), let host = url.host, !host.isEmpty {
            let comps = url.pathComponents.filter { $0 != "/" && !$0.isEmpty }
            if let idx = comps.firstIndex(of: "scan"), comps.indices.contains(idx + 1) {
                return comps[idx + 1]
            }
            if let idx = comps.firstIndex(of: "qr"), comps.indices.contains(idx + 1) {
                return comps[idx + 1]
            }
            if let idx = comps.firstIndex(of: "machines"), comps.indices.contains(idx + 1) {
                return comps[idx + 1]
            }
            if let last = comps.last {
                return last
            }
        }
        return trimmed
    }

    private func resolveQR(_ raw: String) async {
        guard let token = auth.token else { return }
        let extracted = Self.extractToken(from: raw)
        guard !extracted.isEmpty else { return }

        isScanning = false
        isLookingUp = true
        lookupError = nil
        defer { isLookingUp = false }

        let encoded = extracted.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? extracted
        do {
            let res: MobileEquipmentResponse = try await APIClient.shared.request(
                "/api/mobile/equipment?qrToken=\(encoded)",
                baseURL: auth.serverURL,
                token: token
            )
            if let matched = res.matchedMachine {
                scannedBookings = res.myBookings
                scannedMachine = matched
            } else {
                lookupError = "Không tìm thấy thiết bị ứng với mã QR '\(extracted)'."
                isScanning = true
            }
        } catch APIError.unauthorized {
            auth.signOut()
        } catch {
            lookupError = error.localizedDescription
            isScanning = true
        }
    }

    private func refreshBookingsOnly() async {
        guard let token = auth.token else { return }
        if let res: MobileEquipmentResponse = try? await APIClient.shared.request(
            "/api/mobile/equipment",
            baseURL: auth.serverURL,
            token: token
        ) {
            scannedBookings = res.myBookings
            if let currentId = scannedMachine?.id,
               let refreshed = res.machines.first(where: { $0.id == currentId }) {
                scannedMachine = refreshed
            }
        }
    }
}

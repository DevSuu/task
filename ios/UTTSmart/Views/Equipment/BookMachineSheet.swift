import SwiftUI

struct BookMachineSheet: View {
    @EnvironmentObject var auth: AuthManager
    @Environment(\.dismiss) private var dismiss

    let machine: MachineItem
    var onBooked: () -> Void

    @State private var startsAt: Date = Date().addingTimeInterval(300)
    @State private var endsAt: Date = Date().addingTimeInterval(7500)
    @State private var experimentNotes: String = ""
    @State private var isSubmitting: Bool = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Thiết bị đăng ký") {
                    Text(machine.name)
                        .font(.headline)
                    Text("Vị trí: \(machine.location) • Thời gian đệm: \(machine.bufferMinutes) phút")
                        .font(.caption)
                        .foregroundColor(AppTheme.textSecondary)
                }

                Section("Khung giờ sử dụng") {
                    DatePicker("Bắt đầu", selection: $startsAt, displayedComponents: [.date, .hourAndMinute])
                    DatePicker("Kết thúc", selection: $endsAt, displayedComponents: [.date, .hourAndMinute])
                }

                Section("Nội dung thí nghiệm") {
                    TextField("Ghi rõ bài thí nghiệm / mục đích sử dụng *", text: $experimentNotes, axis: .vertical)
                        .lineLimit(3...5)
                }

                if let err = errorMessage {
                    Section {
                        Text(err)
                            .foregroundColor(AppTheme.danger)
                            .font(.caption)
                    }
                }
            }
            .navigationTitle("Đặt lịch dùng máy")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Hủy") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Xác nhận") {
                        Task { await submit() }
                    }
                    .disabled(isSubmitting || experimentNotes.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
        }
    }

    private func submit() async {
        guard let token = auth.token else { return }
        guard endsAt > startsAt else {
            errorMessage = "Thời gian kết thúc phải diễn ra sau thời gian bắt đầu."
            return
        }

        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }

        let payload = CreateBookingRequest(
            machineId: machine.id,
            startsAt: DateFormatting.isoString(from: startsAt),
            endsAt: DateFormatting.isoString(from: endsAt),
            experimentNotes: experimentNotes.trimmingCharacters(in: .whitespacesAndNewlines),
            consumablesConfirmed: true,
            trainingAcknowledged: true,
            notificationAcknowledged: true
        )

        do {
            let _: CreateBookingResponse = try await APIClient.shared.request(
                "/api/bookings",
                method: "POST",
                body: payload,
                baseURL: auth.serverURL,
                token: token
            )
            onBooked()
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

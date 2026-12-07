import SwiftUI

struct CreateTaskSheet: View {
    @EnvironmentObject var auth: AuthManager
    @Environment(\.dismiss) private var dismiss
    var onCreated: () -> Void

    @State private var title: String = ""
    @State private var descriptionText: String = ""
    @State private var priority: String = "Medium"
    @State private var taskType: String = "General"
    @State private var hasDueDate: Bool = true
    @State private var dueDate: Date = Date().addingTimeInterval(86400 * 3)
    @State private var isPrivate: Bool = false
    @State private var members: [SimpleUser] = []
    @State private var selectedAssigneeIds: Set<String> = []
    @State private var isSubmitting: Bool = false
    @State private var errorMessage: String?

    private let priorities = ["Low", "Medium", "High", "Urgent"]

    var body: some View {
        NavigationStack {
            Form {
                Section("Thông tin nhiệm vụ") {
                    TextField("Tiêu đề công việc *", text: $title)
                    TextField("Mô tả chi tiết", text: $descriptionText, axis: .vertical)
                        .lineLimit(3...6)
                    Picker("Mức độ ưu tiên", selection: $priority) {
                        ForEach(priorities, id: \.self) { p in
                            Text(p).tag(p)
                        }
                    }
                    TextField("Phân loại", text: $taskType)
                    Toggle("Nhiệm vụ riêng tư", isOn: $isPrivate)
                }

                Section("Thời hạn") {
                    Toggle("Đặt hạn chót", isOn: $hasDueDate)
                    if hasDueDate {
                        DatePicker("Ngày hết hạn", selection: $dueDate, displayedComponents: [.date, .hourAndMinute])
                    }
                }

                if !members.isEmpty {
                    Section("Phân công nhân sự") {
                        ForEach(Array(members.prefix(30))) { member in
                            Button {
                                if selectedAssigneeIds.contains(member.id) {
                                    selectedAssigneeIds.remove(member.id)
                                } else {
                                    selectedAssigneeIds.insert(member.id)
                                }
                            } label: {
                                HStack {
                                    Text(member.name ?? member.email ?? "Thành viên")
                                        .foregroundColor(AppTheme.textPrimary)
                                    Spacer()
                                    if selectedAssigneeIds.contains(member.id) {
                                        Image(systemName: "checkmark.circle.fill")
                                            .foregroundColor(AppTheme.primary)
                                    }
                                }
                            }
                        }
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
            .navigationTitle("Tạo Công việc Mới")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Hủy") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Lưu") {
                        Task { await submit() }
                    }
                    .disabled(isSubmitting || title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .task {
                await loadDirectory()
            }
        }
    }

    private func loadDirectory() async {
        guard let token = auth.token else { return }
        do {
            let dir: DirectoryResponse = try await APIClient.shared.request(
                "/api/directory",
                baseURL: auth.serverURL,
                token: token
            )
            members = dir.members
        } catch {
            // Optional directory list
        }
    }

    private func submit() async {
        guard let token = auth.token else { return }
        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }

        let payload = CreateTaskRequest(
            title: title.trimmingCharacters(in: .whitespacesAndNewlines),
            description: descriptionText.trimmingCharacters(in: .whitespacesAndNewlines),
            status: "Todo",
            taskType: taskType.isEmpty ? "General" : taskType,
            priority: priority,
            dueDate: hasDueDate ? DateFormatting.isoString(from: dueDate) : nil,
            isPrivate: isPrivate,
            assigneeIds: Array(selectedAssigneeIds)
        )

        do {
            let _: TaskItem = try await APIClient.shared.request(
                "/api/tasks",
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

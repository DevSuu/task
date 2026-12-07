import SwiftUI

struct TaskDetailView: View {
    @EnvironmentObject var auth: AuthManager
    @State private var task: TaskItem
    var onUpdated: () -> Void

    init(task: TaskItem, onUpdated: @escaping () -> Void) {
        self._task = State(initialValue: task)
        self.onUpdated = onUpdated
    }

    @State private var subtasks: [SubtaskItem] = []
    @State private var comments: [TaskCommentItem] = []
    @State private var newSubtaskTitle: String = ""
    @State private var newComment: String = ""
    @State private var isUpdatingStatus: Bool = false
    @State private var errorMessage: String?

    private let statuses = ["Todo", "In Progress", "Review", "Done"]

    var body: some View {
        ZStack {
            AppTheme.background.ignoresSafeArea()

            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    headerCard
                    statusCard
                    subtasksCard
                    commentsCard
                }
                .padding(16)
            }
        }
        .navigationTitle("Chi tiết Công việc")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            await loadDetails()
        }
    }

    private var headerCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                StatusPill(text: task.priority, color: AppTheme.warning)
                if let type = task.taskType, !type.isEmpty {
                    StatusPill(text: type, color: AppTheme.info)
                }
                Spacer()
                Text(DateFormatting.formatDateTime(task.dueDate))
                    .font(.caption)
                    .foregroundColor(AppTheme.textSecondary)
            }

            Text(task.title)
                .font(.title3.bold())
                .foregroundColor(AppTheme.textPrimary)

            if let desc = task.description?.strippingHTML, !desc.isEmpty {
                Text(desc)
                    .font(.subheadline)
                    .foregroundColor(AppTheme.textSecondary)
            }

            if let creator = task.creator {
                Text("Người giao: \(creator.name ?? creator.email ?? "Hệ thống")")
                    .font(.caption)
                    .foregroundColor(AppTheme.textSecondary)
            }

            if let assignees = task.assignees, !assignees.isEmpty {
                Text("Thực hiện: \(assignees.compactMap { $0.name ?? $0.email }.joined(separator: ", "))")
                    .font(.caption)
                    .foregroundColor(AppTheme.info)
            }

            if let err = errorMessage {
                Text(err)
                    .font(.caption)
                    .foregroundColor(AppTheme.danger)
            }
        }
        .padding(16)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(AppTheme.border, lineWidth: 1)
        )
    }

    private var statusCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Cập nhật trạng thái")
                .font(.headline)
                .foregroundColor(AppTheme.textPrimary)

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(statuses, id: \.self) { s in
                        Button {
                            Task { await updateStatus(s) }
                        } label: {
                            Text(statusDisplay(s))
                                .font(.caption.weight(.bold))
                                .padding(.horizontal, 14)
                                .padding(.vertical, 9)
                                .background(task.status == s ? AppTheme.primary : AppTheme.surfaceElevated)
                                .foregroundColor(task.status == s ? .white : AppTheme.textSecondary)
                                .cornerRadius(10)
                        }
                        .disabled(isUpdatingStatus)
                    }
                }
            }
        }
        .padding(16)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(AppTheme.border, lineWidth: 1)
        )
    }

    private var subtasksCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Checklist công việc (\(subtasks.filter { $0.isCompleted }.count)/\(subtasks.count))")
                    .font(.headline)
                    .foregroundColor(AppTheme.textPrimary)
                Spacer()
            }

            if subtasks.isEmpty {
                Text("Chưa có mục checklist nào.")
                    .font(.caption)
                    .foregroundColor(AppTheme.textSecondary)
            } else {
                ForEach(subtasks) { sub in
                    HStack(spacing: 10) {
                        Button {
                            Task { await toggleSubtask(sub) }
                        } label: {
                            Image(systemName: sub.isCompleted ? "checkmark.circle.fill" : "circle")
                                .font(.title3)
                                .foregroundColor(sub.isCompleted ? AppTheme.success : AppTheme.textSecondary)
                        }

                        VStack(alignment: .leading, spacing: 2) {
                            Text(sub.title.strippingHTML)
                                .font(.subheadline)
                                .strikethrough(sub.isCompleted)
                                .foregroundColor(sub.isCompleted ? AppTheme.textSecondary : AppTheme.textPrimary)
                            if let assignee = sub.assignee?.name {
                                Text(assignee)
                                    .font(.caption2)
                                    .foregroundColor(AppTheme.info)
                            }
                        }

                        Spacer()

                        Button {
                            Task { await deleteSubtask(sub.id) }
                        } label: {
                            Image(systemName: "trash")
                                .font(.caption)
                                .foregroundColor(AppTheme.danger.opacity(0.8))
                        }
                    }
                    .padding(.vertical, 4)
                }
            }

            HStack(spacing: 8) {
                TextField("Thêm đầu việc con...", text: $newSubtaskTitle)
                    .padding(10)
                    .background(AppTheme.surfaceElevated)
                    .cornerRadius(10)
                Button("Thêm") {
                    Task { await addSubtask() }
                }
                .font(.subheadline.weight(.bold))
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(AppTheme.info)
                .foregroundColor(.black)
                .cornerRadius(10)
                .disabled(newSubtaskTitle.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        }
        .padding(16)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(AppTheme.border, lineWidth: 1)
        )
    }

    private var commentsCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Trao đổi & Bình luận (\(comments.count))")
                .font(.headline)
                .foregroundColor(AppTheme.textPrimary)

            if comments.isEmpty {
                Text("Chưa có bình luận nào.")
                    .font(.caption)
                    .foregroundColor(AppTheme.textSecondary)
            } else {
                ForEach(comments) { c in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text(c.user?.name ?? "Thành viên")
                                .font(.caption.weight(.bold))
                                .foregroundColor(AppTheme.info)
                            Spacer()
                            Text(DateFormatting.formatDateTime(c.createdAt))
                                .font(.caption2)
                                .foregroundColor(AppTheme.textSecondary)
                        }
                        Text(c.content.strippingHTML)
                            .font(.subheadline)
                            .foregroundColor(AppTheme.textPrimary)
                    }
                    .padding(10)
                    .background(AppTheme.surfaceElevated)
                    .cornerRadius(10)
                }
            }

            HStack(spacing: 8) {
                TextField("Nhập bình luận...", text: $newComment)
                    .padding(10)
                    .background(AppTheme.surfaceElevated)
                    .cornerRadius(10)
                Button("Gửi") {
                    Task { await postComment() }
                }
                .font(.subheadline.weight(.bold))
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(AppTheme.primary)
                .foregroundColor(.white)
                .cornerRadius(10)
                .disabled(newComment.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        }
        .padding(16)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(AppTheme.border, lineWidth: 1)
        )
    }

    private func statusDisplay(_ s: String) -> String {
        switch s {
        case "Todo": return "Cần làm"
        case "In Progress": return "Đang làm"
        case "Review": return "Chờ duyệt"
        case "Done": return "Hoàn thành"
        default: return s
        }
    }

    private func loadDetails() async {
        guard let token = auth.token else { return }
        do {
            async let subRes: [SubtaskItem] = APIClient.shared.request(
                "/api/tasks/\(task.id)/subtasks?context=board",
                baseURL: auth.serverURL,
                token: token
            )
            async let comRes: [TaskCommentItem] = APIClient.shared.request(
                "/api/tasks/\(task.id)/comments?context=board",
                baseURL: auth.serverURL,
                token: token
            )
            subtasks = try await subRes
            comments = try await comRes
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func updateStatus(_ status: String) async {
        guard let token = auth.token else { return }
        isUpdatingStatus = true
        defer { isUpdatingStatus = false }
        do {
            let updated: TaskItem = try await APIClient.shared.request(
                "/api/tasks/\(task.id)?context=board",
                method: "PATCH",
                body: UpdateTaskStatusRequest(status: status),
                baseURL: auth.serverURL,
                token: token
            )
            task = updated
            onUpdated()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func addSubtask() async {
        guard let token = auth.token else { return }
        let clean = newSubtaskTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return }
        do {
            let created: SubtaskItem = try await APIClient.shared.request(
                "/api/tasks/\(task.id)/subtasks?context=board",
                method: "POST",
                body: CreateSubtaskRequest(title: clean),
                baseURL: auth.serverURL,
                token: token
            )
            subtasks.append(created)
            newSubtaskTitle = ""
            onUpdated()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func toggleSubtask(_ sub: SubtaskItem) async {
        guard let token = auth.token else { return }
        do {
            let updated: SubtaskItem = try await APIClient.shared.request(
                "/api/tasks/subtasks/\(sub.id)?context=board",
                method: "PATCH",
                body: ToggleSubtaskRequest(isCompleted: !sub.isCompleted),
                baseURL: auth.serverURL,
                token: token
            )
            if let idx = subtasks.firstIndex(where: { $0.id == sub.id }) {
                subtasks[idx] = updated
            }
            onUpdated()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteSubtask(_ subtaskId: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/tasks/subtasks/\(subtaskId)?context=board",
                method: "DELETE",
                baseURL: auth.serverURL,
                token: token
            )
            subtasks.removeAll { $0.id == subtaskId }
            onUpdated()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func postComment() async {
        guard let token = auth.token else { return }
        let clean = newComment.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return }
        do {
            let created: TaskCommentItem = try await APIClient.shared.request(
                "/api/tasks/\(task.id)/comments?context=board",
                method: "POST",
                body: CreateCommentRequest(content: clean),
                baseURL: auth.serverURL,
                token: token
            )
            comments.append(created)
            newComment = ""
            onUpdated()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

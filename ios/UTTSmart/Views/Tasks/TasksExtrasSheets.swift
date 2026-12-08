import SwiftUI

struct BoardsManagerSheet: View {
    @EnvironmentObject var auth: AuthManager
    @Environment(\.dismiss) private var dismiss

    @Binding var boards: [BoardItem]
    @Binding var selectedBoardId: String?
    var onChanged: () -> Void

    @State private var newName: String = ""
    @State private var renamingBoard: BoardItem?
    @State private var renameDraft: String = ""
    @State private var isBusy: Bool = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            List {
                if let err = errorMessage {
                    Text(err).font(.caption).foregroundColor(AppTheme.danger)
                }

                Section("Phạm vi hiển thị") {
                    Button {
                        selectedBoardId = nil
                        dismiss()
                    } label: {
                        HStack {
                            Text("Tất cả công việc")
                            Spacer()
                            if selectedBoardId == nil {
                                Image(systemName: "checkmark").foregroundColor(AppTheme.primary)
                            }
                        }
                    }

                    Button {
                        selectedBoardId = "unclassified"
                        dismiss()
                    } label: {
                        HStack {
                            Text("Chưa phân loại")
                            Spacer()
                            if selectedBoardId == "unclassified" {
                                Image(systemName: "checkmark").foregroundColor(AppTheme.primary)
                            }
                        }
                    }
                }

                Section("Dự án / Bảng cá nhân (\(boards.count))") {
                    ForEach(boards) { board in
                        HStack {
                            Button {
                                selectedBoardId = board.id
                                dismiss()
                            } label: {
                                HStack {
                                    Text("📁 \(board.name)")
                                        .foregroundColor(AppTheme.textPrimary)
                                    if let cnt = board.tasks?.count {
                                        Text("(\(cnt))")
                                            .font(.caption)
                                            .foregroundColor(AppTheme.textSecondary)
                                    }
                                    Spacer()
                                    if selectedBoardId == board.id {
                                        Image(systemName: "checkmark").foregroundColor(AppTheme.primary)
                                    }
                                }
                            }
                            .swipeActions(edge: .trailing) {
                                Button(role: .destructive) {
                                    Task { await deleteBoard(board.id) }
                                } label: {
                                    Label("Xóa", systemImage: "trash")
                                }
                                Button {
                                    renamingBoard = board
                                    renameDraft = board.name
                                } label: {
                                    Label("Sửa", systemImage: "pencil")
                                }
                                .tint(AppTheme.info)
                            }
                        }
                    }
                }

                Section("Tạo Bảng dự án mới") {
                    HStack {
                        TextField("Tên bảng dự án...", text: $newName)
                        Button("Tạo") {
                            Task { await createBoard() }
                        }
                        .disabled(isBusy || newName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                }
            }
            .navigationTitle("Dự án / Boards")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Đóng") { dismiss() }
                }
            }
            .alert("Đổi tên Bảng", isPresented: Binding(
                get: { renamingBoard != nil },
                set: { if !$0 { renamingBoard = nil } }
            )) {
                TextField("Tên mới", text: $renameDraft)
                Button("Hủy", role: .cancel) { renamingBoard = nil }
                Button("Lưu") {
                    if let target = renamingBoard {
                        Task { await renameBoard(target.id) }
                    }
                }
            }
        }
    }

    private func createBoard() async {
        guard let token = auth.token else { return }
        let clean = newName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return }
        isBusy = true
        defer { isBusy = false }
        do {
            let created: BoardItem = try await APIClient.shared.request(
                "/api/boards",
                method: "POST",
                body: CreateBoardRequest(name: clean),
                baseURL: auth.serverURL,
                token: token
            )
            boards.append(created)
            newName = ""
            onChanged()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func renameBoard(_ id: String) async {
        guard let token = auth.token else { return }
        let clean = renameDraft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return }
        do {
            let updated: BoardItem = try await APIClient.shared.request(
                "/api/boards/\(id)",
                method: "PATCH",
                body: CreateBoardRequest(name: clean),
                baseURL: auth.serverURL,
                token: token
            )
            if let idx = boards.firstIndex(where: { $0.id == id }) {
                boards[idx].name = updated.name
            }
            renamingBoard = nil
            onChanged()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteBoard(_ id: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/boards/\(id)",
                method: "DELETE",
                baseURL: auth.serverURL,
                token: token
            )
            boards.removeAll { $0.id == id }
            if selectedBoardId == id { selectedBoardId = nil }
            onChanged()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

struct AiIngestSheet: View {
    @EnvironmentObject var auth: AuthManager
    @Environment(\.dismiss) private var dismiss

    let boardId: String?
    var onCreated: () -> Void

    @State private var rawText: String = ""
    @State private var isSubmitting: Bool = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Nhập yêu cầu tự nhiên") {
                    TextEditor(text: $rawText)
                        .frame(minHeight: 120)
                    Text("Ví dụ: Họp nghiệm thu đề tài NCKH hạn 15/12/2026 ưu tiên cao giao cho Minh Anh")
                        .font(.caption)
                        .foregroundColor(AppTheme.textSecondary)
                }
                if let err = errorMessage {
                    Text(err).font(.caption).foregroundColor(AppTheme.danger)
                }
            }
            .navigationTitle("AI Auto-Log Nhanh")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Hủy") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(isSubmitting ? "Đang tạo..." : "Phân tích & Tạo") {
                        Task { await submit() }
                    }
                    .disabled(isSubmitting || rawText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
        }
    }

    private func submit() async {
        guard let token = auth.token else { return }
        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }
        do {
            let _: IngestTaskResponse = try await APIClient.shared.request(
                "/api/tasks/ingest",
                method: "POST",
                body: IngestTaskRequest(rawText: rawText.trimmingCharacters(in: .whitespacesAndNewlines), boardId: boardId),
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

struct FocusModeSheet: View {
    @EnvironmentObject var auth: AuthManager
    @Environment(\.dismiss) private var dismiss

    let tasks: [TaskItem]
    let boards: [BoardItem]
    var onChanged: () -> Void

    private var activeTasks: [TaskItem] {
        tasks.filter { $0.status != "Done" && $0.isArchived != true }
    }

    private var blockedTasks: [TaskItem] {
        activeTasks.filter { $0.isBlocked == true }
    }

    private var overdueTasks: [TaskItem] {
        let now = Date()
        return activeTasks.filter {
            guard let d = DateFormatting.parse($0.dueDate) else { return false }
            return d < now
        }
    }

    private var reviewTasks: [TaskItem] {
        activeTasks.filter { $0.status == "Review" || $0.status == "External Review" }
    }

    private var inProgressTasks: [TaskItem] {
        activeTasks.filter { $0.status == "In Progress" }
    }

    var body: some View {
        NavigationStack {
            List {
                Section("Tổng quan ưu tiên") {
                    HStack {
                        focusStat("Bị chặn", count: blockedTasks.count, color: AppTheme.danger)
                        focusStat("Quá hạn", count: overdueTasks.count, color: AppTheme.warning)
                        focusStat("Đang làm", count: inProgressTasks.count, color: AppTheme.info)
                        focusStat("Chờ duyệt", count: reviewTasks.count, color: AppTheme.primary)
                    }
                    .padding(.vertical, 6)
                }

                bucketSection(title: "🛑 Đang bị chặn (Blocker)", items: blockedTasks)
                bucketSection(title: "⚠️ Đã quá hạn", items: overdueTasks)
                bucketSection(title: "🔥 Đang thực hiện", items: inProgressTasks)
                bucketSection(title: "👀 Chờ nghiệm thu / Đối tác", items: reviewTasks)
            }
            .navigationTitle("Chế độ Tập trung (Focus)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Đóng") { dismiss() }
                }
            }
        }
    }

    private func focusStat(_ title: String, count: Int, color: Color) -> some View {
        VStack(spacing: 4) {
            Text("\(count)")
                .font(.title3.bold())
                .foregroundColor(color)
            Text(title)
                .font(.caption2)
                .foregroundColor(AppTheme.textSecondary)
        }
        .frame(maxWidth: .infinity)
    }

    @ViewBuilder
    private func bucketSection(title: String, items: [TaskItem]) -> some View {
        if !items.isEmpty {
            Section("\(title) (\(items.count))") {
                ForEach(items) { task in
                    NavigationLink {
                        TaskDetailView(task: task, allTasks: tasks, boards: boards) {
                            onChanged()
                        }
                    } label: {
                        VStack(alignment: .leading, spacing: 3) {
                            Text(task.title).font(.subheadline.weight(.semibold))
                            Text("\(task.status) • \(DateFormatting.formatDate(task.dueDate))")
                                .font(.caption2)
                                .foregroundColor(AppTheme.textSecondary)
                        }
                    }
                }
            }
        }
    }
}

struct TrashBinSheet: View {
    @EnvironmentObject var auth: AuthManager
    @Environment(\.dismiss) private var dismiss
    var onChanged: () -> Void

    @State private var items: [TrashTaskItem] = []
    @State private var isLoading: Bool = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            List {
                if let err = errorMessage {
                    Text(err).font(.caption).foregroundColor(AppTheme.danger)
                }
                if isLoading && items.isEmpty {
                    ProgressView("Đang tải thùng rác...")
                } else if items.isEmpty {
                    Text("Thùng rác trống.")
                        .font(.subheadline)
                        .foregroundColor(AppTheme.textSecondary)
                } else {
                    ForEach(items) { item in
                        VStack(alignment: .leading, spacing: 6) {
                            Text(item.title)
                                .font(.headline)
                            Text("Xóa lúc: \(DateFormatting.formatDateTime(item.deletedAt))")
                                .font(.caption)
                                .foregroundColor(AppTheme.textSecondary)
                            HStack(spacing: 12) {
                                Button("Khôi phục") {
                                    Task { await restoreItem(item.id) }
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(AppTheme.success)

                                Button("Xóa vĩnh viễn", role: .destructive) {
                                    Task { await hardDelete(item.id) }
                                }
                                .buttonStyle(.bordered)
                            }
                            .padding(.top, 4)
                        }
                        .padding(.vertical, 4)
                    }
                }
            }
            .navigationTitle("Thùng rác (24h)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Đóng") { dismiss() }
                }
            }
            .task { await loadTrash() }
        }
    }

    private func loadTrash() async {
        guard let token = auth.token else { return }
        isLoading = true
        defer { isLoading = false }
        do {
            items = try await APIClient.shared.request("/api/trash", baseURL: auth.serverURL, token: token)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func restoreItem(_ id: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send("/api/trash/\(id)/restore", method: "POST", baseURL: auth.serverURL, token: token)
            items.removeAll { $0.id == id }
            onChanged()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func hardDelete(_ id: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send("/api/trash/\(id)", method: "DELETE", baseURL: auth.serverURL, token: token)
            items.removeAll { $0.id == id }
            onChanged()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

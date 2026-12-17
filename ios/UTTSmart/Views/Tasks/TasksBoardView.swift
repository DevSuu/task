import SwiftUI

struct TasksBoardView: View {
    @EnvironmentObject var auth: AuthManager

    @State private var tasks: [TaskItem] = []
    @State private var boards: [BoardItem] = []
    @State private var selectedBoardId: String? = nil // nil = Tất cả, "unclassified" = Chưa phân loại
    @State private var selectedStatus: String = "Tất cả"
    @State private var filterPriority: String = ""
    @State private var onlyOverdue: Bool = false
    @State private var showArchived: Bool = false
    @State private var searchQuery: String = ""
    @State private var isLoading: Bool = false
    @State private var errorMessage: String?

    @State private var showCreateSheet: Bool = false
    @State private var showBoardsSheet: Bool = false
    @State private var showAiSheet: Bool = false
    @State private var showFocusSheet: Bool = false
    @State private var showTrashSheet: Bool = false

    private let kanbanStages: [(id: String, label: String, color: Color)] = [
        ("Pending", "Cần làm", AppTheme.info),
        ("In Progress", "Đang làm", AppTheme.warning),
        ("Review", "Chờ duyệt", AppTheme.primary),
        ("External Review", "Đối tác", Color.purple),
        ("Done", "Hoàn thành", AppTheme.success)
    ]

    private let cacheKey = "tasks_board_cache_v2"

    private var boardScopedTasks: [TaskItem] {
        tasks.filter { task in
            if selectedBoardId == "unclassified" {
                return (task.boards ?? []).isEmpty
            }
            if let bid = selectedBoardId {
                return (task.boards ?? []).contains { $0.id == bid }
            }
            return true
        }
    }

    private var filteredTasks: [TaskItem] {
        let now = Date()
        return boardScopedTasks.filter { task in
            let matchesStatus = (selectedStatus == "Tất cả") || matchesStage(task.status, target: selectedStatus)
            let matchesPriority = filterPriority.isEmpty || task.priority == filterPriority
            let matchesOverdue: Bool
            if onlyOverdue {
                if let due = DateFormatting.parse(task.dueDate), due < now, task.status != "Done" {
                    matchesOverdue = true
                } else {
                    matchesOverdue = false
                }
            } else {
                matchesOverdue = true
            }
            let q = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            let matchesQuery = q.isEmpty ||
                task.title.lowercased().contains(q) ||
                (task.description ?? "").strippingHTML.lowercased().contains(q)
            return matchesStatus && matchesPriority && matchesOverdue && matchesQuery
        }
    }

    private func matchesStage(_ rawStatus: String, target: String) -> Bool {
        if rawStatus == target { return true }
        if target == "Pending" && rawStatus.lowercased() == "todo" { return true }
        if target == "In Progress" && rawStatus.lowercased() == "inprogress" { return true }
        return false
    }

    private func countForStage(_ stageId: String) -> Int {
        boardScopedTasks.filter { matchesStage($0.status, target: stageId) }.count
    }

    var body: some View {
        NavigationStack {
            ZStack(alignment: .bottomTrailing) {
                AppTheme.background.ignoresSafeArea()

                VStack(spacing: 0) {
                    // Clean Mobile Context Row: Project Selector + Priority + Utilities Menu
                    HStack(spacing: 8) {
                        Button {
                            showBoardsSheet = true
                        } label: {
                            HStack(spacing: 5) {
                                Image(systemName: "folder.fill")
                                Text(activeBoardName)
                                    .lineLimit(1)
                                Image(systemName: "chevron.down")
                                    .font(.caption2)
                            }
                            .font(.caption.weight(.semibold))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 8)
                            .background(selectedBoardId != nil ? AppTheme.primary.opacity(0.22) : AppTheme.surface)
                            .foregroundColor(selectedBoardId != nil ? AppTheme.primary : AppTheme.info)
                            .cornerRadius(18)
                            .overlay(Capsule().stroke(AppTheme.border, lineWidth: 1))
                        }

                        Spacer()

                        Menu {
                            Button("Tất cả ưu tiên") { filterPriority = "" }
                            Button("Cao (High)") { filterPriority = "High" }
                            Button("Trung bình (Medium)") { filterPriority = "Medium" }
                            Button("Thấp (Low)") { filterPriority = "Low" }
                        } label: {
                            Label(filterPriority.isEmpty ? "Ưu tiên" : filterPriority, systemImage: "line.3.horizontal.decrease.circle")
                                .font(.caption.weight(.bold))
                                .padding(.horizontal, 10)
                                .padding(.vertical, 8)
                                .background(AppTheme.surface)
                                .foregroundColor(filterPriority.isEmpty ? AppTheme.textSecondary : AppTheme.primary)
                                .cornerRadius(12)
                        }

                        Menu {
                            Button { showAiSheet = true } label: {
                                Label("Tạo việc nhanh từ câu mô tả", systemImage: "text.badge.plus")
                            }
                            Button { showFocusSheet = true } label: {
                                Label("Chế độ Tập trung (Focus)", systemImage: "scope")
                            }
                            Button {
                                showArchived.toggle()
                                Task { await loadAll() }
                            } label: {
                                Label(showArchived ? "Thoát Kho lưu trữ" : "Kho Lưu trữ", systemImage: "archivebox.fill")
                            }
                            Button(role: .destructive) { showTrashSheet = true } label: {
                                Label("Thùng rác (24h)", systemImage: "trash")
                            }
                        } label: {
                            Image(systemName: "ellipsis.circle.fill")
                                .font(.title3)
                                .foregroundColor(AppTheme.textPrimary)
                                .padding(4)
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 6)

                    // Fixed 5 Stages Pipeline Bar (Always visible & non-collapsing)
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            stageChip(id: "Tất cả", label: "Tất cả", count: boardScopedTasks.count)
                            ForEach(kanbanStages, id: \.id) { stage in
                                stageChip(id: stage.id, label: stage.label, count: countForStage(stage.id))
                            }
                            Button {
                                onlyOverdue.toggle()
                            } label: {
                                Label("Quá hạn", systemImage: "clock.badge.exclamationmark")
                                    .font(.caption.weight(.semibold))
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 9)
                                    .background(onlyOverdue ? AppTheme.danger.opacity(0.25) : AppTheme.surface)
                                    .foregroundColor(onlyOverdue ? AppTheme.danger : AppTheme.textSecondary)
                                    .cornerRadius(20)
                                    .overlay(Capsule().stroke(onlyOverdue ? AppTheme.danger : AppTheme.border, lineWidth: 1))
                            }
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 8)
                    }

                    if let err = errorMessage {
                        Text(err)
                            .font(.caption)
                            .foregroundColor(AppTheme.danger)
                            .padding(.horizontal, 16)
                            .padding(.bottom, 6)
                    }

                    if isLoading && tasks.isEmpty {
                        Spacer()
                        ProgressView("Đang tải bảng công việc...")
                            .tint(AppTheme.primary)
                        Spacer()
                    } else if filteredTasks.isEmpty {
                        ScrollView {
                            EmptyStateView(
                                systemImage: "checkmark.circle",
                                title: "Không có công việc phù hợp",
                                subtitle: "Đổi bộ lọc giai đoạn hoặc nhấn + Việc mới để tạo nhiệm vụ."
                            )
                        }
                        .refreshable { await loadAll() }
                    } else {
                        List {
                            ForEach(filteredTasks) { task in
                                NavigationLink {
                                    TaskDetailView(task: task, allTasks: tasks, boards: boards) {
                                        Task { await loadAll() }
                                    }
                                } label: {
                                    taskRow(task)
                                }
                                .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                    if task.status != "Done" {
                                        Button {
                                            Task { await quickChangeStatus(task, to: nextRecommendedStage(for: task.status)) }
                                        } label: {
                                            Label("Xong bước", systemImage: "arrow.right.circle.fill")
                                        }
                                        .tint(AppTheme.success)
                                    }
                                    Button(role: .destructive) {
                                        Task { await deleteTaskToTrash(task) }
                                    } label: {
                                        Label("Xóa", systemImage: "trash")
                                    }
                                }
                                .swipeActions(edge: .leading, allowsFullSwipe: false) {
                                    Button {
                                        Task { await toggleTaskTimer(task) }
                                    } label: {
                                        Label(task.isTimerRunning == true ? "Dừng giờ" : "Đếm giờ", systemImage: task.isTimerRunning == true ? "stop.fill" : "play.fill")
                                    }
                                    .tint(AppTheme.primary)
                                }
                                .listRowBackground(AppTheme.background)
                                .listRowSeparator(.hidden)
                                .listRowInsets(EdgeInsets(top: 5, leading: 16, bottom: 5, trailing: 16))
                            }
                            Color.clear
                                .frame(height: 64)
                                .listRowBackground(AppTheme.background)
                                .listRowSeparator(.hidden)
                        }
                        .listStyle(.plain)
                        .scrollContentBackground(.hidden)
                        .refreshable { await loadAll() }
                    }
                }

                // Thumb-Zone Floating Action Button
                Button {
                    showCreateSheet = true
                } label: {
                    Label("Việc mới", systemImage: "plus")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)
                        .padding(.horizontal, 18)
                        .padding(.vertical, 13)
                        .background(AppTheme.primary)
                        .clipShape(Capsule())
                        .shadow(color: AppTheme.primary.opacity(0.45), radius: 10, x: 0, y: 5)
                }
                .padding(.trailing, 18)
                .padding(.bottom, 16)
            }
            .navigationTitle(showArchived ? "Kho Lưu trữ" : "Công việc")
            .searchable(text: $searchQuery, prompt: "Tìm tiêu đề, mô tả...")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button {
                        showCreateSheet = true
                    } label: {
                        Image(systemName: "plus.circle.fill")
                            .font(.title3)
                            .foregroundColor(AppTheme.primary)
                    }
                }
            }
            .sheet(isPresented: $showCreateSheet) {
                CreateTaskSheet(boards: boards, defaultBoardId: selectedBoardId == "unclassified" ? nil : selectedBoardId) {
                    Task { await loadAll() }
                }
                .environmentObject(auth)
            }
            .sheet(isPresented: $showBoardsSheet) {
                BoardsManagerSheet(boards: $boards, selectedBoardId: $selectedBoardId) {
                    Task { await loadAll() }
                }
                .environmentObject(auth)
            }
            .sheet(isPresented: $showAiSheet) {
                AiIngestSheet(boardId: selectedBoardId == "unclassified" ? nil : selectedBoardId) {
                    Task { await loadAll() }
                }
                .environmentObject(auth)
            }
            .sheet(isPresented: $showFocusSheet) {
                FocusModeSheet(tasks: tasks, boards: boards) {
                    Task { await loadAll() }
                }
                .environmentObject(auth)
            }
            .sheet(isPresented: $showTrashSheet) {
                TrashBinSheet {
                    Task { await loadAll() }
                }
                .environmentObject(auth)
            }
            .task {
                if tasks.isEmpty, let cached = DiskCache.load([TaskItem].self, key: cacheKey) {
                    tasks = cached
                }
                await loadAll()
            }
        }
    }

    private var activeBoardName: String {
        if selectedBoardId == "unclassified" { return "Chưa phân loại" }
        if let id = selectedBoardId, let found = boards.first(where: { $0.id == id }) {
            return found.name
        }
        return "Tất cả Dự án"
    }

    private func stageChip(id: String, label: String, count: Int) -> some View {
        let active = selectedStatus == id
        return Button {
            selectedStatus = id
        } label: {
            HStack(spacing: 5) {
                Text(label)
                Text("\(count)")
                    .font(.caption2.weight(.bold))
                    .padding(.horizontal, 6)
                    .padding(.vertical, 2)
                    .background(Color.black.opacity(0.25))
                    .cornerRadius(8)
            }
            .font(.caption.weight(.semibold))
            .padding(.horizontal, 13)
            .padding(.vertical, 9)
            .background(active ? AppTheme.primary : AppTheme.surface)
            .foregroundColor(active ? .white : AppTheme.textSecondary)
            .cornerRadius(20)
            .overlay(Capsule().stroke(AppTheme.border, lineWidth: active ? 0 : 1))
        }
    }

    private func taskRow(_ task: TaskItem) -> some View {
        HStack(spacing: 10) {
            Capsule()
                .fill(priorityColor(task.priority))
                .frame(width: 4)
                .padding(.vertical, 2)

            VStack(alignment: .leading, spacing: 8) {
                HStack(alignment: .top, spacing: 8) {
                    if task.isBlocked == true {
                        Image(systemName: "hand.raised.fill")
                            .font(.caption)
                            .foregroundColor(AppTheme.danger)
                    }
                    Text(task.title)
                        .font(.headline)
                        .foregroundColor(AppTheme.textPrimary)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                    Spacer()
                    StatusPill(text: statusShortLabel(task.status), color: statusColor(task.status))
                }

                if let desc = task.description?.strippingHTML, !desc.isEmpty {
                    Text(desc)
                        .font(.caption)
                        .foregroundColor(AppTheme.textSecondary)
                        .lineLimit(1)
                        .multilineTextAlignment(.leading)
                }

                if task.totalSubtaskCount > 0 {
                    HStack(spacing: 8) {
                        ProgressView(
                            value: Double(task.completedSubtaskCount),
                            total: Double(max(1, task.totalSubtaskCount))
                        )
                        .tint(AppTheme.success)
                        Text("\(task.completedSubtaskCount)/\(task.totalSubtaskCount)")
                            .font(.caption2.weight(.bold))
                            .foregroundColor(AppTheme.textSecondary)
                    }
                }

                HStack(spacing: 8) {
                    if let firstAssignee = task.assignees?.first?.name {
                        Text(firstAssignee)
                            .font(.caption2.weight(.semibold))
                            .foregroundColor(AppTheme.info)
                    }

                    if task.isTimerRunning == true {
                        Label("Đang chạy", systemImage: "timer")
                            .font(.caption2.weight(.bold))
                            .foregroundColor(AppTheme.primary)
                    }

                    if let due = task.dueDate {
                        Text(DateFormatting.formatDate(due))
                            .font(.caption2)
                            .foregroundColor(AppTheme.textSecondary)
                    }

                    Spacer()

                    Menu {
                        ForEach(kanbanStages, id: \.id) { st in
                            Button {
                                Task { await quickChangeStatus(task, to: st.id) }
                            } label: {
                                Label(st.label, systemImage: task.status == st.id ? "checkmark.circle.fill" : "circle")
                            }
                        }
                    } label: {
                        Text("Đổi bước ▾")
                            .font(.caption2.weight(.bold))
                            .padding(.horizontal, 9)
                            .padding(.vertical, 5)
                            .background(AppTheme.info.opacity(0.16))
                            .foregroundColor(AppTheme.info)
                            .cornerRadius(8)
                    }
                }
            }
        }
        .padding(14)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
    }

    private func nextRecommendedStage(for status: String) -> String {
        switch status {
        case "Pending", "Todo": return "In Progress"
        case "In Progress": return "Review"
        default: return "Done"
        }
    }

    private func quickChangeStatus(_ task: TaskItem, to nextStatus: String) async {
        guard let token = auth.token else { return }
        do {
            let _: TaskItem = try await APIClient.shared.request(
                "/api/tasks/\(task.id)?context=board",
                method: "PATCH",
                body: PatchTaskRequest(status: nextStatus),
                baseURL: auth.serverURL,
                token: token
            )
            await loadAll()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteTaskToTrash(_ task: TaskItem) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/tasks/\(task.id)",
                method: "DELETE",
                baseURL: auth.serverURL,
                token: token
            )
            await loadAll()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func toggleTaskTimer(_ task: TaskItem) async {
        guard let token = auth.token else { return }
        do {
            let _: TaskItem = try await APIClient.shared.request(
                "/api/tasks/\(task.id)/timer?context=board",
                method: "POST",
                baseURL: auth.serverURL,
                token: token
            )
            await loadAll()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func loadAll() async {
        guard let token = auth.token else { return }
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        do {
            async let taskReq: [TaskItem] = APIClient.shared.request(
                "/api/tasks?context=board&archived=\(showArchived ? "true" : "false")",
                baseURL: auth.serverURL,
                token: token
            )
            async let boardReq: [BoardItem] = APIClient.shared.request(
                "/api/boards",
                baseURL: auth.serverURL,
                token: token
            )
            let (loadedTasks, loadedBoards) = try await (taskReq, boardReq)
            tasks = loadedTasks
            boards = loadedBoards
            if !showArchived {
                DiskCache.save(loadedTasks, key: cacheKey)
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func statusShortLabel(_ s: String) -> String {
        switch s {
        case "Pending", "Todo": return "Cần làm"
        case "In Progress": return "Đang làm"
        case "Review": return "Chờ duyệt"
        case "External Review": return "Đối tác"
        case "Done": return "Hoàn thành"
        default: return s
        }
    }

    private func statusColor(_ s: String) -> Color {
        switch s {
        case "Done": return AppTheme.success
        case "In Progress": return AppTheme.warning
        case "Review": return AppTheme.primary
        case "External Review": return Color.purple
        default: return AppTheme.info
        }
    }

    private func priorityColor(_ p: String) -> Color {
        switch p.lowercased() {
        case "high": return AppTheme.danger
        case "medium": return AppTheme.warning
        default: return AppTheme.info
        }
    }
}

import SwiftUI

struct TasksBoardView: View {
    @EnvironmentObject var auth: AuthManager

    @State private var tasks: [TaskItem] = []
    @State private var boards: [BoardItem] = []
    @State private var selectedBoardId: String? = nil // nil = Tất cả, "unclassified" = Chưa phân loại
    @State private var selectedStatus: String = "Tất cả"
    @State private var filterPriority: String = ""
    @State private var showArchived: Bool = false
    @State private var layoutMode: Int = 0 // 0 = Danh sách, 1 = Cột Kanban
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
        boardScopedTasks.filter { task in
            let matchesStatus = (selectedStatus == "Tất cả") || matchesStage(task.status, target: selectedStatus)
            let matchesPriority = filterPriority.isEmpty || task.priority == filterPriority
            let q = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            let matchesQuery = q.isEmpty ||
                task.title.lowercased().contains(q) ||
                (task.description ?? "").strippingHTML.lowercased().contains(q)
            return matchesStatus && matchesPriority && matchesQuery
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
            ZStack {
                AppTheme.background.ignoresSafeArea()

                VStack(spacing: 0) {
                    // Top Quick Actions Bar (Boards, AI Auto-Log, Focus, Vault, Trash, Kanban Mode)
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            Button {
                                showBoardsSheet = true
                            } label: {
                                Label(activeBoardName, systemImage: "folder.fill")
                                    .font(.caption.weight(.semibold))
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 7)
                                    .background(selectedBoardId != nil ? AppTheme.primary.opacity(0.22) : AppTheme.surface)
                                    .foregroundColor(selectedBoardId != nil ? AppTheme.primary : AppTheme.textPrimary)
                                    .cornerRadius(16)
                                    .overlay(RoundedRectangle(cornerRadius: 16).stroke(AppTheme.border, lineWidth: 1))
                            }

                            Button {
                                showAiSheet = true
                            } label: {
                                Label("AI Auto-Log", systemImage: "sparkles")
                                    .font(.caption.weight(.semibold))
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 7)
                                    .background(Color.purple.opacity(0.2))
                                    .foregroundColor(Color(red: 0.85, green: 0.71, blue: 0.99))
                                    .cornerRadius(16)
                            }

                            Button {
                                showFocusSheet = true
                            } label: {
                                Label("Focus", systemImage: "scope")
                                    .font(.caption.weight(.semibold))
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 7)
                                    .background(AppTheme.primary.opacity(0.18))
                                    .foregroundColor(AppTheme.primary)
                                    .cornerRadius(16)
                            }

                            Button {
                                showArchived.toggle()
                                Task { await loadAll() }
                            } label: {
                                Label(showArchived ? "Thoát Kho" : "Lưu trữ", systemImage: "archivebox.fill")
                                    .font(.caption.weight(.semibold))
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 7)
                                    .background(showArchived ? AppTheme.warning : AppTheme.surface)
                                    .foregroundColor(showArchived ? .black : AppTheme.warning)
                                    .cornerRadius(16)
                            }

                            Button {
                                showTrashSheet = true
                            } label: {
                                Label("Thùng rác", systemImage: "trash")
                                    .font(.caption.weight(.semibold))
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 7)
                                    .background(AppTheme.surface)
                                    .foregroundColor(AppTheme.danger)
                                    .cornerRadius(16)
                                    .overlay(RoundedRectangle(cornerRadius: 16).stroke(AppTheme.border, lineWidth: 1))
                            }
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 6)
                    }

                    // Mode & Priority filter strip
                    HStack(spacing: 10) {
                        Picker("Hiển thị", selection: $layoutMode) {
                            Text("Danh sách").tag(0)
                            Text("Cột Kanban").tag(1)
                        }
                        .pickerStyle(.segmented)

                        Menu {
                            Button("Tất cả ưu tiên") { filterPriority = "" }
                            Button("Cao (High)") { filterPriority = "High" }
                            Button("Trung bình (Medium)") { filterPriority = "Medium" }
                            Button("Thấp (Low)") { filterPriority = "Low" }
                        } label: {
                            Label(filterPriority.isEmpty ? "Ưu tiên" : filterPriority, systemImage: "line.3.horizontal.decrease.circle")
                                .font(.caption.weight(.bold))
                                .padding(.horizontal, 10)
                                .padding(.vertical, 7)
                                .background(AppTheme.surface)
                                .foregroundColor(filterPriority.isEmpty ? AppTheme.textSecondary : AppTheme.primary)
                                .cornerRadius(10)
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 4)

                    // Fixed 5 Kanban Stages Bar (Always visible & non-collapsing)
                    if layoutMode == 0 {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                stageChip(id: "Tất cả", label: "Tất cả", count: boardScopedTasks.count)
                                ForEach(kanbanStages, id: \.id) { stage in
                                    stageChip(id: stage.id, label: stage.label, count: countForStage(stage.id))
                                }
                            }
                            .padding(.horizontal, 16)
                            .padding(.vertical, 8)
                        }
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
                    } else if layoutMode == 1 {
                        kanbanColumnsView
                    } else if filteredTasks.isEmpty {
                        ScrollView {
                            EmptyStateView(
                                systemImage: "checkmark.circle",
                                title: "Không có công việc phù hợp",
                                subtitle: "Đổi bộ lọc giai đoạn hoặc nhấn + để tạo nhiệm vụ mới."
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
                                .listRowBackground(AppTheme.background)
                                .listRowSeparator(.hidden)
                                .listRowInsets(EdgeInsets(top: 5, leading: 16, bottom: 5, trailing: 16))
                            }
                        }
                        .listStyle(.plain)
                        .scrollContentBackground(.hidden)
                        .refreshable { await loadAll() }
                    }
                }
            }
            .navigationTitle(showArchived ? "Kho Lưu trữ" : "Bảng Công việc")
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
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .background(active ? AppTheme.primary : AppTheme.surface)
            .foregroundColor(active ? .white : AppTheme.textSecondary)
            .cornerRadius(20)
            .overlay(Capsule().stroke(AppTheme.border, lineWidth: active ? 0 : 1))
        }
    }

    private var kanbanColumnsView: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(alignment: .top, spacing: 12) {
                ForEach(kanbanStages, id: \.id) { stage in
                    let colTasks = boardScopedTasks.filter { matchesStage($0.status, target: stage.id) }
                    VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            Text(stage.label)
                                .font(.subheadline.weight(.bold))
                                .foregroundColor(.white)
                            Spacer()
                            Text("\(colTasks.count)")
                                .font(.caption.weight(.bold))
                                .foregroundColor(stage.color)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(stage.color.opacity(0.18))
                                .cornerRadius(10)
                        }
                        .padding(.bottom, 4)

                        ScrollView {
                            LazyVStack(spacing: 10) {
                                ForEach(colTasks) { task in
                                    NavigationLink {
                                        TaskDetailView(task: task, allTasks: tasks, boards: boards) {
                                            Task { await loadAll() }
                                        }
                                    } label: {
                                        taskRow(task)
                                    }
                                }
                                if colTasks.isEmpty {
                                    Text("Trống")
                                        .font(.caption)
                                        .foregroundColor(AppTheme.textSecondary)
                                        .frame(maxWidth: .infinity)
                                        .padding(.vertical, 28)
                                }
                            }
                        }
                    }
                    .padding(12)
                    .frame(width: 292)
                    .frame(maxHeight: .infinity)
                    .background(AppTheme.surface.opacity(0.75))
                    .cornerRadius(16)
                    .overlay(RoundedRectangle(cornerRadius: 16).stroke(AppTheme.border, lineWidth: 1))
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
        }
    }

    private func taskRow(_ task: TaskItem) -> some View {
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
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
            }

            HStack(spacing: 8) {
                StatusPill(text: task.priority, color: priorityColor(task.priority))

                if task.isTimerRunning == true {
                    Label("Đang đếm giờ", systemImage: "timer")
                        .font(.caption2.weight(.bold))
                        .foregroundColor(AppTheme.primary)
                }

                if task.totalSubtaskCount > 0 {
                    Label("\(task.completedSubtaskCount)/\(task.totalSubtaskCount)", systemImage: "checklist")
                        .font(.caption2)
                        .foregroundColor(AppTheme.textSecondary)
                }

                if task.commentCount > 0 {
                    Label("\(task.commentCount)", systemImage: "bubble.right")
                        .font(.caption2)
                        .foregroundColor(AppTheme.textSecondary)
                }

                Spacer()

                if let due = task.dueDate {
                    Text(DateFormatting.formatDate(due))
                        .font(.caption2)
                        .foregroundColor(AppTheme.info)
                }
            }
        }
        .padding(14)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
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

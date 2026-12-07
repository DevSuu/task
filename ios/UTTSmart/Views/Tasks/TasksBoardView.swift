import SwiftUI

struct TasksBoardView: View {
    @EnvironmentObject var auth: AuthManager

    @State private var tasks: [TaskItem] = []
    @State private var isLoading: Bool = false
    @State private var errorMessage: String?
    @State private var searchQuery: String = ""
    @State private var selectedStatus: String = "Tất cả"
    @State private var showCreateSheet: Bool = false

    private let statusOptions = ["Tất cả", "Todo", "In Progress", "Review", "Done"]
    private let cacheKey = "tasks_board_cache"

    private var filteredTasks: [TaskItem] {
        tasks.filter { task in
            let matchesStatus = (selectedStatus == "Tất cả") || (task.status == selectedStatus)
            let q = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            let matchesQuery = q.isEmpty ||
                task.title.lowercased().contains(q) ||
                (task.description ?? "").strippingHTML.lowercased().contains(q)
            return matchesStatus && matchesQuery
        }
    }

    var body: some View {
        NavigationStack {
            ZStack {
                AppTheme.background.ignoresSafeArea()

                VStack(spacing: 0) {
                    summaryBar

                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(statusOptions, id: \.self) { status in
                                Button {
                                    selectedStatus = status
                                } label: {
                                    Text(statusLabel(status))
                                        .font(.caption.weight(.semibold))
                                        .padding(.horizontal, 14)
                                        .padding(.vertical, 8)
                                        .background(selectedStatus == status ? AppTheme.primary : AppTheme.surface)
                                        .foregroundColor(selectedStatus == status ? .white : AppTheme.textSecondary)
                                        .cornerRadius(20)
                                        .overlay(
                                            Capsule()
                                                .stroke(AppTheme.border, lineWidth: selectedStatus == status ? 0 : 1)
                                        )
                                }
                            }
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 8)
                    }

                    if let err = errorMessage {
                        HStack {
                            Image(systemName: "exclamationmark.triangle.fill")
                                .foregroundColor(AppTheme.danger)
                            Text(err)
                                .font(.caption)
                                .foregroundColor(AppTheme.danger)
                            Spacer()
                        }
                        .padding(12)
                        .background(AppTheme.danger.opacity(0.12))
                        .padding(.horizontal, 16)
                    }

                    if isLoading && tasks.isEmpty {
                        Spacer()
                        ProgressView("Đang tải công việc...")
                            .tint(AppTheme.primary)
                        Spacer()
                    } else if filteredTasks.isEmpty {
                        ScrollView {
                            EmptyStateView(
                                systemImage: "checkmark.circle",
                                title: "Không có công việc nào",
                                subtitle: "Thử thay đổi bộ lọc trạng thái hoặc nhấn dấu + để tạo nhiệm vụ mới."
                            )
                        }
                        .refreshable {
                            await loadTasks()
                        }
                    } else {
                        List {
                            ForEach(filteredTasks) { task in
                                NavigationLink {
                                    TaskDetailView(task: task) {
                                        Task { await loadTasks() }
                                    }
                                } label: {
                                    taskRow(task)
                                }
                                .listRowBackground(AppTheme.background)
                                .listRowSeparator(.hidden)
                                .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 6, trailing: 16))
                            }
                        }
                        .listStyle(.plain)
                        .scrollContentBackground(.hidden)
                        .refreshable {
                            await loadTasks()
                        }
                    }
                }
            }
            .navigationTitle("Công việc")
            .searchable(text: $searchQuery, prompt: "Tìm tiêu đề hoặc nội dung...")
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
                CreateTaskSheet {
                    Task { await loadTasks() }
                }
                .environmentObject(auth)
            }
            .task {
                if tasks.isEmpty, let cached = DiskCache.load([TaskItem].self, key: cacheKey) {
                    tasks = cached
                }
                await loadTasks()
            }
        }
    }

    private var summaryBar: some View {
        let todoCount = tasks.filter { $0.status == "Todo" }.count
        let activeCount = tasks.filter { $0.status == "In Progress" }.count
        let doneCount = tasks.filter { $0.status == "Done" }.count

        return HStack(spacing: 10) {
            kpiCard(label: "Cần làm", value: "\(todoCount)", color: AppTheme.warning)
            kpiCard(label: "Đang làm", value: "\(activeCount)", color: AppTheme.info)
            kpiCard(label: "Hoàn thành", value: "\(doneCount)", color: AppTheme.success)
        }
        .padding(.horizontal, 16)
        .padding(.top, 8)
        .padding(.bottom, 4)
    }

    private func kpiCard(label: String, value: String, color: Color) -> some View {
        VStack(spacing: 2) {
            Text(value)
                .font(.headline.bold())
                .foregroundColor(color)
            Text(label)
                .font(.caption2)
                .foregroundColor(AppTheme.textSecondary)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 8)
        .background(AppTheme.surface)
        .cornerRadius(10)
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(AppTheme.border, lineWidth: 1)
        )
    }

    private func taskRow(_ task: TaskItem) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                Text(task.title)
                    .font(.headline)
                    .foregroundColor(AppTheme.textPrimary)
                    .lineLimit(2)
                Spacer(minLength: 8)
                StatusPill(text: statusLabel(task.status), color: statusColor(task.status))
            }

            if let desc = task.description?.strippingHTML, !desc.isEmpty {
                Text(desc)
                    .font(.caption)
                    .foregroundColor(AppTheme.textSecondary)
                    .lineLimit(2)
            }

            HStack(spacing: 12) {
                Label(task.priority, systemImage: "flag.fill")
                    .font(.caption2.weight(.semibold))
                    .foregroundColor(priorityColor(task.priority))

                Label(DateFormatting.formatDate(task.dueDate), systemImage: "calendar")
                    .font(.caption2)
                    .foregroundColor(AppTheme.textSecondary)

                if task.totalSubtaskCount > 0 {
                    Label("\(task.completedSubtaskCount)/\(task.totalSubtaskCount)", systemImage: "checklist")
                        .font(.caption2)
                        .foregroundColor(AppTheme.info)
                }

                if task.commentCount > 0 {
                    Label("\(task.commentCount)", systemImage: "bubble.left")
                        .font(.caption2)
                        .foregroundColor(AppTheme.textSecondary)
                }
            }

            if let assignees = task.assignees, !assignees.isEmpty {
                Text("Thực hiện: \(assignees.compactMap { $0.name ?? $0.email }.joined(separator: ", "))")
                    .font(.caption2)
                    .foregroundColor(AppTheme.textSecondary)
                    .lineLimit(1)
            }
        }
        .padding(14)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(AppTheme.border, lineWidth: 1)
        )
    }

    private func statusLabel(_ status: String) -> String {
        switch status {
        case "Todo": return "Cần làm"
        case "In Progress": return "Đang làm"
        case "Review": return "Chờ duyệt"
        case "Done": return "Hoàn thành"
        default: return status
        }
    }

    private func statusColor(_ status: String) -> Color {
        switch status {
        case "Done": return AppTheme.success
        case "In Progress": return AppTheme.info
        case "Review": return AppTheme.warning
        default: return AppTheme.primary
        }
    }

    private func priorityColor(_ priority: String) -> Color {
        switch priority.lowercased() {
        case "urgent", "high": return AppTheme.danger
        case "medium": return AppTheme.warning
        default: return AppTheme.info
        }
    }

    private func loadTasks() async {
        guard let token = auth.token else { return }
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        do {
            let fetched: [TaskItem] = try await APIClient.shared.request(
                "/api/tasks?context=board",
                baseURL: auth.serverURL,
                token: token
            )
            self.tasks = fetched
            DiskCache.save(fetched, key: cacheKey)
        } catch APIError.unauthorized {
            auth.signOut()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

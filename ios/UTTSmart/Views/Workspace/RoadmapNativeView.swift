import SwiftUI

struct RoadmapNativeView: View {
    @EnvironmentObject var auth: AuthManager

    @State private var items: [RoadmapUserItem] = []
    @State private var isLoading: Bool = false
    @State private var errorMessage: String?
    @State private var searchText: String = ""
    @State private var expandedTaskIds: Set<String> = []

    private var filteredItems: [RoadmapUserItem] {
        let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return items }
        return items.filter { user in
            (user.name ?? "").lowercased().contains(q)
            || (user.org ?? "").lowercased().contains(q)
            || user.tasks.contains { $0.title.lowercased().contains(q) }
        }
    }

    var body: some View {
        ZStack {
            AppTheme.background.ignoresSafeArea()

            VStack(spacing: 0) {
                HStack(spacing: 8) {
                    Image(systemName: "magnifyingglass")
                        .foregroundColor(AppTheme.textSecondary)
                    TextField("Tìm nhân sự, đơn vị hoặc công việc...", text: $searchText)
                        .foregroundColor(AppTheme.textPrimary)
                    if !searchText.isEmpty {
                        Button {
                            searchText = ""
                        } label: {
                            Image(systemName: "xmark.circle.fill")
                                .foregroundColor(AppTheme.textSecondary)
                        }
                    }
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 9)
                .background(AppTheme.surface)
                .cornerRadius(10)
                .padding(.horizontal, 16)
                .padding(.vertical, 10)

                if let err = errorMessage {
                    Text(err)
                        .font(.caption)
                        .foregroundColor(AppTheme.danger)
                        .padding(.horizontal, 16)
                }

                if isLoading && items.isEmpty {
                    Spacer()
                    ProgressView("Đang tải lộ trình tải công việc...")
                        .tint(AppTheme.primary)
                        .foregroundColor(AppTheme.textSecondary)
                    Spacer()
                } else if filteredItems.isEmpty {
                    ScrollView {
                        EmptyStateView(
                            systemImage: "map.fill",
                            title: "Chưa có dữ liệu lộ trình",
                            subtitle: "Hiện không có nhân sự hoặc công việc đang triển khai khớp bộ lọc."
                        )
                    }
                    .refreshable { await loadRoadmap() }
                } else {
                    List {
                        ForEach(filteredItems) { member in
                            memberCard(member)
                                .listRowBackground(AppTheme.background)
                                .listRowSeparator(.hidden)
                                .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 6, trailing: 16))
                        }
                    }
                    .listStyle(.plain)
                    .scrollContentBackground(.hidden)
                    .refreshable { await loadRoadmap() }
                }
            }
        }
        .navigationTitle("Lộ trình & Tải việc")
        .navigationBarTitleDisplayMode(.inline)
        .task { await loadRoadmap() }
    }

    private func memberCard(_ member: RoadmapUserItem) -> some View {
        let ratio = min(1.0, max(0.0, member.activeHours / 40.0))
        return VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(member.name ?? "Thành viên")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(AppTheme.textPrimary)
                    if let org = member.org, !org.isEmpty {
                        Text(org)
                            .font(.caption)
                            .foregroundColor(AppTheme.textSecondary)
                    }
                }
                Spacer()
                StatusPill(
                    text: String(format: "%.1f / 40h", member.activeHours),
                    color: member.isOverbooked ? AppTheme.danger : AppTheme.success
                )
            }

            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    RoundedRectangle(cornerRadius: 4)
                        .fill(AppTheme.surfaceElevated)
                        .frame(height: 7)
                    RoundedRectangle(cornerRadius: 4)
                        .fill(member.isOverbooked ? AppTheme.danger : AppTheme.info)
                        .frame(width: geo.size.width * ratio, height: 7)
                }
            }
            .frame(height: 7)

            if member.isOverbooked {
                Label("Cảnh báo quá tải giờ công (> 40 giờ)", systemImage: "exclamationmark.triangle.fill")
                    .font(.caption2.weight(.semibold))
                    .foregroundColor(AppTheme.danger)
            }

            ForEach(member.tasks) { task in
                let isExpanded = expandedTaskIds.contains(task.id)
                let stuck = task.stuckSubtasks ?? []
                VStack(alignment: .leading, spacing: 6) {
                    Button {
                        if isExpanded {
                            expandedTaskIds.remove(task.id)
                        } else {
                            expandedTaskIds.insert(task.id)
                        }
                    } label: {
                        HStack(spacing: 8) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(task.title)
                                    .font(.caption.weight(.semibold))
                                    .foregroundColor(AppTheme.textPrimary)
                                    .multilineTextAlignment(.leading)
                                HStack(spacing: 8) {
                                    Text(String(format: "%.1fh", task.hours))
                                        .font(.caption2)
                                        .foregroundColor(AppTheme.info)
                                    if let prog = task.progress {
                                        Text("Tiến độ \(prog)%")
                                            .font(.caption2)
                                            .foregroundColor(AppTheme.textSecondary)
                                    }
                                    if !stuck.isEmpty {
                                        Text("\(stuck.count) tắc nghẽn")
                                            .font(.caption2.weight(.bold))
                                            .foregroundColor(AppTheme.warning)
                                    }
                                }
                            }
                            Spacer()
                            StatusPill(text: statusLabel(task.status), color: statusColor(task.status))
                            Image(systemName: isExpanded ? "chevron.up" : "chevron.down")
                                .font(.caption2)
                                .foregroundColor(AppTheme.textSecondary)
                        }
                    }
                    .buttonStyle(.plain)

                    if isExpanded {
                        VStack(alignment: .leading, spacing: 4) {
                            if let total = task.totalSub, let done = task.doneSub {
                                Text("Việc con hoàn thành: \(done)/\(total) • Hạn: \(DateFormatting.formatDate(task.dueDate))")
                                    .font(.caption2)
                                    .foregroundColor(AppTheme.textSecondary)
                            }
                            if stuck.isEmpty {
                                Text("Không có việc con bị trễ hạn.")
                                    .font(.caption2)
                                    .foregroundColor(AppTheme.success)
                            } else {
                                ForEach(stuck, id: \.self) { s in
                                    HStack {
                                        Text("• \(s.title) (\(s.assigneeName))")
                                            .font(.caption2)
                                            .foregroundColor(AppTheme.textPrimary)
                                        Spacer()
                                        Text("Trễ \(s.overdueDays) ngày")
                                            .font(.caption2.weight(.bold))
                                            .foregroundColor(AppTheme.danger)
                                    }
                                }
                            }
                        }
                        .padding(8)
                        .background(AppTheme.background.opacity(0.6))
                        .cornerRadius(8)
                    }
                }
                .padding(10)
                .background(AppTheme.surfaceElevated)
                .cornerRadius(10)
            }
        }
        .padding(14)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(member.isOverbooked ? AppTheme.danger.opacity(0.45) : AppTheme.border, lineWidth: 1)
        )
    }

    private func statusLabel(_ status: String) -> String {
        switch status {
        case "In Progress", "IN_PROGRESS": return "Đang làm"
        case "Review", "REVIEW": return "Chờ duyệt"
        case "External Review", "EXTERNAL_REVIEW": return "Đối tác"
        case "Done", "DONE": return "Hoàn thành"
        default: return "Cần làm"
        }
    }

    private func statusColor(_ status: String) -> Color {
        switch status {
        case "In Progress", "IN_PROGRESS": return AppTheme.warning
        case "Review", "REVIEW": return AppTheme.primary
        case "External Review", "EXTERNAL_REVIEW": return Color.purple
        case "Done", "DONE": return AppTheme.success
        default: return AppTheme.info
        }
    }

    private func loadRoadmap() async {
        guard let token = auth.token else { return }
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            items = try await APIClient.shared.request(
                "/api/roadmap",
                baseURL: auth.serverURL,
                token: token
            )
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

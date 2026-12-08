import SwiftUI
import Charts

struct AnalyticsNativeView: View {
    @EnvironmentObject var auth: AuthManager

    @State private var data: AnalyticsResponse?
    @State private var isLoading: Bool = false
    @State private var errorMessage: String?

    var body: some View {
        ZStack {
            AppTheme.background.ignoresSafeArea()

            if isLoading && data == nil {
                ProgressView("Đang tổng hợp KPI & Phân tích...")
                    .tint(AppTheme.primary)
                    .foregroundColor(AppTheme.textSecondary)
            } else if let res = data {
                GeometryReader { geo in
                    ScrollView(.vertical, showsIndicators: true) {
                        VStack(alignment: .leading, spacing: 16) {
                            accessHeader(res.accessLevel)

                            if let personal = res.personal {
                                personalSection(personal)
                            }

                            if let l3 = res.level3 {
                                level3Section(l3)
                            }

                            if let l2 = res.level2 {
                                level2Section(l2)
                            }

                            if let l1 = res.level1 {
                                level1Section(l1)
                            }
                        }
                        .padding(16)
                        .frame(width: geo.size.width, alignment: .topLeading)
                        .clipped()
                    }
                    .frame(width: geo.size.width, height: geo.size.height)
                    .refreshable { await loadAnalytics() }
                }
            } else {
                ScrollView {
                    EmptyStateView(
                        systemImage: "chart.bar.xaxis",
                        title: "Chưa có dữ liệu phân tích",
                        subtitle: errorMessage ?? "Kéo xuống để tải lại báo cáo hiệu suất."
                    )
                }
                .refreshable { await loadAnalytics() }
            }
        }
        .navigationTitle("Phân tích & KPI")
        .navigationBarTitleDisplayMode(.inline)
        .task { await loadAnalytics() }
    }

    private func accessHeader(_ level: Int) -> some View {
        let title: String
        switch level {
        case 1: title = "Cấp 1 • Ban Lãnh đạo / Quản trị Toàn viện"
        case 2: title = "Cấp 2 • Lãnh đạo Đơn vị / Bộ môn"
        case 3: title = "Cấp 3 • Trưởng nhóm chuyên môn"
        default: title = "Cấp 4 • Hiệu suất Cá nhân"
        }
        return HStack {
            StatusPill(text: title, color: AppTheme.info)
            Spacer()
        }
    }

    private func personalSection(_ p: AnalyticsResponse.Personal) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Tổng quan Cá nhân")
                .font(.headline)
                .foregroundColor(AppTheme.textPrimary)

            HStack(spacing: 10) {
                kpiTile(title: "Điểm hiệu suất", value: "\(Int(p.points))", color: AppTheme.primary)
                kpiTile(title: "Giờ họp", value: String(format: "%.1fh", p.meetingBurn), color: AppTheme.warning)
                kpiTile(title: "Wiki đã tạo", value: "\(p.wikiCount)", color: AppTheme.info)
            }

            if !p.byStatus.isEmpty {
                barCard(title: "Phân bổ công việc theo trạng thái", rows: p.byStatus, barColor: AppTheme.info)
            }
            if !p.byPriority.isEmpty {
                barCard(title: "Phân bổ theo mức độ ưu tiên", rows: p.byPriority, barColor: AppTheme.primary)
            }
            if let dx = p.dx {
                dxSummaryCard(title: "Chỉ số chuyển đổi số cá nhân (DX)", row: dx)
            }
        }
    }

    private func level3Section(_ l3: AnalyticsResponse.Level3) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Nhóm chuyên môn (Cấp 3)")
                .font(.headline)
                .foregroundColor(AppTheme.textPrimary)

            if !l3.byAssignee.isEmpty {
                barCard(title: "Khối lượng việc theo thành viên", rows: l3.byAssignee, barColor: AppTheme.info)
            }
            if !l3.leaderboard.isEmpty {
                barCard(title: "Bảng xếp hạng điểm hoàn thành", rows: l3.leaderboard, barColor: AppTheme.success)
            }
            if !l3.dx.isEmpty {
                dxMatrixCard(title: "Tương tác DX thành viên", rows: l3.dx)
            }
        }
    }

    private func level2Section(_ l2: AnalyticsResponse.Level2) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Đơn vị trực thuộc (Cấp 2)")
                    .font(.headline)
                    .foregroundColor(AppTheme.textPrimary)
                Spacer()
                StatusPill(text: "Liên nhóm: \(l2.crossTeamTasks)", color: AppTheme.info)
            }

            if !l2.byTeam.isEmpty {
                barCard(title: "Công việc theo nhóm / tổ", rows: l2.byTeam, barColor: AppTheme.primary)
            }
            if !l2.slaByTeam.isEmpty {
                slaCard(title: "SLA đúng hạn vs trễ hạn theo nhóm", rows: l2.slaByTeam)
            }
            if !l2.dx.isEmpty {
                dxMatrixCard(title: "Chuyển đổi số theo nhóm", rows: l2.dx)
            }
        }
    }

    private func level1Section(_ l1: AnalyticsResponse.Level1) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Toàn Hệ thống (Cấp 1)")
                    .font(.headline)
                    .foregroundColor(AppTheme.textPrimary)
                Spacer()
                StatusPill(text: "Liên đơn vị: \(l1.crossDivTasks)", color: AppTheme.warning)
            }

            if !l1.byDivision.isEmpty {
                barCard(title: "Phân bổ công việc theo Khoa / Viện", rows: l1.byDivision, barColor: AppTheme.info)
            }
            if !l1.slaByDivision.isEmpty {
                slaCard(title: "Tỷ lệ SLA theo Đơn vị", rows: l1.slaByDivision)
            }
            if !l1.ghostTelemetry.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Label("Giám sát công việc tồn đọng (Ghost Audit)", systemImage: "eye.trianglebadge.exclamationmark")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(AppTheme.danger)
                    ForEach(l1.ghostTelemetry) { row in
                        HStack {
                            Text(row.name)
                                .font(.caption)
                                .foregroundColor(AppTheme.textPrimary)
                            Spacer()
                            StatusPill(text: "\(row.pendingTasksCount) việc tồn", color: AppTheme.danger)
                        }
                    }
                }
                .padding(14)
                .background(AppTheme.surface)
                .cornerRadius(14)
            }
        }
    }

    private func kpiTile(title: String, value: String, color: Color) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(value)
                .font(.title3.bold())
                .foregroundColor(color)
            Text(title)
                .font(.caption2)
                .foregroundColor(AppTheme.textSecondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(AppTheme.surface)
        .cornerRadius(12)
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(AppTheme.border, lineWidth: 1))
    }

    private func barCard(title: String, rows: [AnalyticsNameVal], barColor: Color) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title)
                .font(.subheadline.weight(.bold))
                .foregroundColor(AppTheme.textPrimary)

            Chart(rows.prefix(8)) { item in
                BarMark(
                    x: .value("Giá trị", item.value),
                    y: .value("Mục", item.name)
                )
                .foregroundStyle(barColor.gradient)
                .cornerRadius(4)
            }
            .frame(height: CGFloat(max(120, min(8, rows.count) * 34)))
        }
        .padding(14)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
    }

    private func slaCard(title: String, rows: [AnalyticsSlaVal]) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(.subheadline.weight(.bold))
                .foregroundColor(AppTheme.textPrimary)
            ForEach(rows) { row in
                HStack {
                    Text(row.name)
                        .font(.caption.weight(.semibold))
                        .foregroundColor(AppTheme.textPrimary)
                    Spacer()
                    StatusPill(text: "Đúng hạn: \(row.onTime)", color: AppTheme.success)
                    StatusPill(text: "Trễ: \(row.late)", color: AppTheme.danger)
                }
            }
        }
        .padding(14)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
    }

    private func dxSummaryCard(title: String, row: AnalyticsPersonalDx) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.subheadline.weight(.bold))
                .foregroundColor(AppTheme.textPrimary)
            Text("Tạo việc: \(row.tasksCreated) • Nhận việc: \(row.tasksAssigned) • Chủ trì họp: \(row.meetingsOrganized) • Dự họp: \(row.meetingsAttended)")
                .font(.caption)
                .foregroundColor(AppTheme.textSecondary)
            Text("Tổng điểm tương tác số: \(row.totalInteractions)")
                .font(.caption.weight(.bold))
                .foregroundColor(AppTheme.info)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
    }

    private func dxMatrixCard(title: String, rows: [AnalyticsDxRow]) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(.subheadline.weight(.bold))
                .foregroundColor(AppTheme.textPrimary)
            ForEach(rows.prefix(10)) { r in
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(r.name)
                            .font(.caption.weight(.semibold))
                            .foregroundColor(AppTheme.textPrimary)
                        Text("Việc: \(r.tasksCreated)/\(r.tasksAssigned) • Họp: \(r.meetingsOrganized)/\(r.meetingsAttended)")
                            .font(.caption2)
                            .foregroundColor(AppTheme.textSecondary)
                    }
                    Spacer()
                    StatusPill(text: "\(r.totalInteractions) DX", color: AppTheme.info)
                }
            }
        }
        .padding(14)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
    }

    private func loadAnalytics() async {
        guard let token = auth.token else { return }
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            data = try await APIClient.shared.request(
                "/api/analytics",
                baseURL: auth.serverURL,
                token: token
            )
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

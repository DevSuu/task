import SwiftUI
import UniformTypeIdentifiers

struct PvcPickedFile: Identifiable {
    let id = UUID()
    let fileName: String
    let mimeType: String
    let data: Data
}

struct PvcNativeView: View {
    @EnvironmentObject var auth: AuthManager

    @State private var activities: [PvcActivityItem] = []
    @State private var summary: PvcSummary?
    @State private var definitions: [PvcDefinitionItem] = []
    @State private var orgUnits: [PvcOrgUnitItem] = []
    @State private var pvcRole: String = ""
    @State private var canApproveGlobal: Bool = false

    @State private var selectedStatus: String = "all"
    @State private var academicYearFilter: String = ""
    @State private var searchText: String = ""
    @State private var isLoading: Bool = false
    @State private var errorMessage: String?
    @State private var feedbackMessage: String?

    @State private var showSubmitSheet: Bool = false
    @State private var showDefinitionsSheet: Bool = false
    @State private var rejectTarget: PvcActivityItem?
    @State private var rejectReason: String = ""
    @State private var forwardTarget: PvcActivityItem?
    @State private var forwardUnitCode: String = ""
    @State private var forwardNote: String = ""

    // Submit form
    @State private var subYear: String = "2025-2026"
    @State private var subDefCode: String = ""
    @State private var subActivityName: String = ""
    @State private var subUnitCode: String = ""
    @State private var subCreditHours: String = "10"
    @State private var subDescription: String = ""
    @State private var pickedFiles: [PvcPickedFile] = []
    @State private var showFileImporter: Bool = false
    @State private var isSubmitting: Bool = false

    private var filteredActivities: [PvcActivityItem] {
        let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let y = academicYearFilter.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return activities.filter { item in
            if selectedStatus != "all" && item.status != selectedStatus { return false }
            if !y.isEmpty && !item.academicYear.lowercased().contains(y) { return false }
            if q.isEmpty { return true }
            return item.activityName.lowercased().contains(q)
                || (item.submitterName ?? "").lowercased().contains(q)
                || (item.approvalUnitName ?? "").lowercased().contains(q)
        }
    }

    var body: some View {
        ZStack {
            AppTheme.background.ignoresSafeArea()

            VStack(spacing: 0) {
                VStack(spacing: 10) {
                    if let s = summary {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                kpiChip(title: "Tổng", value: "\(s.total)", color: AppTheme.info)
                                kpiChip(title: "Chờ duyệt", value: "\(s.pendingCount)", color: AppTheme.warning)
                                kpiChip(title: "Đã duyệt", value: "\(s.approvedCount)", color: AppTheme.success)
                                kpiChip(title: "Từ chối", value: "\(s.rejectedCount)", color: AppTheme.danger)
                                kpiChip(title: "Giờ quy đổi", value: String(format: "%.1f", s.approvedCreditSum), color: AppTheme.primary)
                            }
                        }
                    }

                    HStack(spacing: 8) {
                        HStack(spacing: 6) {
                            Image(systemName: "magnifyingglass")
                                .foregroundColor(AppTheme.textSecondary)
                            TextField("Tìm hoạt động PVCD...", text: $searchText)
                                .foregroundColor(AppTheme.textPrimary)
                        }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 8)
                        .background(AppTheme.surface)
                        .cornerRadius(10)

                        TextField("Năm học", text: $academicYearFilter)
                            .frame(width: 96)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 8)
                            .background(AppTheme.surface)
                            .cornerRadius(10)
                            .foregroundColor(AppTheme.textPrimary)
                    }

                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            statusChip("all", "Tất cả")
                            statusChip("pending", "Chờ duyệt")
                            statusChip("approved", "Đã duyệt")
                            statusChip("rejected", "Từ chối")

                            if canApproveGlobal {
                                Button {
                                    Task { await bulkApprove() }
                                } label: {
                                    Label("Duyệt tất cả chờ", systemImage: "checkmark.seal.fill")
                                        .font(.caption.weight(.bold))
                                        .padding(.horizontal, 12)
                                        .padding(.vertical, 6)
                                        .background(AppTheme.success.opacity(0.2))
                                        .foregroundColor(AppTheme.success)
                                        .cornerRadius(16)
                                }
                            }
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 10)

                if let ok = feedbackMessage {
                    Text(ok)
                        .font(.caption.weight(.semibold))
                        .foregroundColor(AppTheme.success)
                        .padding(.horizontal, 16)
                }
                if let err = errorMessage {
                    Text(err)
                        .font(.caption.weight(.semibold))
                        .foregroundColor(AppTheme.danger)
                        .padding(.horizontal, 16)
                }

                if isLoading && activities.isEmpty {
                    Spacer()
                    ProgressView("Đang tải hồ sơ PVCD...")
                        .tint(AppTheme.primary)
                    Spacer()
                } else if filteredActivities.isEmpty {
                    ScrollView {
                        EmptyStateView(
                            systemImage: "doc.badge.gearshape.fill",
                            title: "Chưa có hoạt động PVCD",
                            subtitle: "Bấm nút + để khai báo hoạt động phục vụ cộng đồng & minh chứng."
                        )
                    }
                    .refreshable { await loadAll() }
                } else {
                    List {
                        ForEach(filteredActivities) { item in
                            activityCard(item)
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
        .navigationTitle("Định mức PVCD")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                Button {
                    showDefinitionsSheet = true
                } label: {
                    Image(systemName: "list.bullet.rectangle")
                        .foregroundColor(AppTheme.info)
                }
                Button {
                    prepareSubmitDefaults()
                    showSubmitSheet = true
                } label: {
                    Image(systemName: "plus.circle.fill")
                        .foregroundColor(AppTheme.primary)
                }
            }
        }
        .sheet(isPresented: $showSubmitSheet) { submitSheet }
        .sheet(isPresented: $showDefinitionsSheet) { definitionsSheet }
        .sheet(item: $rejectTarget) { item in rejectSheet(item) }
        .sheet(item: $forwardTarget) { item in forwardSheet(item) }
        .task { await loadAll() }
    }

    private func kpiChip(title: String, value: String, color: Color) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(value)
                .font(.subheadline.bold())
                .foregroundColor(color)
            Text(title)
                .font(.caption2)
                .foregroundColor(AppTheme.textSecondary)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(AppTheme.surface)
        .cornerRadius(10)
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(AppTheme.border, lineWidth: 1))
    }

    private func statusChip(_ key: String, _ label: String) -> some View {
        let active = selectedStatus == key
        return Button {
            selectedStatus = key
        } label: {
            Text(label)
                .font(.caption.weight(.semibold))
                .foregroundColor(active ? .white : AppTheme.textSecondary)
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(active ? AppTheme.primary : AppTheme.surface)
                .cornerRadius(16)
        }
    }

    private func activityCard(_ item: PvcActivityItem) -> some View {
        let color: Color = {
            switch item.status {
            case "approved": return AppTheme.success
            case "rejected": return AppTheme.danger
            default: return AppTheme.warning
            }
        }()
        let statusText: String = {
            switch item.status {
            case "approved": return "Đã duyệt"
            case "rejected": return "Từ chối"
            default: return "Chờ duyệt"
            }
        }()
        let isOwner = item.submittedById == auth.currentUser?.id

        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.activityName)
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(AppTheme.textPrimary)
                    Text("\(item.submitterName ?? "Giảng viên") • Năm \(item.academicYear)")
                        .font(.caption)
                        .foregroundColor(AppTheme.textSecondary)
                }
                Spacer()
                StatusPill(text: statusText, color: color)
            }

            HStack {
                if let unit = item.approvalUnitName ?? item.approvalUnitCode {
                    Text("Đơn vị duyệt: \(unit)")
                        .font(.caption2)
                        .foregroundColor(AppTheme.info)
                }
                Spacer()
                Text(String(format: "+%.1f giờ chuẩn", item.creditHours))
                    .font(.caption.weight(.bold))
                    .foregroundColor(AppTheme.primary)
            }

            if let files = item.evidence?.files, !files.isEmpty {
                Text("Minh chứng đính kèm: \(files.map { $0.originalName }.joined(separator: ", "))")
                    .font(.caption2)
                    .foregroundColor(AppTheme.textSecondary)
                    .lineLimit(2)
            }

            if let reason = item.rejectionReason, !reason.isEmpty {
                Text("Lý do từ chối: \(reason)")
                    .font(.caption)
                    .foregroundColor(AppTheme.danger)
            }

            if item.status == "pending" && (canApproveGlobal || isOwner) {
                HStack(spacing: 8) {
                    if canApproveGlobal {
                        Button("Duyệt") {
                            Task { await makeDecision(id: item.id, status: "approved", reason: nil) }
                        }
                        .font(.caption.weight(.bold))
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .background(AppTheme.success.opacity(0.2))
                        .foregroundColor(AppTheme.success)
                        .cornerRadius(8)

                        Button("Từ chối") {
                            rejectReason = ""
                            rejectTarget = item
                        }
                        .font(.caption.weight(.bold))
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .background(AppTheme.danger.opacity(0.2))
                        .foregroundColor(AppTheme.danger)
                        .cornerRadius(8)

                        Button("Chuyển đơn vị") {
                            forwardUnitCode = orgUnits.first?.code ?? ""
                            forwardNote = ""
                            forwardTarget = item
                        }
                        .font(.caption.weight(.bold))
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .background(AppTheme.info.opacity(0.2))
                        .foregroundColor(AppTheme.info)
                        .cornerRadius(8)
                    }

                    Spacer()

                    if isOwner {
                        Button("Rút hồ sơ") {
                            Task { await withdrawActivity(item.id) }
                        }
                        .font(.caption.weight(.bold))
                        .foregroundColor(AppTheme.danger)
                    }
                }
                .padding(.top, 4)
            }
        }
        .padding(14)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
    }

    private var submitSheet: some View {
        NavigationStack {
            Form {
                Section("Thông tin hoạt động PVCD") {
                    TextField("Năm học (vd: 2025-2026)", text: $subYear)
                    if !definitions.isEmpty {
                        Picker("Danh mục chuẩn", selection: $subDefCode) {
                            Text("-- Chọn danh mục --").tag("")
                            ForEach(definitions) { def in
                                Text("\(def.name) (\(String(format: "%.0f", def.effectiveCredits))h)")
                                    .tag(def.effectiveCode)
                            }
                        }
                        .onChange(of: subDefCode) { newCode in
                            if let def = definitions.first(where: { $0.effectiveCode == newCode }) {
                                if subActivityName.isEmpty { subActivityName = def.name }
                                subCreditHours = String(format: "%.0f", def.effectiveCredits)
                                if let unit = def.defaultApprovalUnitCode, !unit.isEmpty {
                                    subUnitCode = unit
                                }
                            }
                        }
                    }
                    TextField("Tên hoạt động cụ thể *", text: $subActivityName)
                    if !orgUnits.isEmpty {
                        Picker("Đơn vị xét duyệt", selection: $subUnitCode) {
                            ForEach(orgUnits) { u in
                                Text("\(u.name) (\(u.code))").tag(u.code)
                            }
                        }
                    } else {
                        TextField("Mã đơn vị duyệt *", text: $subUnitCode)
                    }
                    TextField("Số giờ quy đổi", text: $subCreditHours)
                        .keyboardType(.decimalPad)
                    TextField("Mô tả chi tiết / Vai trò tham gia", text: $subDescription, axis: .vertical)
                        .lineLimit(3...5)
                }

                Section("Tệp minh chứng đính kèm (\(pickedFiles.count))") {
                    Button {
                        showFileImporter = true
                    } label: {
                        Label("Chọn ảnh / PDF minh chứng từ iPhone", systemImage: "paperclip.badge.ellipsis")
                            .foregroundColor(AppTheme.info)
                    }

                    ForEach(pickedFiles) { f in
                        HStack {
                            Text(f.fileName)
                                .font(.caption)
                            Spacer()
                            Button(role: .destructive) {
                                pickedFiles.removeAll { $0.id == f.id }
                            } label: {
                                Image(systemName: "trash")
                            }
                        }
                    }
                }
            }
            .navigationTitle("Khai báo PVCD")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Hủy") { showSubmitSheet = false }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Nộp hồ sơ") {
                        Task { await submitActivity() }
                    }
                    .disabled(
                        isSubmitting
                        || subActivityName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                        || subUnitCode.isEmpty
                    )
                }
            }
            .fileImporter(
                isPresented: $showFileImporter,
                allowedContentTypes: [.data, .pdf, .image],
                allowsMultipleSelection: true
            ) { result in
                if case .success(let urls) = result {
                    for url in urls {
                        let accessed = url.startAccessingSecurityScopedResource()
                        defer { if accessed { url.stopAccessingSecurityScopedResource() } }
                        if let data = try? Data(contentsOf: url) {
                            let ext = url.pathExtension.lowercased()
                            let mime: String = {
                                switch ext {
                                case "pdf": return "application/pdf"
                                case "png": return "image/png"
                                case "jpg", "jpeg": return "image/jpeg"
                                default: return "application/octet-stream"
                                }
                            }()
                            pickedFiles.append(
                                PvcPickedFile(fileName: url.lastPathComponent, mimeType: mime, data: data)
                            )
                        }
                    }
                }
            }
        }
    }

    private var definitionsSheet: some View {
        NavigationStack {
            List(definitions) { def in
                VStack(alignment: .leading, spacing: 4) {
                    Text(def.name)
                        .font(.subheadline.weight(.bold))
                    HStack {
                        Text("Mã: \(def.effectiveCode)")
                            .font(.caption2)
                            .foregroundColor(AppTheme.textSecondary)
                        Spacer()
                        StatusPill(text: String(format: "Tối đa %.0f giờ", def.effectiveCredits), color: AppTheme.primary)
                    }
                    if let flow = def.approvalFlow, !flow.isEmpty {
                        Text("Quy trình: \(flow)")
                            .font(.caption2)
                            .foregroundColor(AppTheme.info)
                    }
                }
            }
            .navigationTitle("Danh mục định mức PVCD")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Đóng") { showDefinitionsSheet = false }
                }
            }
        }
    }

    private func rejectSheet(_ item: PvcActivityItem) -> some View {
        NavigationStack {
            Form {
                Section("Từ chối: \(item.activityName)") {
                    TextField("Nhập lý do từ chối *", text: $rejectReason, axis: .vertical)
                        .lineLimit(2...4)
                }
            }
            .navigationTitle("Từ chối hồ sơ")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Hủy") { rejectTarget = nil }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Xác nhận") {
                        Task {
                            await makeDecision(id: item.id, status: "rejected", reason: rejectReason)
                            rejectTarget = nil
                        }
                    }
                    .foregroundColor(AppTheme.danger)
                    .disabled(rejectReason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
        }
    }

    private func forwardSheet(_ item: PvcActivityItem) -> some View {
        NavigationStack {
            Form {
                Section("Chuyển xử lý: \(item.activityName)") {
                    Picker("Đơn vị nhận", selection: $forwardUnitCode) {
                        ForEach(orgUnits) { u in
                            Text("\(u.name) (\(u.code))").tag(u.code)
                        }
                    }
                    TextField("Ghi chú chuyển tiếp", text: $forwardNote, axis: .vertical)
                }
            }
            .navigationTitle("Chuyển đơn vị duyệt")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Hủy") { forwardTarget = nil }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Chuyển") {
                        Task {
                            await forwardActivity(item.id)
                            forwardTarget = nil
                        }
                    }
                    .disabled(forwardUnitCode.isEmpty)
                }
            }
        }
    }

    private func prepareSubmitDefaults() {
        if subDefCode.isEmpty, let first = definitions.first {
            subDefCode = first.effectiveCode
            subCreditHours = String(format: "%.0f", first.effectiveCredits)
        }
        if subUnitCode.isEmpty {
            subUnitCode = orgUnits.first?.code ?? ""
        }
    }

    private func loadAll() async {
        guard let token = auth.token else { return }
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        do {
            async let listReq: PvcListResponse = APIClient.shared.request(
                "/api/pvc/activities",
                baseURL: auth.serverURL,
                token: token
            )
            async let defReq: PvcDefinitionsResponse = APIClient.shared.request(
                "/api/pvc/activity-definitions",
                baseURL: auth.serverURL,
                token: token
            )
            async let orgReq: PvcOrgUnitsResponse = APIClient.shared.request(
                "/api/pvc/org-units",
                baseURL: auth.serverURL,
                token: token
            )
            async let ctxReq: PvcUserContextResponse = APIClient.shared.request(
                "/api/pvc/user-context",
                baseURL: auth.serverURL,
                token: token
            )

            let (list, defs, units, ctx) = try await (listReq, defReq, orgReq, ctxReq)
            activities = list.activities
            summary = list.summary
            definitions = defs.definitions
            orgUnits = units.orgUnits
            pvcRole = ctx.context.pvcRole ?? ""
            let isAdmin = auth.currentUser?.isAdmin ?? false
            let hasApprovals = !(ctx.context.approvalOrgUnitIds?.isEmpty ?? true)
            canApproveGlobal = isAdmin || hasApprovals || !pvcRole.isEmpty
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func submitActivity() async {
        guard let token = auth.token else { return }
        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }

        let fields: [String: String] = [
            "academicYear": subYear.trimmingCharacters(in: .whitespacesAndNewlines),
            "activityDefId": subDefCode,
            "activityName": subActivityName.trimmingCharacters(in: .whitespacesAndNewlines),
            "approvalUnitCode": subUnitCode,
            "creditHours": subCreditHours.trimmingCharacters(in: .whitespacesAndNewlines),
            "description": subDescription.trimmingCharacters(in: .whitespacesAndNewlines)
        ]
        let files = pickedFiles.map { (field: "files", fileName: $0.fileName, mimeType: $0.mimeType, data: $0.data) }

        do {
            let _: PvcActivityItem = try await APIClient.shared.uploadMultipart(
                "/api/pvc/activities",
                fields: fields,
                files: files,
                baseURL: auth.serverURL,
                token: token
            )
            subActivityName = ""
            subDescription = ""
            pickedFiles = []
            showSubmitSheet = false
            feedbackMessage = "Đã nộp hồ sơ PVCD thành công."
            await loadAll()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func makeDecision(id: String, status: String, reason: String?) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/pvc/activities/\(id)/decision",
                method: "POST",
                body: PvcDecisionRequest(status: status, rejectionReason: reason),
                baseURL: auth.serverURL,
                token: token
            )
            feedbackMessage = status == "approved" ? "Đã phê duyệt hồ sơ." : "Đã từ chối hồ sơ."
            await loadAll()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func forwardActivity(_ id: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/pvc/activities/\(id)/forward",
                method: "POST",
                body: PvcForwardRequest(toUnitCode: forwardUnitCode, note: forwardNote),
                baseURL: auth.serverURL,
                token: token
            )
            feedbackMessage = "Đã chuyển đơn vị xử lý."
            await loadAll()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func bulkApprove() async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/pvc/activities/bulk-decision",
                method: "POST",
                body: PvcBulkDecisionRequest(status: "approved"),
                baseURL: auth.serverURL,
                token: token
            )
            feedbackMessage = "Đã duyệt hàng loạt các hồ sơ đang chờ."
            await loadAll()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func withdrawActivity(_ id: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/pvc/activities/\(id)",
                method: "DELETE",
                baseURL: auth.serverURL,
                token: token
            )
            feedbackMessage = "Đã rút hồ sơ PVCD."
            await loadAll()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

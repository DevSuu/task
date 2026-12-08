import SwiftUI

struct AdminSuiteNativeView: View {
    @EnvironmentObject var auth: AuthManager

    @State private var data: AdminEquipmentResponse?
    @State private var uiText: UiTextResponse?
    @State private var selectedTab: Int = 0
    @State private var isLoading: Bool = false
    @State private var errorMessage: String?
    @State private var feedbackMessage: String?

    // Machine upsert
    @State private var showMachineSheet: Bool = false
    @State private var editingMachine: AdminMachineSummary?
    @State private var mName: String = ""
    @State private var mType: String = ""
    @State private var mStatus: String = "available"
    @State private var mLocation: String = ""
    @State private var mBuffer: String = "15"
    @State private var mThreshold: String = "200"
    @State private var mOrgId: String = ""
    @State private var mTechId: String = ""
    @State private var mSafetyId: String = ""

    // Consumable create
    @State private var showConsumableSheet: Bool = false
    @State private var cName: String = ""
    @State private var cMachineId: String = ""
    @State private var cStock: String = "10"
    @State private var cThreshold: String = "2"

    // Training grant
    @State private var showTrainingSheet: Bool = false
    @State private var tUserId: String = ""
    @State private var tMachineId: String = ""
    @State private var tMachineType: String = ""

    // UI Text editor
    @State private var uiLocale: String = "vi"
    @State private var uiEditKey: String?
    @State private var uiEditValue: String = ""

    private let tabs: [(Int, String)] = [
        (0, "Máy móc"),
        (1, "Bảo trì"),
        (2, "Vật tư"),
        (3, "Tập huấn"),
        (4, "Phân quyền"),
        (5, "Nhật ký TB"),
        (6, "Chữ hệ thống")
    ]

    var body: some View {
        ZStack {
            AppTheme.background.ignoresSafeArea()

            VStack(spacing: 0) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(tabs, id: \.0) { idx, title in
                            let active = selectedTab == idx
                            Button {
                                selectedTab = idx
                            } label: {
                                Text(title)
                                    .font(.caption.weight(.bold))
                                    .foregroundColor(active ? .white : AppTheme.textSecondary)
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 7)
                                    .background(active ? AppTheme.primary : AppTheme.surface)
                                    .cornerRadius(16)
                            }
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)
                }

                if let ok = feedbackMessage {
                    Text(ok).font(.caption.weight(.semibold)).foregroundColor(AppTheme.success).padding(.horizontal, 16)
                }
                if let err = errorMessage {
                    Text(err).font(.caption.weight(.semibold)).foregroundColor(AppTheme.danger).padding(.horizontal, 16)
                }

                if isLoading && data == nil {
                    Spacer()
                    ProgressView("Đang tải dữ liệu quản trị...")
                        .tint(AppTheme.primary)
                    Spacer()
                } else {
                    tabContent
                }
            }
        }
        .navigationTitle("Quản trị Thiết bị & Hệ thống")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if selectedTab == 0 {
                    Button { openCreateMachine() } label: {
                        Image(systemName: "plus.circle.fill").foregroundColor(AppTheme.primary)
                    }
                } else if selectedTab == 2 {
                    Button { showConsumableSheet = true } label: {
                        Image(systemName: "plus.circle.fill").foregroundColor(AppTheme.primary)
                    }
                } else if selectedTab == 3 {
                    Button {
                        tUserId = data?.profiles.first?.id ?? ""
                        showTrainingSheet = true
                    } label: {
                        Image(systemName: "plus.circle.fill").foregroundColor(AppTheme.primary)
                    }
                }
            }
        }
        .sheet(isPresented: $showMachineSheet) { machineSheet }
        .sheet(isPresented: $showConsumableSheet) { consumableSheet }
        .sheet(isPresented: $showTrainingSheet) { trainingSheet }
        .task { await loadAdminData() }
    }

    @ViewBuilder
    private var tabContent: some View {
        switch selectedTab {
        case 0: machinesList
        case 1: maintenanceList
        case 2: consumablesList
        case 3: trainingList
        case 4: usersRoleList
        case 5: notificationsLogList
        default: uiTextEditorList
        }
    }

    private var machinesList: some View {
        List(data?.machines ?? []) { m in
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(m.name).font(.subheadline.weight(.bold)).foregroundColor(AppTheme.textPrimary)
                        Text("\(m.type) • \(m.location)")
                            .font(.caption).foregroundColor(AppTheme.textSecondary)
                    }
                    Spacer()
                    StatusPill(text: m.status.uppercased(), color: m.status == "maintenance" ? AppTheme.danger : AppTheme.success)
                }

                Text("QR: \(m.qrToken) • Đã chạy: \(String(format: "%.1f", m.runtimeHours))/\(String(format: "%.0f", m.maintenanceThresholdHours))h")
                    .font(.caption2).foregroundColor(AppTheme.info)

                HStack(spacing: 10) {
                    Button("Sửa") { openEditMachine(m) }
                        .font(.caption.weight(.bold)).foregroundColor(AppTheme.info)
                    Button("Đổi QR") { Task { await qrAction(m.id, action: "regenerate") } }
                        .font(.caption.weight(.bold)).foregroundColor(AppTheme.warning)
                    Button(m.qrRetiredAt == nil ? "Thu hồi QR" : "Khôi phục QR") {
                        Task { await qrAction(m.id, action: m.qrRetiredAt == nil ? "retire" : "restore") }
                    }
                    .font(.caption.weight(.bold)).foregroundColor(AppTheme.primary)
                    Spacer()
                    Button("Xóa", role: .destructive) { Task { await deleteMachine(m.id) } }
                        .font(.caption.weight(.bold)).foregroundColor(AppTheme.danger)
                }
            }
            .padding(14).background(AppTheme.surface).cornerRadius(14)
            .listRowBackground(AppTheme.background).listRowSeparator(.hidden)
        }
        .listStyle(.plain).scrollContentBackground(.hidden)
        .refreshable { await loadAdminData() }
    }

    private var maintenanceList: some View {
        List(data?.machines ?? []) { m in
            let nearLimit = m.runtimeHours >= m.maintenanceThresholdHours * 0.85
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text(m.name).font(.subheadline.weight(.bold)).foregroundColor(AppTheme.textPrimary)
                    Spacer()
                    StatusPill(
                        text: String(format: "%.1f / %.0fh", m.runtimeHours, m.maintenanceThresholdHours),
                        color: nearLimit ? AppTheme.danger : AppTheme.info
                    )
                }
                HStack(spacing: 10) {
                    Button("Báo bảo trì") { Task { await maintenanceAction(m.id, action: "flag_maintenance") } }
                        .font(.caption.weight(.bold))
                        .padding(.horizontal, 10).padding(.vertical, 6)
                        .background(AppTheme.warning.opacity(0.2)).foregroundColor(AppTheme.warning).cornerRadius(8)
                    Button("Hoàn tất & Reset giờ") { Task { await maintenanceAction(m.id, action: "complete_reset") } }
                        .font(.caption.weight(.bold))
                        .padding(.horizontal, 10).padding(.vertical, 6)
                        .background(AppTheme.success.opacity(0.2)).foregroundColor(AppTheme.success).cornerRadius(8)
                }
            }
            .padding(14).background(AppTheme.surface).cornerRadius(14)
            .listRowBackground(AppTheme.background).listRowSeparator(.hidden)
        }
        .listStyle(.plain).scrollContentBackground(.hidden)
    }

    private var consumablesList: some View {
        List(data?.consumables ?? []) { item in
            let isLow = item.stockLevel <= item.lowStockThreshold
            HStack {
                VStack(alignment: .leading, spacing: 3) {
                    Text(item.name).font(.subheadline.weight(.bold)).foregroundColor(AppTheme.textPrimary)
                    Text("Ngưỡng thấp: \(String(format: "%.1f", item.lowStockThreshold)) \(item.unit ?? "")")
                        .font(.caption2).foregroundColor(AppTheme.textSecondary)
                }
                Spacer()
                Button("-1") { Task { await adjustConsumable(item, delta: -1) } }
                    .buttonStyle(.bordered)
                Text(String(format: "%.1f", item.stockLevel))
                    .font(.subheadline.bold())
                    .foregroundColor(isLow ? AppTheme.danger : AppTheme.success)
                Button("+1") { Task { await adjustConsumable(item, delta: 1) } }
                    .buttonStyle(.bordered)
                Button(role: .destructive) { Task { await deleteConsumable(item.id) } } label: {
                    Image(systemName: "trash").foregroundColor(AppTheme.danger)
                }
            }
            .padding(12).background(AppTheme.surface).cornerRadius(12)
            .listRowBackground(AppTheme.background).listRowSeparator(.hidden)
        }
        .listStyle(.plain).scrollContentBackground(.hidden)
    }

    private var trainingList: some View {
        List(data?.trainingRecords ?? []) { rec in
            let userName = data?.profiles.first(where: { $0.id == rec.userId })?.fullName ?? rec.userId
            let mName = data?.machines.first(where: { $0.id == rec.machineId })?.name ?? rec.machineType ?? "Tất cả"
            HStack {
                VStack(alignment: .leading, spacing: 3) {
                    Text(userName).font(.subheadline.weight(.bold)).foregroundColor(AppTheme.textPrimary)
                    Text("Thiết bị / Loại: \(mName)").font(.caption).foregroundColor(AppTheme.info)
                    if let exp = rec.expiresAt {
                        Text("Hết hạn: \(DateFormatting.formatDate(exp))")
                            .font(.caption2).foregroundColor(AppTheme.textSecondary)
                    }
                }
                Spacer()
                Button("Thu hồi", role: .destructive) { Task { await revokeTraining(rec.id) } }
                    .font(.caption.weight(.bold)).foregroundColor(AppTheme.danger)
            }
            .padding(12).background(AppTheme.surface).cornerRadius(12)
            .listRowBackground(AppTheme.background).listRowSeparator(.hidden)
        }
        .listStyle(.plain).scrollContentBackground(.hidden)
    }

    private var usersRoleList: some View {
        List(data?.profiles ?? []) { p in
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(p.fullName).font(.subheadline.weight(.bold)).foregroundColor(AppTheme.textPrimary)
                    Text(p.email ?? p.department ?? "").font(.caption2).foregroundColor(AppTheme.textSecondary)
                }
                Spacer()
                Menu {
                    ForEach(["admin", "lead_technician", "safety_officer", "supporting_staff", "leader", "lecturer", "student"], id: \.self) { role in
                        Button(role) { Task { await assignEquipRole(userId: p.id, role: role) } }
                    }
                } label: {
                    StatusPill(text: p.role, color: AppTheme.info)
                }
            }
            .padding(12).background(AppTheme.surface).cornerRadius(12)
            .listRowBackground(AppTheme.background).listRowSeparator(.hidden)
        }
        .listStyle(.plain).scrollContentBackground(.hidden)
    }

    private var notificationsLogList: some View {
        List(data?.notifications ?? []) { log in
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text(log.title ?? "Thông báo TB").font(.caption.weight(.bold)).foregroundColor(AppTheme.textPrimary)
                    Spacer()
                    StatusPill(text: log.channel ?? "app", color: AppTheme.info)
                }
                if let msg = log.message {
                    Text(msg).font(.caption).foregroundColor(AppTheme.textSecondary)
                }
                Text(DateFormatting.formatDateTime(log.createdAt))
                    .font(.caption2).foregroundColor(AppTheme.textSecondary)
            }
            .padding(12).background(AppTheme.surface).cornerRadius(12)
            .listRowBackground(AppTheme.background).listRowSeparator(.hidden)
        }
        .listStyle(.plain).scrollContentBackground(.hidden)
    }

    private var uiTextEditorList: some View {
        let keys = Array((uiText?.defaults[uiLocale] ?? [:]).keys).sorted()
        return VStack(spacing: 8) {
            Picker("Ngôn ngữ", selection: $uiLocale) {
                Text("Tiếng Việt (vi)").tag("vi")
                Text("English (en)").tag("en")
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, 16)

            List(keys, id: \.self) { key in
                let defaultVal = uiText?.defaults[uiLocale]?[key] ?? ""
                let overrideVal = uiText?.overrides[uiLocale]?[key]
                VStack(alignment: .leading, spacing: 6) {
                    Text(key).font(.caption.weight(.bold)).foregroundColor(AppTheme.info)
                    Text(overrideVal ?? defaultVal).font(.subheadline).foregroundColor(AppTheme.textPrimary)
                    if uiEditKey == key {
                        HStack {
                            TextField("Giá trị mới", text: $uiEditValue)
                                .textFieldStyle(.roundedBorder)
                            Button("Lưu") { Task { await saveUiText(key: key, value: uiEditValue) } }
                                .buttonStyle(.borderedProminent)
                        }
                    } else {
                        HStack {
                            Button("Chỉnh sửa nhãn") {
                                uiEditKey = key
                                uiEditValue = overrideVal ?? defaultVal
                            }
                            .font(.caption.weight(.bold)).foregroundColor(AppTheme.primary)
                            if overrideVal != nil {
                                Button("Khôi phục mặc định") {
                                    Task { await saveUiText(key: key, value: "") }
                                }
                                .font(.caption).foregroundColor(AppTheme.danger)
                            }
                        }
                    }
                }
                .padding(12).background(AppTheme.surface).cornerRadius(12)
                .listRowBackground(AppTheme.background).listRowSeparator(.hidden)
            }
            .listStyle(.plain).scrollContentBackground(.hidden)
        }
    }

    private var machineSheet: some View {
        NavigationStack {
            Form {
                TextField("Tên thiết bị *", text: $mName)
                TextField("Loại máy *", text: $mType)
                TextField("Vị trí phòng lab *", text: $mLocation)
                Picker("Trạng thái", selection: $mStatus) {
                    Text("available").tag("available")
                    Text("in_use").tag("in_use")
                    Text("maintenance").tag("maintenance")
                }
                TextField("Thời gian đệm (phút)", text: $mBuffer).keyboardType(.numberPad)
                TextField("Ngưỡng giờ bảo trì", text: $mThreshold).keyboardType(.decimalPad)
                Picker("Đơn vị quản lý", selection: $mOrgId) {
                    ForEach(data?.orgUnits ?? []) { o in Text(o.name).tag(o.id) }
                }
                Picker("Kỹ thuật viên chính", selection: $mTechId) {
                    ForEach(data?.profiles ?? []) { p in Text(p.fullName).tag(p.id) }
                }
                Picker("Cán bộ an toàn", selection: $mSafetyId) {
                    ForEach(data?.profiles ?? []) { p in Text(p.fullName).tag(p.id) }
                }
            }
            .navigationTitle(editingMachine == nil ? "Thêm thiết bị" : "Sửa thiết bị")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Hủy") { showMachineSheet = false } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Lưu") { Task { await saveMachine() } }
                        .disabled(mName.isEmpty || mType.isEmpty || mLocation.isEmpty)
                }
            }
        }
    }

    private var consumableSheet: some View {
        NavigationStack {
            Form {
                TextField("Tên vật tư *", text: $cName)
                Picker("Gắn với máy", selection: $cMachineId) {
                    Text("-- Dùng chung --").tag("")
                    ForEach(data?.machines ?? []) { m in Text(m.name).tag(m.id) }
                }
                TextField("Tồn kho ban đầu", text: $cStock).keyboardType(.decimalPad)
                TextField("Ngưỡng cảnh báo thấp", text: $cThreshold).keyboardType(.decimalPad)
            }
            .navigationTitle("Thêm vật tư tiêu hao")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Hủy") { showConsumableSheet = false } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Lưu") { Task { await createConsumable() } }.disabled(cName.isEmpty)
                }
            }
        }
    }

    private var trainingSheet: some View {
        NavigationStack {
            Form {
                Picker("Nhân sự / Sinh viên", selection: $tUserId) {
                    ForEach(data?.profiles ?? []) { p in Text(p.fullName).tag(p.id) }
                }
                Picker("Thiết bị cụ thể", selection: $tMachineId) {
                    Text("-- Theo loại máy --").tag("")
                    ForEach(data?.machines ?? []) { m in Text(m.name).tag(m.id) }
                }
                TextField("Hoặc loại thiết bị (vd: Máy in 3D)", text: $tMachineType)
            }
            .navigationTitle("Cấp chứng chỉ tập huấn")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Hủy") { showTrainingSheet = false } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Cấp chứng chỉ") { Task { await grantTraining() } }.disabled(tUserId.isEmpty)
                }
            }
        }
    }

    private func openCreateMachine() {
        editingMachine = nil
        mName = ""; mType = ""; mStatus = "available"; mLocation = ""; mBuffer = "15"; mThreshold = "200"
        mOrgId = data?.orgUnits.first?.id ?? ""
        mTechId = data?.profiles.first?.id ?? ""
        mSafetyId = data?.profiles.first?.id ?? ""
        showMachineSheet = true
    }

    private func openEditMachine(_ m: AdminMachineSummary) {
        editingMachine = m
        mName = m.name; mType = m.type; mStatus = m.status; mLocation = m.location
        mBuffer = "\(m.bufferMinutes)"
        mThreshold = String(format: "%.0f", m.maintenanceThresholdHours)
        mOrgId = m.ownerLevel3UnitId; mTechId = m.leadTechnicianId; mSafetyId = m.safetyOfficerId
        showMachineSheet = true
    }

    private func loadAdminData() async {
        guard let token = auth.token else { return }
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            async let eqReq: AdminEquipmentResponse = APIClient.shared.request(
                "/api/mobile/admin-equipment",
                baseURL: auth.serverURL,
                token: token
            )
            async let uiReq: UiTextResponse = APIClient.shared.request(
                "/api/admin/ui-text",
                baseURL: auth.serverURL,
                token: token
            )
            let (eq, ui) = try await (eqReq, uiReq)
            data = eq
            uiText = ui
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func saveMachine() async {
        guard let token = auth.token else { return }
        let payload = MachineAdminUpsertRequest(
            name: mName, type: mType, status: mStatus, location: mLocation,
            bufferMinutes: Int(mBuffer) ?? 15,
            runtimeHours: editingMachine?.runtimeHours ?? 0,
            maintenanceThresholdHours: Double(mThreshold) ?? 200,
            ownerLevel3UnitId: mOrgId, leadTechnicianId: mTechId, safetyOfficerId: mSafetyId
        )
        do {
            if let existing = editingMachine {
                try await APIClient.shared.send("/api/admin/machines/\(existing.id)", method: "PUT", body: payload, baseURL: auth.serverURL, token: token)
            } else {
                try await APIClient.shared.send("/api/admin/machines", method: "POST", body: payload, baseURL: auth.serverURL, token: token)
            }
            showMachineSheet = false
            await loadAdminData()
        } catch { errorMessage = error.localizedDescription }
    }

    private func qrAction(_ id: String, action: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/admin/machines/\(id)/qr", method: "POST",
                body: MachineQrActionRequest(action: action, redirectMachineId: nil),
                baseURL: auth.serverURL, token: token
            )
            feedbackMessage = "Đã cập nhật trạng thái QR."
            await loadAdminData()
        } catch { errorMessage = error.localizedDescription }
    }

    private func deleteMachine(_ id: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send("/api/admin/machines/\(id)", method: "DELETE", baseURL: auth.serverURL, token: token)
            await loadAdminData()
        } catch { errorMessage = error.localizedDescription }
    }

    private func maintenanceAction(_ id: String, action: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/admin/maintenance", method: "POST",
                body: MaintenanceActionRequest(machineId: id, action: action, description: "Cập nhật từ iOS App"),
                baseURL: auth.serverURL, token: token
            )
            feedbackMessage = "Đã cập nhật trạng thái bảo trì."
            await loadAdminData()
        } catch { errorMessage = error.localizedDescription }
    }

    private func createConsumable() async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/admin/consumables", method: "POST",
                body: CreateConsumableRequest(
                    name: cName, machineId: cMachineId.isEmpty ? nil : cMachineId,
                    stockLevel: Double(cStock) ?? 10, lowStockThreshold: Double(cThreshold) ?? 2
                ),
                baseURL: auth.serverURL, token: token
            )
            cName = ""; showConsumableSheet = false
            await loadAdminData()
        } catch { errorMessage = error.localizedDescription }
    }

    private func adjustConsumable(_ item: ConsumableItem, delta: Double) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/admin/consumables", method: "PATCH",
                body: PatchConsumableRequest(id: item.id, stockLevel: max(0, item.stockLevel + delta)),
                baseURL: auth.serverURL, token: token
            )
            await loadAdminData()
        } catch { errorMessage = error.localizedDescription }
    }

    private func deleteConsumable(_ id: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send("/api/admin/consumables", method: "DELETE", body: DeleteByIdRequest(id: id), baseURL: auth.serverURL, token: token)
            await loadAdminData()
        } catch { errorMessage = error.localizedDescription }
    }

    private func grantTraining() async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/admin/training", method: "POST",
                body: GrantTrainingRequest(
                    userId: tUserId,
                    machineId: tMachineId.isEmpty ? nil : tMachineId,
                    machineType: tMachineType.isEmpty ? nil : tMachineType,
                    expiresAt: nil
                ),
                baseURL: auth.serverURL, token: token
            )
            showTrainingSheet = false
            await loadAdminData()
        } catch { errorMessage = error.localizedDescription }
    }

    private func revokeTraining(_ id: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send("/api/admin/training", method: "DELETE", body: DeleteByIdRequest(id: id), baseURL: auth.serverURL, token: token)
            await loadAdminData()
        } catch { errorMessage = error.localizedDescription }
    }

    private func assignEquipRole(userId: String, role: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/admin/equip-users", method: "PATCH",
                body: AssignEquipRoleRequest(userId: userId, equipHubRole: role),
                baseURL: auth.serverURL, token: token
            )
            await loadAdminData()
        } catch { errorMessage = error.localizedDescription }
    }

    private func saveUiText(key: String, value: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/admin/ui-text", method: "PATCH",
                body: PatchUiTextRequest(locale: uiLocale, key: key, value: value),
                baseURL: auth.serverURL, token: token
            )
            uiEditKey = nil
            await loadAdminData()
        } catch { errorMessage = error.localizedDescription }
    }
}

import SwiftUI

private struct PatchTeamMemberReq: Encodable {
    let role: String?
    let orgUnitId: String?
}

private struct CreateOrgReq: Encodable {
    let name: String
    let level: Int
    let parentId: String?
}

private struct RenameOrgReq: Encodable {
    let id: String
    let newName: String
}

private struct AddOrgLeaderReq: Encodable {
    let userId: String
    let title: String
    let isPrimary: Bool
    let canApprove: Bool
}

struct TeamNativeView: View {
    @EnvironmentObject var auth: AuthManager

    @State private var members: [TeamMemberItem] = []
    @State private var orgs: [TeamOrgItem] = []
    @State private var sectionTab: Int = 0
    @State private var searchText: String = ""
    @State private var expandedMemberIds: Set<String> = []
    @State private var isLoading: Bool = false
    @State private var errorMessage: String?

    @State private var showCreateMember: Bool = false
    @State private var mName: String = ""
    @State private var mEmail: String = ""
    @State private var mRole: String = "Employee"
    @State private var mOrgId: String = ""

    @State private var editingMember: TeamMemberItem?
    @State private var editRole: String = "Employee"
    @State private var editOrgId: String = ""

    @State private var showCreateOrg: Bool = false
    @State private var oName: String = ""
    @State private var oLevel: Int = 2
    @State private var oParentId: String = ""

    @State private var leaderTargetOrg: TeamOrgItem?
    @State private var leaderUserId: String = ""
    @State private var leaderTitle: String = "Trưởng đơn vị"
    @State private var leaderPrimary: Bool = true
    @State private var leaderCanApprove: Bool = true

    @State private var renameTargetOrg: TeamOrgItem?
    @State private var renameText: String = ""

    private var isAdmin: Bool {
        auth.currentUser?.isAdmin ?? false
    }

    private var filteredMembers: [TeamMemberItem] {
        let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return members }
        return members.filter { m in
            (m.name ?? "").lowercased().contains(q)
            || (m.email ?? "").lowercased().contains(q)
            || (m.orgUnit?.name ?? "").lowercased().contains(q)
            || m.role.lowercased().contains(q)
        }
    }

    var body: some View {
        ZStack {
            AppTheme.background.ignoresSafeArea()

            VStack(spacing: 0) {
                Picker("Chế độ", selection: $sectionTab) {
                    Text("Nhân sự (\(members.count))").tag(0)
                    Text("Đơn vị (\(orgs.count))").tag(1)
                }
                .pickerStyle(.segmented)
                .padding(.horizontal, 16)
                .padding(.top, 10)

                if sectionTab == 0 {
                    HStack(spacing: 8) {
                        Image(systemName: "magnifyingglass")
                            .foregroundColor(AppTheme.textSecondary)
                        TextField("Tìm nhân sự, email, đơn vị...", text: $searchText)
                            .foregroundColor(AppTheme.textPrimary)
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(AppTheme.surface)
                    .cornerRadius(10)
                    .padding(.horizontal, 16)
                    .padding(.top, 8)
                }

                if let err = errorMessage {
                    Text(err)
                        .font(.caption)
                        .foregroundColor(AppTheme.danger)
                        .padding(.horizontal, 16)
                        .padding(.top, 6)
                }

                if isLoading && members.isEmpty {
                    Spacer()
                    ProgressView("Đang tải danh sách nhân sự & tổ chức...")
                        .tint(AppTheme.primary)
                    Spacer()
                } else if sectionTab == 0 {
                    membersListView
                } else {
                    orgsListView
                }
            }
        }
        .navigationTitle("Nhân sự & Tổ chức")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if isAdmin {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        if sectionTab == 0 {
                            if mOrgId.isEmpty { mOrgId = orgs.first?.id ?? "" }
                            showCreateMember = true
                        } else {
                            showCreateOrg = true
                        }
                    } label: {
                        Image(systemName: "plus.circle.fill")
                            .foregroundColor(AppTheme.primary)
                    }
                }
            }
        }
        .sheet(isPresented: $showCreateMember) { createMemberSheet }
        .sheet(item: $editingMember) { m in editMemberSheet(m) }
        .sheet(isPresented: $showCreateOrg) { createOrgSheet }
        .sheet(item: $leaderTargetOrg) { org in addLeaderSheet(org) }
        .sheet(item: $renameTargetOrg) { org in renameOrgSheet(org) }
        .task { await loadTeam() }
    }

    private var membersListView: some View {
        List {
            ForEach(filteredMembers) { m in
                let isExpanded = expandedMemberIds.contains(m.id)
                VStack(alignment: .leading, spacing: 8) {
                    HStack(alignment: .top) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(m.name ?? m.email ?? "Thành viên")
                                .font(.subheadline.weight(.bold))
                                .foregroundColor(AppTheme.textPrimary)
                            if let email = m.email {
                                Text(email)
                                    .font(.caption2)
                                    .foregroundColor(AppTheme.textSecondary)
                            }
                            if let orgName = m.orgUnit?.name {
                                Text(orgName)
                                    .font(.caption)
                                    .foregroundColor(AppTheme.info)
                            }
                        }
                        Spacer()
                        VStack(alignment: .trailing, spacing: 4) {
                            StatusPill(text: m.role, color: m.role.lowercased() == "admin" ? AppTheme.primary : AppTheme.info)
                            if let pts = m.velocityPoints {
                                Text("\(pts) điểm")
                                    .font(.caption2.weight(.semibold))
                                    .foregroundColor(AppTheme.success)
                            }
                        }
                    }

                    if let leaderships = m.leaderships, !leaderships.isEmpty {
                        Text("Chức vụ: " + leaderships.map { "\($0.title ?? "Lãnh đạo") (\($0.orgUnit?.name ?? ""))" }.joined(separator: ", "))
                            .font(.caption2)
                            .foregroundColor(AppTheme.warning)
                    }

                    HStack(spacing: 12) {
                        Button {
                            if isExpanded { expandedMemberIds.remove(m.id) }
                            else { expandedMemberIds.insert(m.id) }
                        } label: {
                            Label(
                                isExpanded ? "Ẩn việc & lịch" : "Xem \((m.tasksAssigned?.count ?? 0)) việc, \((m.eventsAssigned?.count ?? 0)) lịch",
                                systemImage: isExpanded ? "chevron.up" : "chevron.down"
                            )
                            .font(.caption.weight(.semibold))
                            .foregroundColor(AppTheme.info)
                        }
                        Spacer()
                        if isAdmin {
                            Button("Sửa") {
                                editRole = m.role
                                editOrgId = m.orgUnit?.id ?? ""
                                editingMember = m
                            }
                            .font(.caption.weight(.bold))
                            .foregroundColor(AppTheme.primary)

                            Button("Xóa") {
                                Task { await deleteMember(m.id) }
                            }
                            .font(.caption.weight(.bold))
                            .foregroundColor(AppTheme.danger)
                        }
                    }

                    if isExpanded {
                        VStack(alignment: .leading, spacing: 4) {
                            ForEach(m.tasksAssigned ?? []) { t in
                                Text("• [\(t.status)] \(t.title)")
                                    .font(.caption2)
                                    .foregroundColor(AppTheme.textPrimary)
                            }
                            ForEach(m.eventsAssigned ?? []) { ev in
                                Text("• [Lịch] \(ev.title) (\(DateFormatting.formatDateTime(ev.startTime)))")
                                    .font(.caption2)
                                    .foregroundColor(AppTheme.textSecondary)
                            }
                        }
                        .padding(8)
                        .background(AppTheme.surfaceElevated)
                        .cornerRadius(8)
                    }
                }
                .padding(14)
                .background(AppTheme.surface)
                .cornerRadius(14)
                .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
                .listRowBackground(AppTheme.background)
                .listRowSeparator(.hidden)
                .listRowInsets(EdgeInsets(top: 5, leading: 16, bottom: 5, trailing: 16))
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .refreshable { await loadTeam() }
    }

    private var orgsListView: some View {
        List {
            ForEach(orgs.sorted { $0.level < $1.level }) { org in
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(org.name)
                                .font(.subheadline.weight(.bold))
                                .foregroundColor(AppTheme.textPrimary)
                            Text("Cấp \(org.level)" + (org.parent != nil ? " • Thuộc: \(org.parent!.name)" : ""))
                                .font(.caption2)
                                .foregroundColor(AppTheme.textSecondary)
                        }
                        Spacer()
                        if isAdmin {
                            Menu("Tác vụ") {
                                Button("Thêm lãnh đạo") {
                                    leaderUserId = members.first?.id ?? ""
                                    leaderTargetOrg = org
                                }
                                Button("Đổi tên đơn vị") {
                                    renameText = org.name
                                    renameTargetOrg = org
                                }
                                Button("Xóa đơn vị", role: .destructive) {
                                    Task { await deleteOrg(org.id) }
                                }
                            }
                            .font(.caption.weight(.bold))
                        }
                    }

                    if let leaders = org.leaders, !leaders.isEmpty {
                        ForEach(leaders) { l in
                            HStack {
                                Text("★ \(l.user?.name ?? "Lãnh đạo") — \(l.title ?? "Quản lý")")
                                    .font(.caption)
                                    .foregroundColor(AppTheme.info)
                                Spacer()
                                if isAdmin {
                                    Button {
                                        Task { await removeLeader(orgId: org.id, leaderId: l.id) }
                                    } label: {
                                        Image(systemName: "xmark.circle.fill")
                                            .foregroundColor(AppTheme.danger)
                                    }
                                }
                            }
                        }
                    }
                }
                .padding(14)
                .background(AppTheme.surface)
                .cornerRadius(14)
                .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
                .listRowBackground(AppTheme.background)
                .listRowSeparator(.hidden)
                .listRowInsets(EdgeInsets(top: 5, leading: 16, bottom: 5, trailing: 16))
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .refreshable { await loadTeam() }
    }

    private var createMemberSheet: some View {
        NavigationStack {
            Form {
                TextField("Họ và tên *", text: $mName)
                TextField("Email *", text: $mEmail)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                Picker("Vai trò", selection: $mRole) {
                    Text("Nhân sự (Employee)").tag("Employee")
                    Text("Lãnh đạo (Leader)").tag("Leader")
                    Text("Sinh viên (Student)").tag("Student")
                    Text("Quản trị (Admin)").tag("Admin")
                }
                Picker("Đơn vị", selection: $mOrgId) {
                    Text("-- Không chọn --").tag("")
                    ForEach(orgs) { o in Text(o.name).tag(o.id) }
                }
            }
            .navigationTitle("Thêm thành viên")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Hủy") { showCreateMember = false } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Tạo") { Task { await createMember() } }
                        .disabled(mName.isEmpty || mEmail.isEmpty)
                }
            }
        }
    }

    private func editMemberSheet(_ member: TeamMemberItem) -> some View {
        NavigationStack {
            Form {
                Section(member.name ?? member.email ?? "Thành viên") {
                    Picker("Vai trò", selection: $editRole) {
                        Text("Nhân sự (Employee)").tag("Employee")
                        Text("Lãnh đạo (Leader)").tag("Leader")
                        Text("Sinh viên (Student)").tag("Student")
                        Text("Quản trị (Admin)").tag("Admin")
                    }
                    Picker("Đơn vị", selection: $editOrgId) {
                        Text("-- Chưa phân bổ --").tag("")
                        ForEach(orgs) { o in Text(o.name).tag(o.id) }
                    }
                }
            }
            .navigationTitle("Cập nhật nhân sự")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Hủy") { editingMember = nil } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Lưu") { Task { await saveMemberEdit(member.id) } }
                }
            }
        }
    }

    private var createOrgSheet: some View {
        NavigationStack {
            Form {
                TextField("Tên đơn vị / phòng ban *", text: $oName)
                Picker("Cấp tổ chức", selection: $oLevel) {
                    Text("Cấp 1 (Khoa / Viện)").tag(1)
                    Text("Cấp 2 (Bộ môn / Phòng)").tag(2)
                    Text("Cấp 3 (Nhóm chuyên môn)").tag(3)
                }
                Picker("Đơn vị cha", selection: $oParentId) {
                    Text("-- Không có --").tag("")
                    ForEach(orgs) { o in Text(o.name).tag(o.id) }
                }
            }
            .navigationTitle("Tạo đơn vị mới")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Hủy") { showCreateOrg = false } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Tạo") { Task { await createOrg() } }
                        .disabled(oName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
        }
    }

    private func addLeaderSheet(_ org: TeamOrgItem) -> some View {
        NavigationStack {
            Form {
                Section("Đơn vị: \(org.name)") {
                    Picker("Thành viên", selection: $leaderUserId) {
                        ForEach(members) { m in
                            Text(m.name ?? m.email ?? m.id).tag(m.id)
                        }
                    }
                    TextField("Chức danh", text: $leaderTitle)
                    Toggle("Trưởng đơn vị chính", isOn: $leaderPrimary)
                    Toggle("Có quyền phê duyệt", isOn: $leaderCanApprove)
                }
            }
            .navigationTitle("Bổ nhiệm lãnh đạo")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Hủy") { leaderTargetOrg = nil } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Lưu") { Task { await addLeader(org.id) } }
                        .disabled(leaderUserId.isEmpty)
                }
            }
        }
    }

    private func renameOrgSheet(_ org: TeamOrgItem) -> some View {
        NavigationStack {
            Form {
                TextField("Tên đơn vị mới", text: $renameText)
            }
            .navigationTitle("Đổi tên đơn vị")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Hủy") { renameTargetOrg = nil } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Lưu") { Task { await renameOrg(org.id) } }
                        .disabled(renameText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
        }
    }

    private func loadTeam() async {
        guard let token = auth.token else { return }
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            let res: TeamResponse = try await APIClient.shared.request(
                "/api/team",
                baseURL: auth.serverURL,
                token: token
            )
            members = res.members
            orgs = res.orgs
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func createMember() async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/team",
                method: "POST",
                body: CreateTeamMemberRequest(
                    name: mName.trimmingCharacters(in: .whitespacesAndNewlines),
                    email: mEmail.trimmingCharacters(in: .whitespacesAndNewlines),
                    role: mRole,
                    orgUnitId: mOrgId.isEmpty ? nil : mOrgId
                ),
                baseURL: auth.serverURL,
                token: token
            )
            mName = ""; mEmail = ""; showCreateMember = false
            await loadTeam()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func saveMemberEdit(_ id: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/team/members/\(id)",
                method: "PATCH",
                body: PatchTeamMemberReq(role: editRole, orgUnitId: editOrgId.isEmpty ? nil : editOrgId),
                baseURL: auth.serverURL,
                token: token
            )
            editingMember = nil
            await loadTeam()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteMember(_ id: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send("/api/team?id=\(id)", method: "DELETE", baseURL: auth.serverURL, token: token)
            await loadTeam()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func createOrg() async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/orgs",
                method: "POST",
                body: CreateOrgReq(
                    name: oName.trimmingCharacters(in: .whitespacesAndNewlines),
                    level: oLevel,
                    parentId: oParentId.isEmpty ? nil : oParentId
                ),
                baseURL: auth.serverURL,
                token: token
            )
            oName = ""; showCreateOrg = false
            await loadTeam()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func renameOrg(_ id: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/orgs",
                method: "PATCH",
                body: RenameOrgReq(id: id, newName: renameText.trimmingCharacters(in: .whitespacesAndNewlines)),
                baseURL: auth.serverURL,
                token: token
            )
            renameTargetOrg = nil
            await loadTeam()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteOrg(_ id: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send("/api/orgs?id=\(id)", method: "DELETE", baseURL: auth.serverURL, token: token)
            await loadTeam()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func addLeader(_ orgId: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/orgs/\(orgId)/leaders",
                method: "POST",
                body: AddOrgLeaderReq(userId: leaderUserId, title: leaderTitle, isPrimary: leaderPrimary, canApprove: leaderCanApprove),
                baseURL: auth.serverURL,
                token: token
            )
            leaderTargetOrg = nil
            await loadTeam()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func removeLeader(orgId: String, leaderId: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/orgs/\(orgId)/leaders?leaderId=\(leaderId)",
                method: "DELETE",
                baseURL: auth.serverURL,
                token: token
            )
            await loadTeam()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

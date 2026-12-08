import SwiftUI

struct CreateTaskSheet: View {
    @EnvironmentObject var auth: AuthManager
    @Environment(\.dismiss) private var dismiss

    let boards: [BoardItem]
    let defaultBoardId: String?
    var onCreated: () -> Void

    @State private var title: String = ""
    @State private var description: String = ""
    @State private var taskType: String = "KPI"
    @State private var priority: String = "Medium"
    @State private var hasDueDate: Bool = true
    @State private var dueDate: Date = Calendar.current.date(byAdding: .day, value: 3, to: Date()) ?? Date()
    @State private var estimatedHoursText: String = ""
    @State private var isPrivate: Bool = false
    @State private var selectedBoardId: String = ""

    @State private var members: [SimpleUser] = []
    @State private var orgs: [SimpleOrgUnit] = []
    @State private var selectedAssigneeIds: Set<String> = []
    @State private var selectedGroupIds: Set<String> = []
    @State private var descMentions: [MentionCandidate] = []
    @State private var assigneeSearch: String = ""
    @State private var isSubmitting: Bool = false
    @State private var errorMessage: String?

    private var mentionCandidates: [MentionCandidate] {
        let orgCands = orgs.map { MentionCandidate(id: $0.id, name: $0.name, isGroup: true) }
        let userCands = members.filter { $0.id != auth.currentUser?.id }.map {
            MentionCandidate(id: $0.id, name: $0.name ?? $0.email ?? $0.id, isGroup: false)
        }
        return orgCands + userCands
    }

    private var filteredMembers: [SimpleUser] {
        let q = assigneeSearch.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if q.isEmpty { return members }
        return members.filter { ($0.name ?? $0.email ?? "").lowercased().contains(q) }
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Thông tin công việc") {
                    TextField("Tiêu đề công việc *", text: $title)
                    HStack(alignment: .bottom, spacing: 8) {
                        TextField("Mô tả chi tiết (gõ @ để tag)...", text: $description, axis: .vertical)
                            .lineLimit(3...6)
                        Button {
                            description += (description.isEmpty || description.last?.isWhitespace == true) ? "@" : " @"
                        } label: {
                            Image(systemName: "at")
                                .font(.caption.weight(.bold))
                                .padding(7)
                                .background(AppTheme.info.opacity(0.18))
                                .foregroundColor(AppTheme.info)
                                .cornerRadius(8)
                        }
                        .buttonStyle(.plain)
                    }

                    if let active = MentionHelper.activeQuery(in: description) {
                        let q = MentionHelper.normalizeSearch(active.query)
                        let matches = mentionCandidates.filter { q.isEmpty || MentionHelper.normalizeSearch($0.name).contains(q) }.prefix(6)
                        if !matches.isEmpty {
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 6) {
                                    ForEach(Array(matches)) { cand in
                                        Button {
                                            description = MentionHelper.apply(cand, to: description, triggerIndex: active.triggerIndex)
                                            descMentions.append(cand)
                                        } label: {
                                            Text(cand.isGroup ? "🏢 \(cand.name)" : "@\(cand.name)")
                                                .font(.caption.weight(.bold))
                                                .padding(.horizontal, 10)
                                                .padding(.vertical, 6)
                                                .background(AppTheme.info.opacity(0.2))
                                                .foregroundColor(AppTheme.info)
                                                .cornerRadius(14)
                                        }
                                        .buttonStyle(.plain)
                                    }
                                }
                            }
                        }
                    }

                    Picker("Loại nhiệm vụ", selection: $taskType) {
                        Text("KPI").tag("KPI")
                        Text("Hành chính").tag("Administrative")
                        Text("Cá nhân").tag("Personal")
                    }

                    Picker("Độ ưu tiên", selection: $priority) {
                        Text("Thấp").tag("Low")
                        Text("Trung bình").tag("Medium")
                        Text("Cao").tag("High")
                    }

                    TextField("Số giờ ước tính (ví dụ: 4)", text: $estimatedHoursText)
                        .keyboardType(.decimalPad)

                    if !boards.isEmpty {
                        Picker("Bảng dự án", selection: $selectedBoardId) {
                            Text("Không gắn bảng").tag("")
                            ForEach(boards) { b in
                                Text("📁 \(b.name)").tag(b.id)
                            }
                        }
                    }

                    Toggle("Công việc riêng tư", isOn: $isPrivate)
                }

                Section("Hạn hoàn thành") {
                    Toggle("Đặt hạn chót", isOn: $hasDueDate)
                    if hasDueDate {
                        DatePicker("Hạn", selection: $dueDate, displayedComponents: [.date, .hourAndMinute])
                    }
                }

                if !orgs.isEmpty {
                    Section("Giao theo Đơn vị (\(selectedGroupIds.count))") {
                        ForEach(orgs) { org in
                            Button {
                                if selectedGroupIds.contains(org.id) {
                                    selectedGroupIds.remove(org.id)
                                } else {
                                    selectedGroupIds.insert(org.id)
                                }
                            } label: {
                                HStack {
                                    Text(org.name).foregroundColor(AppTheme.textPrimary)
                                    Spacer()
                                    if selectedGroupIds.contains(org.id) {
                                        Image(systemName: "checkmark.circle.fill").foregroundColor(.purple)
                                    }
                                }
                            }
                        }
                    }
                }

                Section("Người thực hiện (\(selectedAssigneeIds.count))") {
                    TextField("Tìm nhân sự...", text: $assigneeSearch)
                    ForEach(filteredMembers) { user in
                        Button {
                            if selectedAssigneeIds.contains(user.id) {
                                selectedAssigneeIds.remove(user.id)
                            } else {
                                selectedAssigneeIds.insert(user.id)
                            }
                        } label: {
                            HStack {
                                VStack(alignment: .leading) {
                                    Text(user.name ?? user.email ?? user.id)
                                        .foregroundColor(AppTheme.textPrimary)
                                    if let email = user.email {
                                        Text(email)
                                            .font(.caption2)
                                            .foregroundColor(AppTheme.textSecondary)
                                    }
                                }
                                Spacer()
                                if selectedAssigneeIds.contains(user.id) {
                                    Image(systemName: "checkmark.circle.fill")
                                        .foregroundColor(AppTheme.primary)
                                }
                            }
                        }
                    }
                }

                if let err = errorMessage {
                    Section {
                        Text(err).font(.caption).foregroundColor(AppTheme.danger)
                    }
                }
            }
            .navigationTitle("Tạo công việc mới")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Hủy") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(isSubmitting ? "Đang lưu..." : "Tạo") {
                        Task { await submit() }
                    }
                    .disabled(isSubmitting || title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .task {
                selectedBoardId = defaultBoardId ?? ""
                await loadDirectory()
            }
        }
    }

    private func loadDirectory() async {
        guard let token = auth.token else { return }
        do {
            let dir: DirectoryResponse = try await APIClient.shared.request(
                "/api/directory",
                baseURL: auth.serverURL,
                token: token
            )
            members = dir.members
            orgs = dir.orgs
        } catch {
            // Optional directory list
        }
    }

    private func submit() async {
        guard let token = auth.token else { return }
        let cleanTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanTitle.isEmpty else { return }

        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }

        let cleanDesc = description.trimmingCharacters(in: .whitespacesAndNewlines)
        let serializedDesc = cleanDesc.isEmpty ? nil : MentionHelper.serializeToHTML(description, mentions: descMentions)

        let payload = CreateTaskRequest(
            title: cleanTitle,
            description: serializedDesc,
            status: "Pending",
            taskType: taskType,
            priority: priority,
            dueDate: hasDueDate ? DateFormatting.isoString(from: dueDate) : nil,
            estimatedHours: Double(estimatedHoursText.replacingOccurrences(of: ",", with: ".")),
            isPrivate: isPrivate,
            assigneeIds: Array(selectedAssigneeIds),
            assigneeGroupIds: selectedGroupIds.isEmpty ? nil : Array(selectedGroupIds),
            boardId: selectedBoardId.isEmpty ? nil : selectedBoardId
        )

        do {
            let _: TaskItem = try await APIClient.shared.request(
                "/api/tasks",
                method: "POST",
                body: payload,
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

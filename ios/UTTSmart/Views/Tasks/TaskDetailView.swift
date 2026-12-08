import SwiftUI
import UniformTypeIdentifiers

struct TaskDetailView: View {
    @EnvironmentObject var auth: AuthManager
    @Environment(\.dismiss) private var dismiss

    @State private var task: TaskItem
    let allTasks: [TaskItem]
    let boards: [BoardItem]
    var onUpdated: () -> Void

    init(task: TaskItem, allTasks: [TaskItem] = [], boards: [BoardItem] = [], onUpdated: @escaping () -> Void) {
        self._task = State(initialValue: task)
        self.allTasks = allTasks
        self.boards = boards
        self.onUpdated = onUpdated
    }

    @State private var subtasks: [SubtaskItem] = []
    @State private var comments: [TaskCommentItem] = []
    @State private var attachments: [TaskAttachmentItem] = []
    @State private var activities: [TaskActivityItem] = []

    @State private var newSubtaskTitle: String = ""
    @State private var newComment: String = ""
    @State private var isEditingTitle: Bool = false
    @State private var titleDraft: String = ""
    @State private var isEditingDesc: Bool = false
    @State private var descDraft: String = ""
    @State private var showFileImporter: Bool = false
    @State private var showExtensionPicker: Bool = false
    @State private var extensionDate: Date = Calendar.current.date(byAdding: .day, value: 2, to: Date()) ?? Date()
    @State private var selectedBlockerId: String = ""
    @State private var detailSection: Int = 0
    @State private var isBusy: Bool = false
    @State private var errorMessage: String?

    private let statuses = ["Pending", "In Progress", "Review", "External Review", "Done"]

    private var canApprove: Bool {
        auth.currentUser?.isAdmin == true || auth.currentUser?.id == task.creator?.id
    }

    var body: some View {
        ZStack {
            AppTheme.background.ignoresSafeArea()

            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    headerCard
                    if (task.status == "Review" || task.status == "External Review") && canApprove {
                        qaApprovalBanner
                    }
                    statusCard

                    Picker("Phân mục", selection: $detailSection) {
                        Text("Tổng quan").tag(0)
                        Text("Trao đổi (\(comments.count))").tag(1)
                        Text("Tệp (\(attachments.count))").tag(2)
                    }
                    .pickerStyle(.segmented)

                    if detailSection == 0 {
                        actionsControlCard
                        dependenciesAndBoardsCard
                        subtasksCard
                    } else if detailSection == 1 {
                        commentsCard
                    } else {
                        attachmentsCard
                        activityLogCard
                    }
                }
                .padding(16)
            }
        }
        .navigationTitle("Chi tiết Công việc")
        .navigationBarTitleDisplayMode(.inline)
        .fileImporter(
            isPresented: $showFileImporter,
            allowedContentTypes: [.item],
            allowsMultipleSelection: false
        ) { result in
            if case .success(let urls) = result, let url = urls.first {
                Task { await uploadAttachment(url: url) }
            }
        }
        .sheet(isPresented: $showExtensionPicker) {
            NavigationStack {
                Form {
                    DatePicker("Gia hạn mới", selection: $extensionDate, displayedComponents: [.date, .hourAndMinute])
                }
                .navigationTitle("Xin gia hạn")
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Hủy") { showExtensionPicker = false } }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Gửi") {
                            showExtensionPicker = false
                            Task { await requestExtension() }
                        }
                    }
                }
            }
        }
        .task {
            await loadAllDetails()
        }
    }

    private var headerCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                StatusPill(text: task.priority, color: AppTheme.warning)
                if let type = task.taskType, !type.isEmpty {
                    StatusPill(text: type, color: AppTheme.info)
                }
                if task.isPrivate == true {
                    StatusPill(text: "Riêng tư", color: AppTheme.textSecondary)
                }
                Spacer()
                Text(DateFormatting.formatDateTime(task.dueDate))
                    .font(.caption)
                    .foregroundColor(AppTheme.textSecondary)
            }

            if isEditingTitle {
                HStack {
                    TextField("Tiêu đề", text: $titleDraft)
                        .textFieldStyle(.roundedBorder)
                    Button("Lưu") { Task { await saveTitle() } }
                        .foregroundColor(AppTheme.success)
                    Button("Hủy") { isEditingTitle = false }
                        .foregroundColor(AppTheme.danger)
                }
            } else {
                HStack(alignment: .top) {
                    Text(task.title)
                        .font(.title3.bold())
                        .foregroundColor(AppTheme.textPrimary)
                    Spacer()
                    if canApprove {
                        Button {
                            titleDraft = task.title
                            isEditingTitle = true
                        } label: {
                            Image(systemName: "pencil").foregroundColor(AppTheme.primary)
                        }
                    }
                }
            }

            if isEditingDesc {
                TextEditor(text: $descDraft)
                    .frame(minHeight: 80)
                    .padding(6)
                    .background(AppTheme.surfaceElevated)
                    .cornerRadius(8)
                HStack {
                    Button("Lưu mô tả") { Task { await saveDescription() } }
                        .buttonStyle(.borderedProminent)
                    Button("Hủy") { isEditingDesc = false }
                        .buttonStyle(.bordered)
                }
            } else {
                VStack(alignment: .leading, spacing: 4) {
                    let desc = task.description?.strippingHTML ?? ""
                    Text(desc.isEmpty ? "Chưa có mô tả." : desc)
                        .font(.subheadline)
                        .foregroundColor(AppTheme.textSecondary)
                    Button("Sửa mô tả") {
                        descDraft = desc
                        isEditingDesc = true
                    }
                    .font(.caption.weight(.semibold))
                    .foregroundColor(AppTheme.info)
                }
            }

            if let pendingDue = task.pendingDueDate {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Đề xuất gia hạn tới: \(DateFormatting.formatDateTime(pendingDue))")
                        .font(.caption.weight(.bold))
                        .foregroundColor(AppTheme.warning)
                    if canApprove {
                        HStack {
                            Button("Duyệt gia hạn") { Task { await decideExtension(approve: true) } }
                                .buttonStyle(.borderedProminent)
                                .tint(AppTheme.success)
                            Button("Từ chối", role: .destructive) { Task { await decideExtension(approve: false) } }
                                .buttonStyle(.bordered)
                        }
                    }
                }
                .padding(10)
                .background(AppTheme.warning.opacity(0.12))
                .cornerRadius(10)
            }

            if let creator = task.creator {
                Text("Người giao: \(creator.name ?? creator.email ?? "Hệ thống")")
                    .font(.caption)
                    .foregroundColor(AppTheme.textSecondary)
            }
            if let assignees = task.assignees, !assignees.isEmpty {
                Text("Thực hiện: \(assignees.compactMap { $0.name ?? $0.email }.joined(separator: ", "))")
                    .font(.caption)
                    .foregroundColor(AppTheme.info)
            }

            if let err = errorMessage {
                Text(err).font(.caption).foregroundColor(AppTheme.danger)
            }
        }
        .padding(16)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
    }

    private var qaApprovalBanner: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Yêu cầu Phê duyệt Nghiệm thu (QA)")
                .font(.headline)
                .foregroundColor(AppTheme.warning)
            HStack(spacing: 10) {
                Button {
                    Task { await updateStatus("Done") }
                } label: {
                    Label("Duyệt & Hoàn thành", systemImage: "checkmark.seal.fill")
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(AppTheme.success)
                        .foregroundColor(.white)
                        .cornerRadius(10)
                }
                Button {
                    Task { await updateStatus("In Progress") }
                } label: {
                    Label("Trả về làm lại", systemImage: "arrow.uturn.backward")
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(AppTheme.danger)
                        .foregroundColor(.white)
                        .cornerRadius(10)
                }
            }
        }
        .padding(14)
        .background(AppTheme.warning.opacity(0.12))
        .cornerRadius(14)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.warning.opacity(0.45), lineWidth: 1))
    }

    private var actionsControlCard: some View {
        VStack(spacing: 10) {
            HStack(spacing: 10) {
                Button {
                    Task { await toggleTimer() }
                } label: {
                    Label(
                        task.isTimerRunning == true ? "Tạm dừng Timer" : "Bắt đầu làm (Timer)",
                        systemImage: task.isTimerRunning == true ? "pause.circle.fill" : "play.circle.fill"
                    )
                    .font(.caption.weight(.bold))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
                    .background((task.isTimerRunning == true ? AppTheme.danger : AppTheme.primary).opacity(0.18))
                    .foregroundColor(task.isTimerRunning == true ? AppTheme.danger : AppTheme.primary)
                    .cornerRadius(10)
                }

                Button {
                    Task { await toggleBlocker() }
                } label: {
                    Label(
                        task.isBlocked == true ? "Đang Blocker" : "Báo Tắc nghẽn",
                        systemImage: "exclamationmark.octagon.fill"
                    )
                    .font(.caption.weight(.bold))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
                    .background((task.isBlocked == true ? AppTheme.danger : Color.gray).opacity(0.22))
                    .foregroundColor(task.isBlocked == true ? .white : AppTheme.textSecondary)
                    .cornerRadius(10)
                }
            }

            HStack(spacing: 10) {
                Button {
                    showExtensionPicker = true
                } label: {
                    Label("Xin gia hạn", systemImage: "calendar.badge.plus")
                        .font(.caption.weight(.bold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 9)
                        .background(AppTheme.surfaceElevated)
                        .foregroundColor(AppTheme.info)
                        .cornerRadius(10)
                }

                if task.status == "Done" || task.isArchived == true {
                    Button {
                        Task { await toggleArchive() }
                    } label: {
                        Label(task.isArchived == true ? "Khôi phục" : "Lưu trữ", systemImage: "archivebox")
                            .font(.caption.weight(.bold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 9)
                            .background(AppTheme.warning.opacity(0.18))
                            .foregroundColor(AppTheme.warning)
                            .cornerRadius(10)
                    }
                }

                Button(role: .destructive) {
                    Task { await deleteToTrash() }
                } label: {
                    Label("Xóa", systemImage: "trash")
                        .font(.caption.weight(.bold))
                        .padding(.horizontal, 14)
                        .padding(.vertical, 9)
                        .background(AppTheme.danger.opacity(0.18))
                        .foregroundColor(AppTheme.danger)
                        .cornerRadius(10)
                }
            }

            if let logged = task.loggedHours {
                Text(String(format: "Thời gian đã ghi nhận: %.2f giờ", logged))
                    .font(.caption2)
                    .foregroundColor(AppTheme.textSecondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .padding(14)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
    }

    private var statusCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Giai đoạn Kanban")
                .font(.headline)
                .foregroundColor(AppTheme.textPrimary)

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(statuses, id: \.self) { s in
                        let isDone = (s == "Done")
                        Button {
                            Task { await updateStatus(s) }
                        } label: {
                            Text(statusDisplay(s))
                                .font(.caption.weight(.bold))
                                .padding(.horizontal, 14)
                                .padding(.vertical, 9)
                                .background(task.status == s ? AppTheme.primary : AppTheme.surfaceElevated)
                                .foregroundColor(task.status == s ? .white : AppTheme.textSecondary)
                                .cornerRadius(10)
                        }
                        .disabled(isBusy || (isDone && !canApprove))
                    }
                }
            }
        }
        .padding(16)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
    }

    private var dependenciesAndBoardsCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            if !boards.isEmpty {
                Text("Gắn vào Bảng dự án")
                    .font(.subheadline.weight(.bold))
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(boards) { b in
                            let assigned = (task.boards ?? []).contains { $0.id == b.id }
                            Button {
                                Task { await toggleBoard(b.id, assigned: assigned) }
                            } label: {
                                Text("📁 \(b.name)")
                                    .font(.caption.weight(.semibold))
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 6)
                                    .background(assigned ? AppTheme.primary.opacity(0.22) : AppTheme.surfaceElevated)
                                    .foregroundColor(assigned ? AppTheme.primary : AppTheme.textSecondary)
                                    .cornerRadius(12)
                            }
                        }
                    }
                }
            }

            Divider()

            Text("Công việc phụ thuộc (Blocked By)")
                .font(.subheadline.weight(.bold))
            if let blockers = task.blockedBy, !blockers.isEmpty {
                ForEach(blockers) { b in
                    HStack {
                        Text("🔒 \(b.title) (\(b.status))")
                            .font(.caption)
                            .foregroundColor(AppTheme.danger)
                        Spacer()
                        Button {
                            Task { await patchTask(PatchTaskRequest(removeBlockerId: b.id)) }
                        } label: {
                            Image(systemName: "xmark.circle.fill").foregroundColor(AppTheme.textSecondary)
                        }
                    }
                }
            } else {
                Text("Không có công việc chặn trước.")
                    .font(.caption)
                    .foregroundColor(AppTheme.textSecondary)
            }

            let candidates = allTasks.filter { candidate in
                candidate.id != task.id && !(task.blockedBy ?? []).contains { $0.id == candidate.id }
            }
            if !candidates.isEmpty {
                HStack {
                    Picker("Thêm công việc chặn", selection: $selectedBlockerId) {
                        Text("Chọn công việc chặn...").tag("")
                        ForEach(candidates) { c in
                            Text(c.title).tag(c.id)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    Button("Gắn") {
                        let id = selectedBlockerId
                        selectedBlockerId = ""
                        Task { await patchTask(PatchTaskRequest(addBlockerId: id)) }
                    }
                    .disabled(selectedBlockerId.isEmpty)
                }
            }
        }
        .padding(16)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
    }

    private var subtasksCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Checklist công việc (\(subtasks.filter { $0.isCompleted }.count)/\(subtasks.count))")
                .font(.headline)
                .foregroundColor(AppTheme.textPrimary)

            if subtasks.isEmpty {
                Text("Chưa có mục checklist nào.")
                    .font(.caption)
                    .foregroundColor(AppTheme.textSecondary)
            } else {
                ForEach(subtasks) { sub in
                    HStack(spacing: 10) {
                        Button {
                            Task { await toggleSubtask(sub) }
                        } label: {
                            Image(systemName: sub.isCompleted ? "checkmark.circle.fill" : "circle")
                                .font(.title3)
                                .foregroundColor(sub.isCompleted ? AppTheme.success : AppTheme.textSecondary)
                        }
                        Text(sub.title.strippingHTML)
                            .font(.subheadline)
                            .strikethrough(sub.isCompleted)
                            .foregroundColor(sub.isCompleted ? AppTheme.textSecondary : AppTheme.textPrimary)
                        Spacer()
                        Button {
                            Task { await deleteSubtask(sub.id) }
                        } label: {
                            Image(systemName: "trash").font(.caption).foregroundColor(AppTheme.danger.opacity(0.8))
                        }
                    }
                    .padding(10)
                    .background(AppTheme.surfaceElevated)
                    .cornerRadius(10)
                }
            }

            HStack(spacing: 8) {
                TextField("Thêm việc con...", text: $newSubtaskTitle)
                    .padding(10)
                    .background(AppTheme.surfaceElevated)
                    .cornerRadius(10)
                Button {
                    Task { await addSubtask() }
                } label: {
                    Image(systemName: "plus.circle.fill")
                        .font(.title2)
                        .foregroundColor(AppTheme.primary)
                }
                .disabled(newSubtaskTitle.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        }
        .padding(16)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
    }

    private var attachmentsCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Tệp đính kèm (\(attachments.count))")
                    .font(.headline)
                Spacer()
                Button {
                    showFileImporter = true
                } label: {
                    Label("Tải lên", systemImage: "paperclip")
                        .font(.caption.weight(.bold))
                        .foregroundColor(AppTheme.primary)
                }
            }

            if attachments.isEmpty {
                Text("Chưa có tệp đính kèm.")
                    .font(.caption)
                    .foregroundColor(AppTheme.textSecondary)
            } else {
                ForEach(attachments) { file in
                    HStack {
                        if let openUrl = URL(string: file.fileUrl.hasPrefix("http") ? file.fileUrl : "\(auth.serverURL)\(file.fileUrl)") {
                            Link(destination: openUrl) {
                                Label(file.fileName, systemImage: "doc.fill")
                                    .font(.caption.weight(.semibold))
                                    .foregroundColor(AppTheme.info)
                                    .lineLimit(1)
                            }
                        } else {
                            Text(file.fileName).font(.caption)
                        }
                        Spacer()
                        if file.canDelete == true {
                            Button {
                                Task { await deleteAttachment(file.id) }
                            } label: {
                                Image(systemName: "trash").font(.caption).foregroundColor(AppTheme.danger)
                            }
                        }
                    }
                    .padding(9)
                    .background(AppTheme.surfaceElevated)
                    .cornerRadius(9)
                }
            }
        }
        .padding(16)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
    }

    private var commentsCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Thảo luận (\(comments.count))")
                .font(.headline)

            ForEach(comments) { c in
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text(c.user?.name ?? "Thành viên")
                            .font(.caption.weight(.bold))
                            .foregroundColor(AppTheme.primary)
                        Spacer()
                        Text(DateFormatting.formatDateTime(c.createdAt))
                            .font(.caption2)
                            .foregroundColor(AppTheme.textSecondary)
                    }
                    Text(c.content.strippingHTML)
                        .font(.subheadline)
                        .foregroundColor(AppTheme.textPrimary)
                }
                .padding(10)
                .background(AppTheme.surfaceElevated)
                .cornerRadius(10)
            }

            HStack(spacing: 8) {
                TextField("Viết bình luận...", text: $newComment)
                    .padding(10)
                    .background(AppTheme.surfaceElevated)
                    .cornerRadius(10)
                Button {
                    Task { await addComment() }
                } label: {
                    Image(systemName: "paperplane.fill")
                        .font(.headline)
                        .padding(10)
                        .background(AppTheme.primary)
                        .foregroundColor(.white)
                        .cornerRadius(10)
                }
                .disabled(newComment.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        }
        .padding(16)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
    }

    private var activityLogCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Nhật ký hoạt động (\(activities.count))")
                .font(.headline)
            ForEach(activities.prefix(12)) { act in
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(act.user?.name ?? "Hệ thống"): \(act.actionText)")
                        .font(.caption)
                        .foregroundColor(AppTheme.textPrimary)
                    Text(DateFormatting.formatDateTime(act.createdAt))
                        .font(.caption2)
                        .foregroundColor(AppTheme.textSecondary)
                }
                .padding(.vertical, 3)
            }
        }
        .padding(16)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
    }

    private func loadAllDetails() async {
        guard let token = auth.token else { return }
        do {
            async let detailReq: TaskItem = APIClient.shared.request("/api/tasks/\(task.id)?context=board", baseURL: auth.serverURL, token: token)
            async let subReq: [SubtaskItem] = APIClient.shared.request("/api/tasks/\(task.id)/subtasks?context=board", baseURL: auth.serverURL, token: token)
            async let commReq: [TaskCommentItem] = APIClient.shared.request("/api/tasks/\(task.id)/comments?context=board", baseURL: auth.serverURL, token: token)
            async let attReq: [TaskAttachmentItem] = APIClient.shared.request("/api/tasks/\(task.id)/attachments?context=board", baseURL: auth.serverURL, token: token)
            async let actReq: [TaskActivityItem] = APIClient.shared.request("/api/tasks/\(task.id)/activities?context=board", baseURL: auth.serverURL, token: token)
            let (d, s, c, a, l) = try await (detailReq, subReq, commReq, attReq, actReq)
            task = d
            subtasks = s
            comments = c
            attachments = a
            activities = l
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func patchTask(_ body: PatchTaskRequest) async {
        guard let token = auth.token else { return }
        isBusy = true
        defer { isBusy = false }
        do {
            let updated: TaskItem = try await APIClient.shared.request(
                "/api/tasks/\(task.id)?context=board",
                method: "PATCH",
                body: body,
                baseURL: auth.serverURL,
                token: token
            )
            task = updated
            onUpdated()
            await loadAllDetails()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func saveTitle() async {
        let clean = titleDraft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return }
        isEditingTitle = false
        await patchTask(PatchTaskRequest(title: clean))
    }

    private func saveDescription() async {
        isEditingDesc = false
        await patchTask(PatchTaskRequest(description: descDraft))
    }

    private func updateStatus(_ nextStatus: String) async {
        await patchTask(PatchTaskRequest(status: nextStatus))
    }

    private func toggleBoard(_ boardId: String, assigned: Bool) async {
        if assigned {
            await patchTask(PatchTaskRequest(removeBoardId: boardId))
        } else {
            await patchTask(PatchTaskRequest(addBoardId: boardId))
        }
    }

    private func requestExtension() async {
        await patchTask(PatchTaskRequest(pendingDueDate: DateFormatting.isoString(from: extensionDate)))
    }

    private func decideExtension(approve: Bool) async {
        await patchTask(PatchTaskRequest(approveExtension: approve ? true : nil, rejectExtension: approve ? nil : true))
    }

    private func toggleArchive() async {
        await patchTask(PatchTaskRequest(isArchived: !(task.isArchived ?? false)))
    }

    private func toggleTimer() async {
        guard let token = auth.token else { return }
        do {
            let updated: TaskItem = try await APIClient.shared.request(
                "/api/tasks/\(task.id)/timer?context=board",
                method: "POST",
                baseURL: auth.serverURL,
                token: token
            )
            task = updated
            onUpdated()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func toggleBlocker() async {
        guard let token = auth.token else { return }
        do {
            let updated: TaskItem = try await APIClient.shared.request(
                "/api/tasks/\(task.id)/blocker?context=board",
                method: "POST",
                baseURL: auth.serverURL,
                token: token
            )
            task = updated
            onUpdated()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteToTrash() async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send("/api/tasks/\(task.id)", method: "DELETE", baseURL: auth.serverURL, token: token)
            onUpdated()
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func addSubtask() async {
        guard let token = auth.token else { return }
        let title = newSubtaskTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !title.isEmpty else { return }
        do {
            let item: SubtaskItem = try await APIClient.shared.request(
                "/api/tasks/\(task.id)/subtasks?context=board",
                method: "POST",
                body: CreateSubtaskRequest(title: title),
                baseURL: auth.serverURL,
                token: token
            )
            subtasks.append(item)
            newSubtaskTitle = ""
            onUpdated()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func toggleSubtask(_ sub: SubtaskItem) async {
        guard let token = auth.token else { return }
        do {
            let updated: SubtaskItem = try await APIClient.shared.request(
                "/api/tasks/subtasks/\(sub.id)?context=board",
                method: "PATCH",
                body: ToggleSubtaskRequest(isCompleted: !sub.isCompleted),
                baseURL: auth.serverURL,
                token: token
            )
            if let idx = subtasks.firstIndex(where: { $0.id == sub.id }) {
                subtasks[idx] = updated
            }
            onUpdated()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteSubtask(_ subId: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send("/api/tasks/subtasks/\(subId)?context=board", method: "DELETE", baseURL: auth.serverURL, token: token)
            subtasks.removeAll { $0.id == subId }
            onUpdated()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func uploadAttachment(url: URL) async {
        guard let token = auth.token else { return }
        let secured = url.startAccessingSecurityScopedResource()
        defer { if secured { url.stopAccessingSecurityScopedResource() } }
        guard let fileData = try? Data(contentsOf: url) else {
            errorMessage = "Không thể đọc tệp vừa chọn."
            return
        }
        let mime = UTType(filenameExtension: url.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        do {
            let uploaded: TaskAttachmentItem = try await APIClient.shared.uploadMultipart(
                "/api/tasks/\(task.id)/attachments?context=board",
                fields: [:],
                files: [("file", url.lastPathComponent, mime, fileData)],
                baseURL: auth.serverURL,
                token: token
            )
            attachments.insert(uploaded, at: 0)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteAttachment(_ attachmentId: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/tasks/\(task.id)/attachments?context=board&attachmentId=\(attachmentId)",
                method: "DELETE",
                baseURL: auth.serverURL,
                token: token
            )
            attachments.removeAll { $0.id == attachmentId }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func addComment() async {
        guard let token = auth.token else { return }
        let clean = newComment.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return }
        do {
            let created: TaskCommentItem = try await APIClient.shared.request(
                "/api/tasks/\(task.id)/comments?context=board",
                method: "POST",
                body: CreateCommentRequest(content: clean),
                baseURL: auth.serverURL,
                token: token
            )
            comments.append(created)
            newComment = ""
            onUpdated()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func statusDisplay(_ raw: String) -> String {
        switch raw {
        case "Pending", "Todo": return "Cần làm"
        case "In Progress": return "Đang làm"
        case "Review": return "Chờ duyệt"
        case "External Review": return "Đối tác"
        case "Done": return "Hoàn thành"
        default: return raw
        }
    }
}

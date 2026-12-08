import SwiftUI

struct WikiNativeView: View {
    @EnvironmentObject var auth: AuthManager

    @State private var docs: [WikiDocItem] = []
    @State private var orgs: [SimpleOrgUnit] = []
    @State private var selectedOrgId: String = "ALL"
    @State private var searchText: String = ""
    @State private var isLoading: Bool = false
    @State private var errorMessage: String?

    @State private var showCreateSheet: Bool = false
    @State private var newTitle: String = ""
    @State private var newContent: String = ""
    @State private var newOrgId: String = ""
    @State private var isSubmitting: Bool = false

    private var filteredDocs: [WikiDocItem] {
        let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return docs.filter { doc in
            if selectedOrgId != "ALL" && doc.orgUnitId != selectedOrgId {
                return false
            }
            if q.isEmpty { return true }
            return doc.title.lowercased().contains(q)
                || doc.content.strippingHTML.lowercased().contains(q)
                || (doc.creator.name ?? "").lowercased().contains(q)
        }
    }

    var body: some View {
        ZStack {
            AppTheme.background.ignoresSafeArea()

            VStack(spacing: 0) {
                VStack(spacing: 8) {
                    HStack(spacing: 8) {
                        Image(systemName: "magnifyingglass")
                            .foregroundColor(AppTheme.textSecondary)
                        TextField("Tìm tài liệu, quy trình, hướng dẫn...", text: $searchText)
                            .foregroundColor(AppTheme.textPrimary)
                        if !searchText.isEmpty {
                            Button { searchText = "" } label: {
                                Image(systemName: "xmark.circle.fill")
                                    .foregroundColor(AppTheme.textSecondary)
                            }
                        }
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 9)
                    .background(AppTheme.surface)
                    .cornerRadius(10)

                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            orgChip(id: "ALL", name: "Tất cả (\(docs.count))")
                            ForEach(orgs) { org in
                                orgChip(id: org.id, name: org.name)
                            }
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 10)

                if let err = errorMessage {
                    Text(err)
                        .font(.caption)
                        .foregroundColor(AppTheme.danger)
                        .padding(.horizontal, 16)
                }

                if isLoading && docs.isEmpty {
                    Spacer()
                    ProgressView("Đang tải kho tài liệu Wiki...")
                        .tint(AppTheme.primary)
                    Spacer()
                } else if filteredDocs.isEmpty {
                    ScrollView {
                        EmptyStateView(
                            systemImage: "book.closed.fill",
                            title: "Chưa có tài liệu Wiki",
                            subtitle: "Bấm + để tạo hướng dẫn kỹ thuật hoặc quy trình vận hành mới."
                        )
                    }
                    .refreshable { await loadWiki() }
                } else {
                    List {
                        ForEach(filteredDocs) { doc in
                            NavigationLink {
                                wikiReaderView(doc)
                            } label: {
                                VStack(alignment: .leading, spacing: 6) {
                                    Text(doc.title)
                                        .font(.subheadline.weight(.bold))
                                        .foregroundColor(AppTheme.textPrimary)
                                    Text(doc.content.strippingHTML)
                                        .font(.caption)
                                        .foregroundColor(AppTheme.textSecondary)
                                        .lineLimit(2)
                                    HStack {
                                        StatusPill(text: doc.orgUnit.name, color: AppTheme.info)
                                        Spacer()
                                        Text("\(doc.creator.name ?? "Thành viên") • \(DateFormatting.formatDate(doc.updatedAt))")
                                            .font(.caption2)
                                            .foregroundColor(AppTheme.textSecondary)
                                    }
                                }
                                .padding(12)
                                .background(AppTheme.surface)
                                .cornerRadius(12)
                                .overlay(
                                    RoundedRectangle(cornerRadius: 12)
                                        .stroke(AppTheme.border, lineWidth: 1)
                                )
                            }
                            .listRowBackground(AppTheme.background)
                            .listRowSeparator(.hidden)
                            .listRowInsets(EdgeInsets(top: 5, leading: 16, bottom: 5, trailing: 16))
                        }
                    }
                    .listStyle(.plain)
                    .scrollContentBackground(.hidden)
                    .refreshable { await loadWiki() }
                }
            }
        }
        .navigationTitle("Kho Tài liệu Wiki")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    if newOrgId.isEmpty {
                        newOrgId = orgs.first?.id ?? auth.currentUser?.orgUnitId ?? ""
                    }
                    showCreateSheet = true
                } label: {
                    Image(systemName: "plus.circle.fill")
                        .foregroundColor(AppTheme.primary)
                }
            }
        }
        .sheet(isPresented: $showCreateSheet) {
            createWikiSheet
        }
        .task { await loadWiki() }
    }

    private func orgChip(id: String, name: String) -> some View {
        let active = selectedOrgId == id
        return Button {
            selectedOrgId = id
        } label: {
            Text(name)
                .font(.caption.weight(.semibold))
                .foregroundColor(active ? .white : AppTheme.textSecondary)
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(active ? AppTheme.primary : AppTheme.surface)
                .cornerRadius(16)
        }
    }

    private func wikiReaderView(_ doc: WikiDocItem) -> some View {
        ZStack {
            AppTheme.background.ignoresSafeArea()
            GeometryReader { geo in
                ScrollView(.vertical, showsIndicators: true) {
                    VStack(alignment: .leading, spacing: 14) {
                        Text(doc.title)
                            .font(.title3.bold())
                            .foregroundColor(AppTheme.textPrimary)

                        HStack {
                            StatusPill(text: doc.orgUnit.name, color: AppTheme.info)
                            Spacer()
                            Text("Cập nhật: \(DateFormatting.formatDateTime(doc.updatedAt))")
                                .font(.caption2)
                                .foregroundColor(AppTheme.textSecondary)
                        }

                        Text("Tác giả: \(doc.creator.name ?? "Thành viên")")
                            .font(.caption)
                            .foregroundColor(AppTheme.textSecondary)

                        Divider().background(AppTheme.border)

                        Text(doc.content.strippingHTML)
                            .font(.body)
                            .foregroundColor(AppTheme.textPrimary)
                            .textSelection(.enabled)
                            .lineSpacing(5)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(16)
                    .background(AppTheme.surface)
                    .cornerRadius(14)
                    .padding(16)
                    .frame(width: geo.size.width, alignment: .topLeading)
                    .clipped()
                }
                .frame(width: geo.size.width, height: geo.size.height)
            }
        }
        .navigationTitle("Chi tiết Wiki")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if doc.creatorId == auth.currentUser?.id || (auth.currentUser?.isAdmin ?? false) {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(role: .destructive) {
                        Task { await deleteDoc(doc.id) }
                    } label: {
                        Image(systemName: "trash")
                            .foregroundColor(AppTheme.danger)
                    }
                }
            }
        }
    }

    private var createWikiSheet: some View {
        NavigationStack {
            Form {
                Section("Thông tin tài liệu") {
                    TextField("Tiêu đề tài liệu *", text: $newTitle)
                    if !orgs.isEmpty {
                        Picker("Đơn vị trực thuộc", selection: $newOrgId) {
                            ForEach(orgs) { org in
                                Text(org.name).tag(org.id)
                            }
                        }
                    }
                }

                Section("Nội dung") {
                    TextField("Nhập nội dung hướng dẫn / quy trình...", text: $newContent, axis: .vertical)
                        .lineLimit(6...14)
                }
            }
            .navigationTitle("Tạo Wiki mới")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Hủy") { showCreateSheet = false }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Lưu") {
                        Task { await createDoc() }
                    }
                    .disabled(
                        isSubmitting
                        || newTitle.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                        || newContent.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                        || newOrgId.isEmpty
                    )
                }
            }
        }
    }

    private func loadWiki() async {
        guard let token = auth.token else { return }
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            let res: WikiListResponse = try await APIClient.shared.request(
                "/api/wiki",
                baseURL: auth.serverURL,
                token: token
            )
            docs = res.documents
            orgs = res.orgs
            if newOrgId.isEmpty {
                newOrgId = orgs.first?.id ?? ""
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func createDoc() async {
        guard let token = auth.token else { return }
        isSubmitting = true
        defer { isSubmitting = false }
        do {
            try await APIClient.shared.send(
                "/api/wiki",
                method: "POST",
                body: CreateWikiRequest(
                    title: newTitle.trimmingCharacters(in: .whitespacesAndNewlines),
                    content: newContent.trimmingCharacters(in: .whitespacesAndNewlines),
                    orgUnitId: newOrgId
                ),
                baseURL: auth.serverURL,
                token: token
            )
            newTitle = ""
            newContent = ""
            showCreateSheet = false
            await loadWiki()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteDoc(_ id: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send(
                "/api/wiki?id=\(id)",
                method: "DELETE",
                baseURL: auth.serverURL,
                token: token
            )
            await loadWiki()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

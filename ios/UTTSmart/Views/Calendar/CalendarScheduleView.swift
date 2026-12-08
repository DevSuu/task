import SwiftUI

private struct EventDaySection: Identifiable {
    var id: String { day }
    let day: String
    var items: [CalendarEventItem]
}

struct CalendarScheduleView: View {
    @EnvironmentObject var auth: AuthManager

    @State private var mode: Int = 0 // 0 = Lịch biểu, 1 = Phòng họp
    @State private var rangeDays: Int = 7 // 1 = Ngày, 7 = Tuần, 30 = Tháng
    @State private var events: [CalendarEventItem] = []
    @State private var rooms: [RoomItem] = []
    @State private var integrations: CalendarIntegrationsResponse?
    @State private var isLoading: Bool = false
    @State private var errorMessage: String?

    @State private var showCreateEvent: Bool = false
    @State private var preselectedRoomId: String? = nil
    @State private var showSyncSheet: Bool = false
    @State private var showRoomUpsertSheet: Bool = false
    @State private var editingRoom: RoomItem?

    private let eventsCacheKey = "calendar_events_cache_v2"
    private let roomsCacheKey = "calendar_rooms_cache_v2"

    private var groupedEvents: [EventDaySection] {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "vi_VN")
        formatter.dateFormat = "EEEE, dd/MM/yyyy"

        let sorted = events.sorted {
            (DateFormatting.parse($0.startTime) ?? .distantFuture) <
            (DateFormatting.parse($1.startTime) ?? .distantFuture)
        }

        var buckets: [EventDaySection] = []
        for event in sorted {
            let label = DateFormatting.parse(event.startTime).map { formatter.string(from: $0).capitalized } ?? "Không rõ ngày"
            if let lastIdx = buckets.indices.last, buckets[lastIdx].day == label {
                buckets[lastIdx].items.append(event)
            } else {
                buckets.append(EventDaySection(day: label, items: [event]))
            }
        }
        return buckets
    }

    var body: some View {
        NavigationStack {
            ZStack(alignment: .bottomTrailing) {
                AppTheme.background.ignoresSafeArea()

                VStack(spacing: 0) {
                    Picker("Chế độ xem", selection: $mode) {
                        Text("Lịch biểu").tag(0)
                        Text("Phòng họp (\(rooms.count))").tag(1)
                    }
                    .pickerStyle(.segmented)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 8)

                    if mode == 0 {
                        HStack(spacing: 8) {
                            ForEach([1, 7, 30], id: \.self) { days in
                                Button {
                                    rangeDays = days
                                    Task { await loadAll() }
                                } label: {
                                    Text(days == 1 ? "Hôm nay" : "\(days) ngày")
                                        .font(.caption.weight(.semibold))
                                        .padding(.horizontal, 12)
                                        .padding(.vertical, 7)
                                        .background(rangeDays == days ? AppTheme.primary : AppTheme.surface)
                                        .foregroundColor(rangeDays == days ? .white : AppTheme.textSecondary)
                                        .cornerRadius(16)
                                }
                            }
                            Spacer()
                            Button {
                                showSyncSheet = true
                            } label: {
                                Label("ICS", systemImage: "arrow.triangle.2.circlepath")
                                    .font(.caption.weight(.semibold))
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 7)
                                    .background(AppTheme.success.opacity(0.18))
                                    .foregroundColor(AppTheme.success)
                                    .cornerRadius(16)
                            }
                        }
                        .padding(.horizontal, 16)
                        .padding(.bottom, 6)
                    }

                    if let err = errorMessage {
                        Text(err)
                            .font(.caption)
                            .foregroundColor(AppTheme.danger)
                            .padding(.horizontal, 16)
                            .padding(.bottom, 6)
                    }

                    if isLoading && events.isEmpty && rooms.isEmpty {
                        Spacer()
                        ProgressView("Đang tải lịch & phòng họp...")
                            .tint(AppTheme.primary)
                        Spacer()
                    } else if mode == 0 {
                        scheduleListView
                    } else {
                        roomsListView
                    }
                }

                // Thumb-Zone Floating Action Button
                Button {
                    if mode == 1 && auth.currentUser?.isAdmin == true {
                        editingRoom = nil
                        showRoomUpsertSheet = true
                    } else {
                        preselectedRoomId = nil
                        showCreateEvent = true
                    }
                } label: {
                    Label(mode == 1 && auth.currentUser?.isAdmin == true ? "Thêm phòng" : "Đặt lịch", systemImage: "plus")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)
                        .padding(.horizontal, 18)
                        .padding(.vertical, 13)
                        .background(AppTheme.primary)
                        .clipShape(Capsule())
                        .shadow(color: AppTheme.primary.opacity(0.45), radius: 10, x: 0, y: 5)
                }
                .padding(.trailing, 18)
                .padding(.bottom, 16)
            }
            .navigationTitle("Lịch & Phòng họp")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button {
                        preselectedRoomId = nil
                        showCreateEvent = true
                    } label: {
                        Image(systemName: "calendar.badge.plus")
                            .foregroundColor(AppTheme.primary)
                    }
                }
            }
            .sheet(isPresented: $showCreateEvent) {
                CreateEventSheet(rooms: rooms, preselectedRoomId: preselectedRoomId) {
                    Task { await loadAll() }
                }
                .environmentObject(auth)
            }
            .sheet(isPresented: $showSyncSheet) {
                syncSheetView
            }
            .sheet(isPresented: $showRoomUpsertSheet) {
                RoomUpsertSheet(room: editingRoom) {
                    Task { await loadAll() }
                }
                .environmentObject(auth)
            }
            .task {
                if events.isEmpty, let cached = DiskCache.load([CalendarEventItem].self, key: eventsCacheKey) {
                    events = cached
                }
                if rooms.isEmpty, let cachedRooms = DiskCache.load([RoomItem].self, key: roomsCacheKey) {
                    rooms = cachedRooms
                }
                await loadAll()
            }
        }
    }

    @ViewBuilder
    private var scheduleListView: some View {
        if groupedEvents.isEmpty {
            ScrollView {
                EmptyStateView(
                    systemImage: "calendar.badge.clock",
                    title: "Không có lịch họp trong giai đoạn này",
                    subtitle: "Nhấn dấu + ở góc trên phải để đặt phòng họp hoặc tạo lịch mới."
                )
            }
            .refreshable { await loadAll() }
        } else {
            List {
                ForEach(groupedEvents) { section in
                    Section {
                        ForEach(section.items) { event in
                            NavigationLink {
                                EventDetailView(event: event) {
                                    Task { await loadAll() }
                                }
                            } label: {
                                eventCard(event)
                            }
                            .listRowBackground(AppTheme.background)
                            .listRowSeparator(.hidden)
                            .listRowInsets(EdgeInsets(top: 5, leading: 16, bottom: 5, trailing: 16))
                        }
                    } header: {
                        Text(section.day)
                            .font(.subheadline.weight(.bold))
                            .foregroundColor(AppTheme.primary)
                            .padding(.top, 6)
                    }
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .refreshable { await loadAll() }
        }
    }

    private func eventCard(_ event: CalendarEventItem) -> some View {
        let isEquip = event.isMachineBooking == true
        let accent = isEquip ? AppTheme.warning : AppTheme.info

        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top) {
                Text(event.title)
                    .font(.headline)
                    .foregroundColor(AppTheme.textPrimary)
                Spacer()
                StatusPill(text: isEquip ? "Thiết bị" : "Lịch họp", color: accent)
            }

            HStack(spacing: 12) {
                Label(DateFormatting.formatTimeRange(start: event.startTime, end: event.endTime), systemImage: "clock")
                    .font(.caption.weight(.semibold))
                    .foregroundColor(accent)

                if let roomName = event.room?.name, !roomName.isEmpty {
                    Label(roomName, systemImage: "mappin.and.ellipse")
                        .font(.caption)
                        .foregroundColor(AppTheme.success)
                } else if let link = event.meetingLink, !link.isEmpty {
                    Label("Online", systemImage: "video.fill")
                        .font(.caption)
                        .foregroundColor(AppTheme.info)
                }
            }
        }
        .padding(14)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
    }

    private var roomsListView: some View {
        ScrollView {
            LazyVStack(spacing: 12) {
                ForEach(rooms) { room in
                    let activeNow = events.first { ev in
                        guard ev.room?.id == room.id, ev.approvalStatus != "CANCELLED",
                              let s = DateFormatting.parse(ev.startTime),
                              let e = DateFormatting.parse(ev.endTime) else { return false }
                        let now = Date()
                        return now >= s && now <= e
                    }

                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text(room.name)
                                .font(.headline)
                                .foregroundColor(AppTheme.textPrimary)
                            Spacer()
                            StatusPill(
                                text: activeNow != nil ? "Đang họp" : "Trống",
                                color: activeNow != nil ? AppTheme.warning : AppTheme.success
                            )
                            StatusPill(text: "\(room.capacity) chỗ", color: AppTheme.info)
                        }

                        if let current = activeNow {
                            Text("Hiện tại: \(current.title)")
                                .font(.caption.weight(.semibold))
                                .foregroundColor(AppTheme.warning)
                        }

                        if let approver = room.approver?.name {
                            Label("Duyệt phòng: \(approver)", systemImage: "checkmark.seal.fill")
                                .font(.caption)
                                .foregroundColor(AppTheme.textSecondary)
                        }
                        if let keeper = room.keyPerson?.name {
                            Label("Giữ chìa khóa: \(keeper)", systemImage: "key.fill")
                                .font(.caption)
                                .foregroundColor(AppTheme.textSecondary)
                        }

                        HStack(spacing: 12) {
                            Button {
                                preselectedRoomId = room.id
                                showCreateEvent = true
                            } label: {
                                Label("Đặt phòng này", systemImage: "calendar.badge.plus")
                                    .font(.caption.weight(.bold))
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 7)
                                    .background(AppTheme.primary)
                                    .foregroundColor(.white)
                                    .cornerRadius(10)
                            }

                            Spacer()

                            if auth.currentUser?.isAdmin == true {
                                Button("Sửa") {
                                    editingRoom = room
                                    showRoomUpsertSheet = true
                                }
                                .font(.caption.weight(.bold))
                                .foregroundColor(AppTheme.info)

                                Button("Xóa", role: .destructive) {
                                    Task { await deleteRoom(room.id) }
                                }
                                .font(.caption.weight(.bold))
                                .foregroundColor(AppTheme.danger)
                            }
                        }
                        .padding(.top, 4)
                    }
                    .padding(14)
                    .background(AppTheme.surface)
                    .cornerRadius(14)
                    .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
                }
            }
            .padding(16)
        }
        .refreshable { await loadAll() }
    }

    private var syncSheetView: some View {
        NavigationStack {
            List {
                if let feed = integrations?.ics?.feedUrl {
                    Section("Link lịch ICS cá nhân") {
                        Text(feed)
                            .font(.caption)
                            .textSelection(.enabled)
                        Button("Sao chép link ICS") {
                            UIPasteboard.general.string = feed
                        }
                    }
                }
                if let gUrl = integrations?.ics?.googleSubscribeUrl, let url = URL(string: gUrl) {
                    Section("Google Calendar") {
                        Link("Thêm vào Google Calendar", destination: url)
                    }
                }
            }
            .navigationTitle("Đồng bộ Lịch")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Đóng") { showSyncSheet = false } }
            }
            .task { await loadIntegrations() }
        }
    }

    private func loadAll() async {
        guard let token = auth.token else { return }
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        let now = Date()
        let end = Calendar.current.date(byAdding: .day, value: rangeDays, to: now) ?? now
        let startParam = DateFormatting.isoString(from: Calendar.current.startOfDay(for: now))
            .addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
        let endParam = DateFormatting.isoString(from: end)
            .addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""

        do {
            async let eventsReq: [CalendarEventItem] = APIClient.shared.request(
                "/api/calendar/events?start=\(startParam)&end=\(endParam)",
                baseURL: auth.serverURL,
                token: token
            )
            async let roomsReq: [RoomItem] = APIClient.shared.request(
                "/api/calendar/rooms",
                baseURL: auth.serverURL,
                token: token
            )
            let (loadedEvents, loadedRooms) = try await (eventsReq, roomsReq)
            events = loadedEvents
            rooms = loadedRooms
            DiskCache.save(loadedEvents, key: eventsCacheKey)
            DiskCache.save(loadedRooms, key: roomsCacheKey)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func loadIntegrations() async {
        guard let token = auth.token else { return }
        integrations = try? await APIClient.shared.request(
            "/api/calendar/integrations",
            baseURL: auth.serverURL,
            token: token
        )
    }

    private func deleteRoom(_ id: String) async {
        guard let token = auth.token else { return }
        do {
            try await APIClient.shared.send("/api/calendar/rooms?id=\(id)", method: "DELETE", baseURL: auth.serverURL, token: token)
            rooms.removeAll { $0.id == id }
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

private struct RoomUpsertSheet: View {
    @EnvironmentObject var auth: AuthManager
    @Environment(\.dismiss) private var dismiss
    let room: RoomItem?
    var onSaved: () -> Void

    @State private var name: String = ""
    @State private var capacity: Int = 20
    @State private var isSaving: Bool = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                TextField("Tên phòng *", text: $name)
                Stepper("Sức chứa: \(capacity) người", value: $capacity, in: 2...500, step: 2)
                if let err = errorMessage {
                    Text(err).font(.caption).foregroundColor(AppTheme.danger)
                }
            }
            .navigationTitle(room == nil ? "Thêm phòng họp" : "Sửa phòng họp")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Hủy") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(isSaving ? "Đang lưu..." : "Lưu") { Task { await save() } }
                        .disabled(isSaving || name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .onAppear {
                if let r = room {
                    name = r.name
                    capacity = r.capacity
                }
            }
        }
    }

    private func save() async {
        guard let token = auth.token else { return }
        isSaving = true
        defer { isSaving = false }
        let body = UpsertRoomRequest(
            id: room?.id,
            name: name.trimmingCharacters(in: .whitespacesAndNewlines),
            capacity: capacity,
            approverId: room?.approver?.id,
            keyPersonId: room?.keyPerson?.id,
            cateringPersonId: room?.cateringPerson?.id,
            itPersonId: room?.itPerson?.id
        )
        do {
            let _: RoomItem = try await APIClient.shared.request(
                "/api/calendar/rooms",
                method: room == nil ? "POST" : "PATCH",
                body: body,
                baseURL: auth.serverURL,
                token: token
            )
            onSaved()
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

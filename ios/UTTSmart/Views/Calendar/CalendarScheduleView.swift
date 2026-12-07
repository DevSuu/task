import SwiftUI

private struct EventDaySection: Identifiable {
    var id: String { day }
    let day: String
    var items: [CalendarEventItem]
}

struct CalendarScheduleView: View {
    @EnvironmentObject var auth: AuthManager

    @State private var mode: Int = 0 // 0 = Lịch 7 ngày, 1 = Phòng họp
    @State private var events: [CalendarEventItem] = []
    @State private var rooms: [RoomItem] = []
    @State private var isLoading: Bool = false
    @State private var errorMessage: String?
    @State private var showCreateEvent: Bool = false

    private let eventsCacheKey = "calendar_events_cache"
    private let roomsCacheKey = "calendar_rooms_cache"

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
            ZStack {
                AppTheme.background.ignoresSafeArea()

                VStack(spacing: 0) {
                    Picker("Chế độ xem", selection: $mode) {
                        Text("Lịch 7 ngày tới").tag(0)
                        Text("Phòng họp (\(rooms.count))").tag(1)
                    }
                    .pickerStyle(.segmented)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)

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
            }
            .navigationTitle("Lịch & Phòng họp")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button {
                        showCreateEvent = true
                    } label: {
                        Image(systemName: "plus.circle.fill")
                            .font(.title3)
                            .foregroundColor(AppTheme.primary)
                    }
                }
            }
            .sheet(isPresented: $showCreateEvent) {
                CreateEventSheet(rooms: rooms) {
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
                    title: "Không có lịch họp trong 7 ngày tới",
                    subtitle: "Nhấn dấu + ở góc trên phải để đặt phòng họp hoặc tạo lịch mới."
                )
            }
            .refreshable {
                await loadAll()
            }
        } else {
            List {
                ForEach(groupedEvents) { section in
                    Section {
                        ForEach(section.items) { event in
                            eventCard(event)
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
            .refreshable {
                await loadAll()
            }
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
                StatusPill(
                    text: isEquip ? "Thiết bị" : "Lịch họp",
                    color: accent
                )
            }

            HStack(spacing: 12) {
                Label(
                    DateFormatting.formatTimeRange(start: event.startTime, end: event.endTime),
                    systemImage: "clock.fill"
                )
                .font(.caption.weight(.semibold))
                .foregroundColor(accent)

                if let roomName = event.room?.name, !roomName.isEmpty {
                    Label(roomName, systemImage: "mappin.and.ellipse")
                        .font(.caption)
                        .foregroundColor(AppTheme.textSecondary)
                }
            }

            if let desc = event.description?.strippingHTML, !desc.isEmpty {
                Text(desc)
                    .font(.caption)
                    .foregroundColor(AppTheme.textSecondary)
                    .lineLimit(2)
            }

            if let link = event.meetingLink, let url = URL(string: link), !link.isEmpty {
                Link(destination: url) {
                    Label("Mở liên kết họp trực tuyến", systemImage: "video.fill")
                        .font(.caption.weight(.bold))
                        .foregroundColor(AppTheme.success)
                }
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

    private var roomsListView: some View {
        List {
            ForEach(rooms) { room in
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Text(room.name)
                            .font(.headline)
                            .foregroundColor(AppTheme.textPrimary)
                        Spacer()
                        StatusPill(text: "\(room.capacity) chỗ", color: AppTheme.success)
                    }

                    if let key = room.keyPerson?.name {
                        Text("Phụ trách mở phòng: \(key)")
                            .font(.caption)
                            .foregroundColor(AppTheme.textSecondary)
                    }
                    if let it = room.itPerson?.name {
                        Text("Hỗ trợ kỹ thuật/IT: \(it)")
                            .font(.caption)
                            .foregroundColor(AppTheme.textSecondary)
                    }
                    if let approver = room.approver?.name {
                        Text("Phê duyệt: \(approver)")
                            .font(.caption)
                            .foregroundColor(AppTheme.info)
                    }
                }
                .padding(14)
                .background(AppTheme.surface)
                .cornerRadius(14)
                .overlay(
                    RoundedRectangle(cornerRadius: 14)
                        .stroke(AppTheme.border, lineWidth: 1)
                )
                .listRowBackground(AppTheme.background)
                .listRowSeparator(.hidden)
                .listRowInsets(EdgeInsets(top: 5, leading: 16, bottom: 5, trailing: 16))
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .refreshable {
            await loadAll()
        }
    }

    private func loadAll() async {
        guard let token = auth.token else { return }
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        let now = Calendar.current.startOfDay(for: Date())
        let weekEnd = Date().addingTimeInterval(7 * 86400)
        let startEnc = DateFormatting.isoString(from: now)
            .addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
        let endEnc = DateFormatting.isoString(from: weekEnd)
            .addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""

        do {
            async let eventsReq: [CalendarEventItem] = APIClient.shared.request(
                "/api/calendar/events?start=\(startEnc)&end=\(endEnc)",
                baseURL: auth.serverURL,
                token: token
            )
            async let roomsReq: [RoomItem] = APIClient.shared.request(
                "/api/calendar/rooms",
                baseURL: auth.serverURL,
                token: token
            )
            let (fetchedEvents, fetchedRooms) = try await (eventsReq, roomsReq)
            self.events = fetchedEvents
            self.rooms = fetchedRooms
            DiskCache.save(fetchedEvents, key: eventsCacheKey)
            DiskCache.save(fetchedRooms, key: roomsCacheKey)
        } catch APIError.unauthorized {
            auth.signOut()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

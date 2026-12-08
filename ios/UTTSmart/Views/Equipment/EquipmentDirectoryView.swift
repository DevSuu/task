import SwiftUI

struct EquipmentDirectoryView: View {
    @EnvironmentObject var auth: AuthManager

    @State private var mode: Int = 0 // 0 = Danh mục máy, 1 = Lịch đặt máy, 2 = Lượt đặt của tôi
    @State private var machines: [MachineItem] = []
    @State private var myBookings: [BookingItem] = []
    @State private var activeBookings: [BookingItem] = []
    @State private var orgUnits: [SimpleOrgUnit] = []
    @State private var trainingRecords: [TrainingRecordItem] = []
    @State private var consumables: [ConsumableItem] = []

    @State private var statusFilter: String = "all"
    @State private var selectedOrgId: String = "ALL"
    @State private var calendarDate: Date = Date()
    @State private var searchQuery: String = ""
    @State private var isLoading: Bool = false
    @State private var errorMessage: String?

    private let cacheKey = "mobile_equipment_cache_v2"

    private var filteredMachines: [MachineItem] {
        machines.filter { machine in
            let matchesOrg = (selectedOrgId == "ALL") || (machine.ownerLevel3UnitId == selectedOrgId)
            let matchesStatus: Bool
            switch statusFilter {
            case "available":
                matchesStatus = machine.dynamicStatus == "available"
            case "in_use":
                matchesStatus = machine.dynamicStatus == "in_use" || machine.dynamicStatus == "booked"
            case "maintenance_pending":
                matchesStatus = machine.dynamicStatus == "maintenance_pending" || machine.dynamicStatus == "offline"
            default:
                matchesStatus = true
            }

            let q = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            let matchesQuery = q.isEmpty ||
                machine.name.lowercased().contains(q) ||
                machine.location.lowercased().contains(q) ||
                machine.type.lowercased().contains(q)

            return matchesOrg && matchesStatus && matchesQuery
        }
    }

    var body: some View {
        NavigationStack {
            ZStack {
                AppTheme.background.ignoresSafeArea()

                VStack(spacing: 0) {
                    Picker("Phân mục", selection: $mode) {
                        Text("Máy (\(machines.count))").tag(0)
                        Text("Lịch máy").tag(1)
                        Text("Của tôi (\(myBookings.count))").tag(2)
                    }
                    .pickerStyle(.segmented)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 8)

                    if let err = errorMessage {
                        Text(err)
                            .font(.caption)
                            .foregroundColor(AppTheme.danger)
                            .padding(.horizontal, 16)
                            .padding(.bottom, 6)
                    }

                    if isLoading && machines.isEmpty {
                        Spacer()
                        ProgressView("Đang tải danh mục thiết bị...")
                            .tint(AppTheme.primary)
                        Spacer()
                    } else if mode == 0 {
                        equipmentListView
                    } else if mode == 1 {
                        machineCalendarView
                    } else {
                        myBookingsListView
                    }
                }
            }
            .navigationTitle("Thiết bị Thí nghiệm")
            .searchable(text: $searchQuery, prompt: "Tìm tên máy, phòng đặt máy...")
            .task {
                if machines.isEmpty, let cached = DiskCache.load(MobileEquipmentResponse.self, key: cacheKey) {
                    applyPayload(cached)
                }
                await loadEquipment()
            }
        }
    }

    private var liveBooking: BookingItem? {
        myBookings.first { $0.status == "active" || $0.status == "scheduled" }
    }

    private var selectedOrgName: String {
        if selectedOrgId == "ALL" { return "Mọi đơn vị" }
        return orgUnits.first(where: { $0.id == selectedOrgId })?.name ?? "Đơn vị"
    }

    private var equipmentListView: some View {
        VStack(spacing: 0) {
            HStack(spacing: 8) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        filterChip(id: "all", title: "Tất cả")
                        filterChip(id: "available", title: "Sẵn sàng")
                        filterChip(id: "in_use", title: "Đang dùng")
                        filterChip(id: "maintenance_pending", title: "Bảo trì")
                    }
                }

                if !orgUnits.isEmpty {
                    Menu {
                        Button("Mọi đơn vị") { selectedOrgId = "ALL" }
                        ForEach(orgUnits.filter { ($0.level ?? 3) >= 2 }) { org in
                            Button(org.name) { selectedOrgId = org.id }
                        }
                    } label: {
                        HStack(spacing: 4) {
                            Image(systemName: "building.2")
                            Text(selectedOrgName).lineLimit(1)
                        }
                        .font(.caption.weight(.bold))
                        .padding(.horizontal, 10)
                        .padding(.vertical, 7)
                        .background(selectedOrgId == "ALL" ? AppTheme.surface : AppTheme.info.opacity(0.2))
                        .foregroundColor(selectedOrgId == "ALL" ? AppTheme.textSecondary : AppTheme.info)
                        .cornerRadius(14)
                    }
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 8)

            if let live = liveBooking, let liveMachine = machines.first(where: { $0.id == live.machineId }) {
                NavigationLink {
                    MachineDetailView(
                        machine: liveMachine,
                        bookings: myBookings.filter { $0.machineId == liveMachine.id },
                        trainingRecords: trainingRecords,
                        consumables: consumables.filter { $0.machineId == liveMachine.id }
                    ) {
                        Task { await loadEquipment() }
                    }
                } label: {
                    HStack(spacing: 12) {
                        Image(systemName: live.status == "active" ? "bolt.circle.fill" : "clock.badge.checkmark.fill")
                            .font(.title2)
                            .foregroundColor(AppTheme.info)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(live.status == "active" ? "Ca máy đang chạy: \(liveMachine.name)" : "Sắp tới: \(liveMachine.name)")
                                .font(.subheadline.weight(.bold))
                                .foregroundColor(AppTheme.textPrimary)
                            Text("\(DateFormatting.formatDateTime(live.startsAt)) → Chạm để nhận / trả máy")
                                .font(.caption)
                                .foregroundColor(AppTheme.info)
                        }
                        Spacer()
                        Image(systemName: "chevron.right")
                            .font(.caption.weight(.bold))
                            .foregroundColor(AppTheme.info)
                    }
                    .padding(12)
                    .background(AppTheme.info.opacity(0.12))
                    .cornerRadius(14)
                    .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.info.opacity(0.4), lineWidth: 1))
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 8)
            }

            if filteredMachines.isEmpty {
                ScrollView {
                    EmptyStateView(
                        systemImage: "cpu",
                        title: "Không tìm thấy thiết bị phù hợp",
                        subtitle: "Thử xóa từ khóa tìm kiếm hoặc chọn bộ lọc Tất cả."
                    )
                }
                .refreshable { await loadEquipment() }
            } else {
                List {
                    ForEach(filteredMachines) { machine in
                        NavigationLink {
                            MachineDetailView(
                                machine: machine,
                                bookings: myBookings.filter { $0.machineId == machine.id },
                                trainingRecords: trainingRecords,
                                consumables: consumables.filter { $0.machineId == machine.id }
                            ) {
                                Task { await loadEquipment() }
                            }
                        } label: {
                            machineCard(machine)
                        }
                        .listRowBackground(AppTheme.background)
                        .listRowSeparator(.hidden)
                        .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 6, trailing: 16))
                    }
                }
                .listStyle(.plain)
                .scrollContentBackground(.hidden)
                .refreshable { await loadEquipment() }
            }
        }
    }

    private var machineCalendarView: some View {
        let dayBookings = activeBookings.filter { b in
            guard let s = DateFormatting.parse(b.startsAt) else { return false }
            return Calendar.current.isDate(s, inSameDayAs: calendarDate)
        }.sorted {
            (DateFormatting.parse($0.startsAt) ?? .distantFuture) <
            (DateFormatting.parse($1.startsAt) ?? .distantFuture)
        }

        return VStack(spacing: 0) {
            DatePicker("Chọn ngày xem lịch", selection: $calendarDate, displayedComponents: .date)
                .datePickerStyle(.compact)
                .padding(.horizontal, 16)
                .padding(.vertical, 8)

            if dayBookings.isEmpty {
                ScrollView {
                    EmptyStateView(
                        systemImage: "calendar.badge.checkmark",
                        title: "Ngày này các máy đều trống",
                        subtitle: "Chọn bất kỳ máy ở tab Máy để đặt lịch sử dụng ngay."
                    )
                }
                .refreshable { await loadEquipment() }
            } else {
                List {
                    ForEach(dayBookings) { booking in
                        let machine = machines.first { $0.id == booking.machineId }
                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Text(machine?.name ?? booking.machineId)
                                    .font(.headline)
                                    .foregroundColor(AppTheme.textPrimary)
                                Spacer()
                                StatusPill(text: booking.status.uppercased(), color: booking.status == "active" ? AppTheme.info : AppTheme.warning)
                            }
                            Text(DateFormatting.formatTimeRange(start: booking.startsAt, end: booking.endsAt))
                                .font(.caption.weight(.bold))
                                .foregroundColor(AppTheme.primary)
                            if !((booking.experimentNotes ?? "").isEmpty) {
                                Text(booking.experimentNotes ?? "")
                                    .font(.caption)
                                    .foregroundColor(AppTheme.textSecondary)
                            }
                        }
                        .padding(14)
                        .background(AppTheme.surface)
                        .cornerRadius(14)
                        .listRowBackground(AppTheme.background)
                        .listRowSeparator(.hidden)
                    }
                }
                .listStyle(.plain)
                .scrollContentBackground(.hidden)
                .refreshable { await loadEquipment() }
            }
        }
    }

    private func filterChip(id: String, title: String) -> some View {
        Button {
            statusFilter = id
        } label: {
            Text(title)
                .font(.caption.weight(.semibold))
                .padding(.horizontal, 14)
                .padding(.vertical, 8)
                .background(statusFilter == id ? AppTheme.primary : AppTheme.surface)
                .foregroundColor(statusFilter == id ? .white : AppTheme.textSecondary)
                .cornerRadius(20)
                .overlay(Capsule().stroke(AppTheme.border, lineWidth: statusFilter == id ? 0 : 1))
        }
    }

    private func orgChip(id: String, title: String) -> some View {
        Button {
            selectedOrgId = id
        } label: {
            Text(title)
                .font(.caption2.weight(.semibold))
                .padding(.horizontal, 11)
                .padding(.vertical, 6)
                .background(selectedOrgId == id ? AppTheme.info.opacity(0.25) : AppTheme.surfaceElevated)
                .foregroundColor(selectedOrgId == id ? AppTheme.info : AppTheme.textSecondary)
                .cornerRadius(14)
        }
    }

    private func machineCard(_ machine: MachineItem) -> some View {
        HStack(spacing: 12) {
            CachedAsyncImage(
                urlPath: machine.thumbUrl ?? machine.imageUrl,
                baseURL: auth.serverURL,
                contentMode: .fill
            )
            .frame(width: 76, height: 76)
            .background(Color.black.opacity(0.35))
            .clipShape(RoundedRectangle(cornerRadius: 12))

            VStack(alignment: .leading, spacing: 5) {
                HStack {
                    Text(machine.name)
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(AppTheme.textPrimary)
                        .lineLimit(1)
                    Spacer()
                    StatusPill(text: dynamicStatusLabel(machine.dynamicStatus), color: dynamicStatusColor(machine.dynamicStatus))
                }

                Label(machine.location, systemImage: "mappin.and.ellipse")
                    .font(.caption)
                    .foregroundColor(AppTheme.textSecondary)

                Text("\(machine.ownerUnitName ?? "Lab") • Còn \(Int(machine.remainingHours))h bảo trì")
                    .font(.caption2)
                    .foregroundColor(machine.remainingHours <= 15 ? AppTheme.danger : AppTheme.textSecondary)
            }
        }
        .padding(12)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.border, lineWidth: 1))
    }

    @ViewBuilder
    private var myBookingsListView: some View {
        if myBookings.isEmpty {
            ScrollView {
                EmptyStateView(
                    systemImage: "calendar.badge.plus",
                    title: "Chưa có lượt đặt máy nào",
                    subtitle: "Chọn một thiết bị hoặc quét mã QR để đặt lịch vận hành."
                )
            }
            .refreshable { await loadEquipment() }
        } else {
            List {
                ForEach(myBookings) { booking in
                    let machine = machines.first { $0.id == booking.machineId }
                    VStack(alignment: .leading, spacing: 6) {
                        HStack {
                            Text(machine?.name ?? booking.machineId)
                                .font(.headline)
                                .foregroundColor(AppTheme.textPrimary)
                            Spacer()
                            StatusPill(text: bookingStatusLabel(booking.status), color: bookingStatusColor(booking.status))
                        }
                        Text("\(DateFormatting.formatDateTime(booking.startsAt)) → \(DateFormatting.formatDateTime(booking.endsAt))")
                            .font(.caption)
                            .foregroundColor(AppTheme.info)

                        if let notes = booking.experimentNotes, !notes.isEmpty {
                            Text(notes)
                                .font(.caption)
                                .foregroundColor(AppTheme.textSecondary)
                        }

                        if let machine = machine {
                            NavigationLink {
                                MachineDetailView(
                                    machine: machine,
                                    bookings: myBookings.filter { $0.machineId == machine.id },
                                    trainingRecords: trainingRecords,
                                    consumables: consumables.filter { $0.machineId == machine.id }
                                ) {
                                    Task { await loadEquipment() }
                                }
                            } label: {
                                Text("Mở điều khiển thiết bị →")
                                    .font(.caption.weight(.bold))
                                    .foregroundColor(AppTheme.primary)
                            }
                            .padding(.top, 2)
                        }
                    }
                    .padding(14)
                    .background(AppTheme.surface)
                    .cornerRadius(14)
                    .listRowBackground(AppTheme.background)
                    .listRowSeparator(.hidden)
                    .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 6, trailing: 16))
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .refreshable { await loadEquipment() }
        }
    }

    private func applyPayload(_ res: MobileEquipmentResponse) {
        machines = res.machines
        myBookings = res.myBookings
        activeBookings = res.activeBookings ?? []
        orgUnits = res.orgUnits ?? []
        trainingRecords = res.trainingRecords ?? []
        consumables = res.consumables ?? []
    }

    private func loadEquipment() async {
        guard let token = auth.token else { return }
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        do {
            let res: MobileEquipmentResponse = try await APIClient.shared.request(
                "/api/mobile/equipment",
                baseURL: auth.serverURL,
                token: token
            )
            applyPayload(res)
            DiskCache.save(res, key: cacheKey)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func dynamicStatusLabel(_ status: String) -> String {
        switch status {
        case "available": return "Sẵn sàng"
        case "in_use": return "Đang chạy"
        case "booked": return "Đã đặt"
        case "maintenance_pending": return "Bảo trì"
        case "offline": return "Ngưng"
        default: return status
        }
    }

    private func dynamicStatusColor(_ status: String) -> Color {
        switch status {
        case "available": return AppTheme.success
        case "in_use", "booked": return AppTheme.info
        case "maintenance_pending": return AppTheme.warning
        default: return AppTheme.danger
        }
    }

    private func bookingStatusLabel(_ status: String) -> String {
        switch status {
        case "active": return "Đang sử dụng"
        case "scheduled": return "Đã đặt lịch"
        case "completed": return "Hoàn tất"
        case "canceled": return "Đã hủy"
        default: return status
        }
    }

    private func bookingStatusColor(_ status: String) -> Color {
        switch status {
        case "active": return AppTheme.info
        case "scheduled": return AppTheme.warning
        case "completed": return AppTheme.success
        default: return AppTheme.danger
        }
    }
}

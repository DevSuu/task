import SwiftUI

struct EquipmentDirectoryView: View {
    @EnvironmentObject var auth: AuthManager

    @State private var mode: Int = 0 // 0 = Danh mục thiết bị, 1 = Lượt đặt của tôi
    @State private var machines: [MachineItem] = []
    @State private var myBookings: [BookingItem] = []
    @State private var statusFilter: String = "all"
    @State private var searchQuery: String = ""
    @State private var isLoading: Bool = false
    @State private var errorMessage: String?

    private let cacheKey = "mobile_equipment_cache"

    private var filteredMachines: [MachineItem] {
        machines.filter { machine in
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

            return matchesStatus && matchesQuery
        }
    }

    var body: some View {
        NavigationStack {
            ZStack {
                AppTheme.background.ignoresSafeArea()

                VStack(spacing: 0) {
                    Picker("Phân mục", selection: $mode) {
                        Text("Thiết bị (\(machines.count))").tag(0)
                        Text("Lượt đặt (\(myBookings.count))").tag(1)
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
                    } else {
                        myBookingsListView
                    }
                }
            }
            .navigationTitle("Thiết bị Thí nghiệm")
            .searchable(text: $searchQuery, prompt: "Tìm tên máy, phòng đặt máy...")
            .task {
                if machines.isEmpty, let cached = DiskCache.load(MobileEquipmentResponse.self, key: cacheKey) {
                    machines = cached.machines
                    myBookings = cached.myBookings
                }
                await loadEquipment()
            }
        }
    }

    private var equipmentListView: some View {
        VStack(spacing: 0) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    filterChip(id: "all", title: "Tất cả")
                    filterChip(id: "available", title: "Sẵn sàng")
                    filterChip(id: "in_use", title: "Đang dùng")
                    filterChip(id: "maintenance_pending", title: "Bảo trì")
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 8)
            }

            if filteredMachines.isEmpty {
                ScrollView {
                    EmptyStateView(
                        systemImage: "cpu",
                        title: "Không tìm thấy thiết bị phù hợp",
                        subtitle: "Thử xóa từ khóa tìm kiếm hoặc chọn bộ lọc Tất cả."
                    )
                }
                .refreshable {
                    await loadEquipment()
                }
            } else {
                List {
                    ForEach(filteredMachines) { machine in
                        NavigationLink {
                            MachineDetailView(
                                machine: machine,
                                bookings: myBookings.filter { $0.machineId == machine.id }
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
                .refreshable {
                    await loadEquipment()
                }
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
                .overlay(
                    Capsule()
                        .stroke(AppTheme.border, lineWidth: statusFilter == id ? 0 : 1)
                )
        }
    }

    private func machineCard(_ machine: MachineItem) -> some View {
        HStack(spacing: 12) {
            CachedAsyncImage(
                urlPath: machine.thumbUrl ?? machine.imageUrl,
                baseURL: auth.serverURL,
                contentMode: .fill
            )
            .frame(width: 82, height: 82)
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(AppTheme.border, lineWidth: 1)
            )

            VStack(alignment: .leading, spacing: 6) {
                HStack(alignment: .top) {
                    Text(machine.name)
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(AppTheme.textPrimary)
                        .lineLimit(2)
                    Spacer(minLength: 4)
                    StatusPill(
                        text: machineStatusText(machine.dynamicStatus),
                        color: machineStatusColor(machine.dynamicStatus)
                    )
                }

                Label(machine.location, systemImage: "mappin.circle.fill")
                    .font(.caption)
                    .foregroundColor(AppTheme.primary)

                Text("\(machine.ownerUnitName ?? machine.type) • Bảo trì sau \(Int(machine.remainingHours))h")
                    .font(.caption2)
                    .foregroundColor(AppTheme.textSecondary)
                    .lineLimit(1)
            }
        }
        .padding(12)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(AppTheme.border, lineWidth: 1)
        )
    }

    @ViewBuilder
    private var myBookingsListView: some View {
        if myBookings.isEmpty {
            ScrollView {
                EmptyStateView(
                    systemImage: "calendar.badge.plus",
                    title: "Bạn chưa có lượt đặt máy nào",
                    subtitle: "Chọn thiết bị từ danh mục hoặc quét mã QR trên máy để đặt lịch sử dụng."
                )
            }
            .refreshable {
                await loadEquipment()
            }
        } else {
            List {
                ForEach(myBookings) { booking in
                    let machine = machines.first(where: { $0.id == booking.machineId })
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text(machine?.name ?? "Thiết bị thí nghiệm")
                                .font(.headline)
                                .foregroundColor(AppTheme.textPrimary)
                            Spacer()
                            StatusPill(
                                text: bookingStatusText(booking.status),
                                color: bookingStatusColor(booking.status)
                            )
                        }

                        Text("\(DateFormatting.formatDateTime(booking.startsAt)) → \(DateFormatting.formatDateTime(booking.endsAt))")
                            .font(.caption)
                            .foregroundColor(AppTheme.info)

                        if let notes = booking.experimentNotes, !notes.isEmpty {
                            Text(notes)
                                .font(.caption)
                                .foregroundColor(AppTheme.textSecondary)
                                .lineLimit(2)
                        }

                        if booking.status == "scheduled" || booking.status == "active" {
                            HStack(spacing: 8) {
                                if booking.status == "scheduled" {
                                    Button("Nhận máy") {
                                        Task { await performBookingAction("/api/bookings/\(booking.id)/check-in") }
                                    }
                                    .buttonStyle(.borderedProminent)
                                    .tint(AppTheme.success)

                                    Button("Hủy lịch") {
                                        Task { await performBookingAction("/api/bookings/\(booking.id)/cancel") }
                                    }
                                    .buttonStyle(.bordered)
                                    .tint(AppTheme.danger)
                                } else if booking.status == "active" {
                                    Button("Trả máy") {
                                        Task {
                                            await performCheckOut(bookingId: booking.id)
                                        }
                                    }
                                    .buttonStyle(.borderedProminent)
                                    .tint(AppTheme.primary)
                                }
                            }
                            .font(.caption.weight(.bold))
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
                    .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 6, trailing: 16))
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .refreshable {
                await loadEquipment()
            }
        }
    }

    private func machineStatusText(_ s: String) -> String {
        switch s {
        case "available": return "Sẵn sàng"
        case "in_use": return "Đang dùng"
        case "booked": return "Đã đặt"
        case "maintenance_pending": return "Bảo trì"
        case "offline": return "Ngưng"
        default: return s
        }
    }

    private func machineStatusColor(_ s: String) -> Color {
        switch s {
        case "available": return AppTheme.success
        case "in_use", "booked": return AppTheme.info
        case "maintenance_pending": return AppTheme.warning
        default: return AppTheme.danger
        }
    }

    private func bookingStatusText(_ s: String) -> String {
        switch s {
        case "scheduled": return "Đã đặt"
        case "active": return "Đang chạy"
        case "completed": return "Hoàn thành"
        case "canceled": return "Đã hủy"
        default: return s
        }
    }

    private func bookingStatusColor(_ s: String) -> Color {
        switch s {
        case "scheduled": return AppTheme.info
        case "active": return AppTheme.success
        case "completed": return AppTheme.textSecondary
        default: return AppTheme.danger
        }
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
            machines = res.machines
            myBookings = res.myBookings
            DiskCache.save(res, key: cacheKey)
        } catch APIError.unauthorized {
            auth.signOut()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func performBookingAction(_ path: String) async {
        guard let token = auth.token else { return }
        errorMessage = nil
        do {
            try await APIClient.shared.send(
                path,
                method: "POST",
                baseURL: auth.serverURL,
                token: token
            )
            await loadEquipment()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func performCheckOut(bookingId: String) async {
        guard let token = auth.token else { return }
        errorMessage = nil
        do {
            try await APIClient.shared.send(
                "/api/bookings/\(bookingId)/check-out",
                method: "POST",
                body: CheckOutRequest(
                    publicNote: "Hoàn thành ca từ ứng dụng iOS",
                    consumablesUsed: "",
                    issueReported: false
                ),
                baseURL: auth.serverURL,
                token: token
            )
            await loadEquipment()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

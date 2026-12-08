import SwiftUI

struct MachineDetailView: View {
    @EnvironmentObject var auth: AuthManager
    let machine: MachineItem
    let bookings: [BookingItem]
    var trainingRecords: [TrainingRecordItem] = []
    var consumables: [ConsumableItem] = []
    var onChanged: () -> Void

    @State private var showBookSheet: Bool = false
    @State private var showWaitlistSheet: Bool = false
    @State private var showSOSSheet: Bool = false
    @State private var showZoomSheet: Bool = false
    @State private var showCheckOutSheet: Bool = false
    @State private var activeCheckOutBooking: BookingItem?
    @State private var waitStart: Date = Date().addingTimeInterval(3600)
    @State private var waitEnd: Date = Date().addingTimeInterval(7200)
    @State private var sosMessage: String = ""
    @State private var checkoutNote: String = ""
    @State private var checkoutConsumables: String = ""
    @State private var checkoutIssue: Bool = false
    @State private var feedbackMessage: String?
    @State private var errorMessage: String?
    @State private var isBusy: Bool = false

    private var activeOrScheduledBooking: BookingItem? {
        bookings.first { $0.status == "active" || $0.status == "scheduled" }
    }

    private var hasValidTraining: Bool {
        let now = Date()
        return trainingRecords.contains { rec in
            let matchMachine = rec.machineId == machine.id || (rec.machineType != nil && rec.machineType == machine.type)
            guard matchMachine else { return false }
            if let exp = DateFormatting.parse(rec.expiresAt) {
                return exp > now
            }
            return true
        }
    }

    private var resolvedQuickStartURL: URL? {
        guard let raw = machine.quickStartUrl?.trimmingCharacters(in: .whitespacesAndNewlines), !raw.isEmpty else {
            return nil
        }
        if raw.hasPrefix("http://") || raw.hasPrefix("https://") {
            return URL(string: raw)
        }
        let base = auth.serverURL.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        let path = raw.hasPrefix("/") ? raw : "/\(raw)"
        return URL(string: base + path)
    }

    var body: some View {
        ZStack {
            AppTheme.background.ignoresSafeArea()

            GeometryReader { geo in
                ScrollView(.vertical, showsIndicators: true) {
                    VStack(alignment: .leading, spacing: 16) {
                        heroImageCard
                        overviewCard
                        actionsCard
                        trainingAndConsumablesCard

                        if !machine.sortedSpecs.isEmpty {
                            specsCard
                        }

                        if !machine.supportedExperiments.isEmpty {
                            bulletSection(
                                title: "Phép thử / Mục đích hỗ trợ",
                                icon: "flask.fill",
                                color: AppTheme.info,
                                items: machine.supportedExperiments
                            )
                        }

                        if !machine.safetyProtocols.isEmpty {
                            bulletSection(
                                title: "Quy trình vận hành & An toàn",
                                icon: "shield.checkered",
                                color: AppTheme.warning,
                                items: machine.safetyProtocols
                            )
                        }
                    }
                    .padding(16)
                    .frame(width: geo.size.width, alignment: .topLeading)
                    .clipped()
                }
                .frame(width: geo.size.width, height: geo.size.height)
            }
        }
        .navigationTitle("Hồ sơ Thiết bị")
        .navigationBarTitleDisplayMode(.inline)
        .sheet(isPresented: $showBookSheet) {
            BookMachineSheet(machine: machine) {
                feedbackMessage = "Đã đặt lịch sử dụng máy thành công."
                onChanged()
            }
            .environmentObject(auth)
        }
        .sheet(isPresented: $showSOSSheet) {
            sosSheet
        }
        .sheet(isPresented: $showWaitlistSheet) {
            waitlistSheet
        }
        .sheet(isPresented: $showCheckOutSheet) {
            checkOutSheet
        }
        .sheet(isPresented: $showZoomSheet) {
            NavigationStack {
                ZStack {
                    Color.black.ignoresSafeArea()
                    CachedAsyncImage(
                        urlPath: machine.imageUrl,
                        baseURL: auth.serverURL,
                        contentMode: .fit
                    )
                }
                .navigationTitle(machine.name)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Đóng") { showZoomSheet = false }
                    }
                }
            }
        }
    }

    private var heroImageCard: some View {
        ZStack(alignment: .bottomLeading) {
            CachedAsyncImage(
                urlPath: machine.imageUrl ?? machine.thumbUrl,
                baseURL: auth.serverURL,
                contentMode: .fit
            )
            .frame(maxWidth: .infinity)
            .frame(height: 230)
            .background(Color.black.opacity(0.45))
            .clipped()

            HStack {
                Label(machine.location, systemImage: "mappin.circle.fill")
                    .font(.caption.weight(.bold))
                    .foregroundColor(.white)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background(Color.black.opacity(0.7))
                    .cornerRadius(8)

                Spacer()

                if machine.imageUrl != nil {
                    Button {
                        showZoomSheet = true
                    } label: {
                        Image(systemName: "arrow.up.left.and.arrow.down.right")
                            .font(.caption.weight(.bold))
                            .foregroundColor(.white)
                            .padding(8)
                            .background(Color.black.opacity(0.7))
                            .cornerRadius(8)
                    }
                }
            }
            .padding(10)
        }
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(
            RoundedRectangle(cornerRadius: 16)
                .stroke(AppTheme.border, lineWidth: 1)
        )
    }

    private var overviewCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(machine.name)
                .font(.title3.bold())
                .foregroundColor(AppTheme.textPrimary)

            Text(machine.type)
                .font(.subheadline)
                .foregroundColor(AppTheme.info)

            Divider().background(AppTheme.border)

            infoRow(label: "Đơn vị quản lý", value: machine.ownerUnitName ?? "Chưa phân bổ")
            infoRow(label: "Kỹ thuật viên", value: machine.leadTechnicianName ?? "Chưa phân công")
            infoRow(label: "Cán bộ an toàn", value: machine.safetyOfficerName ?? "Chưa phân công")
            infoRow(
                label: "Giờ chạy / Ngưỡng bảo trì",
                value: String(format: "%.1f / %.0f giờ (Đệm %d phút)", machine.runtimeHours, machine.maintenanceThresholdHours, machine.bufferMinutes)
            )

            if let guideURL = resolvedQuickStartURL {
                Link(destination: guideURL) {
                    Label("Mở tài liệu hướng dẫn vận hành nhanh", systemImage: "doc.text.magnifyingglass")
                        .font(.caption.weight(.bold))
                        .foregroundColor(AppTheme.info)
                        .padding(.top, 4)
                }
            }
        }
        .padding(16)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(AppTheme.border, lineWidth: 1)
        )
    }

    private var actionsCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let ok = feedbackMessage {
                Text(ok)
                    .font(.caption.weight(.semibold))
                    .foregroundColor(AppTheme.success)
            }
            if let err = errorMessage {
                Text(err)
                    .font(.caption.weight(.semibold))
                    .foregroundColor(AppTheme.danger)
            }

            if let booking = activeOrScheduledBooking {
                VStack(alignment: .leading, spacing: 8) {
                    Text(booking.status == "active" ? "Bạn đang vận hành ca máy này" : "Bạn đã có lịch đặt máy này")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(AppTheme.info)
                    Text("\(DateFormatting.formatDateTime(booking.startsAt)) → \(DateFormatting.formatDateTime(booking.endsAt))")
                        .font(.caption)
                        .foregroundColor(AppTheme.textSecondary)

                    HStack(spacing: 10) {
                        if booking.status == "scheduled" {
                            Button {
                                Task { await checkIn(booking.id) }
                            } label: {
                                Label("Nhận máy", systemImage: "play.circle.fill")
                                    .font(.subheadline.weight(.bold))
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 11)
                                    .background(AppTheme.success)
                                    .foregroundColor(.black)
                                    .cornerRadius(10)
                            }
                            .disabled(isBusy)

                            Button {
                                Task { await cancelBooking(booking.id) }
                            } label: {
                                Label("Hủy lịch", systemImage: "xmark.circle.fill")
                                    .font(.subheadline.weight(.bold))
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 11)
                                    .background(AppTheme.danger.opacity(0.18))
                                    .foregroundColor(AppTheme.danger)
                                    .cornerRadius(10)
                            }
                            .disabled(isBusy)
                        } else if booking.status == "active" {
                            Button {
                                Task { await extendBooking(booking.id, minutes: 30) }
                            } label: {
                                Label("Gia hạn +30p", systemImage: "clock.badge.checkmark")
                                    .font(.caption.weight(.bold))
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 12)
                                    .background(AppTheme.info.opacity(0.2))
                                    .foregroundColor(AppTheme.info)
                                    .cornerRadius(10)
                            }
                            .disabled(isBusy)

                            Button {
                                activeCheckOutBooking = booking
                                showCheckOutSheet = true
                            } label: {
                                Label("Trả máy", systemImage: "stop.circle.fill")
                                    .font(.subheadline.weight(.bold))
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 12)
                                    .background(AppTheme.primary)
                                    .foregroundColor(.white)
                                    .cornerRadius(10)
                            }
                            .disabled(isBusy)
                        }
                    }
                }
                .padding(12)
                .background(AppTheme.surfaceElevated)
                .cornerRadius(12)
            }

            HStack(spacing: 10) {
                Button {
                    showBookSheet = true
                } label: {
                    Label("Đặt lịch dùng máy", systemImage: "calendar.badge.plus")
                        .font(.subheadline.weight(.bold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                        .background(AppTheme.primary)
                        .foregroundColor(.white)
                        .cornerRadius(12)
                }

                Button {
                    showWaitlistSheet = true
                } label: {
                    Label("Hàng chờ", systemImage: "hourglass.badge.plus")
                        .font(.caption.weight(.bold))
                        .padding(.horizontal, 12)
                        .padding(.vertical, 12)
                        .background(AppTheme.surfaceElevated)
                        .foregroundColor(AppTheme.warning)
                        .cornerRadius(12)
                }

                Button {
                    showSOSSheet = true
                } label: {
                    Label("SOS", systemImage: "exclamationmark.triangle.fill")
                        .font(.subheadline.weight(.bold))
                        .padding(.horizontal, 14)
                        .padding(.vertical, 12)
                        .background(AppTheme.danger.opacity(0.18))
                        .foregroundColor(AppTheme.danger)
                        .cornerRadius(12)
                }
            }
        }
    }

    private var trainingAndConsumablesCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Label("Chứng nhận & Vật tư tiêu hao", systemImage: "checkmark.shield.fill")
                    .font(.headline)
                    .foregroundColor(AppTheme.textPrimary)
                Spacer()
                StatusPill(
                    text: hasValidTraining ? "Đã tập huấn" : "Chưa có chứng chỉ",
                    color: hasValidTraining ? AppTheme.success : AppTheme.warning
                )
            }

            if !hasValidTraining {
                Text("Bạn chưa có hồ sơ tập huấn an toàn còn hạn cho loại thiết bị \"\(machine.type)\". Hãy liên hệ kỹ thuật viên hoặc cán bộ an toàn trước khi vận hành.")
                    .font(.caption)
                    .foregroundColor(AppTheme.warning)
            }

            if consumables.isEmpty {
                Text("Không có vật tư tiêu hao riêng biệt cần theo dõi tồn kho.")
                    .font(.caption)
                    .foregroundColor(AppTheme.textSecondary)
            } else {
                Divider().background(AppTheme.border)
                ForEach(consumables) { item in
                    let isLow = item.stockLevel <= item.lowStockThreshold
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(item.name)
                                .font(.subheadline.weight(.medium))
                                .foregroundColor(AppTheme.textPrimary)
                            Text("Ngưỡng cảnh báo: \(String(format: "%.1f", item.lowStockThreshold)) \(item.unit ?? "đơn vị")")
                                .font(.caption2)
                                .foregroundColor(AppTheme.textSecondary)
                        }
                        Spacer()
                        StatusPill(
                            text: "\(String(format: "%.1f", item.stockLevel)) \(item.unit ?? "")",
                            color: isLow ? AppTheme.danger : AppTheme.success
                        )
                    }
                }
            }
        }
        .padding(16)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(AppTheme.border, lineWidth: 1)
        )
    }

    private var waitlistSheet: some View {
        NavigationStack {
            Form {
                Section("Đăng ký hàng chờ: \(machine.name)") {
                    DatePicker("Từ lúc", selection: $waitStart, displayedComponents: [.date, .hourAndMinute])
                    DatePicker("Đến lúc", selection: $waitEnd, displayedComponents: [.date, .hourAndMinute])
                }
            }
            .navigationTitle("Vào hàng chờ")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Hủy") { showWaitlistSheet = false }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Đăng ký") {
                        Task { await joinWaitlist() }
                    }
                    .disabled(isBusy || waitEnd <= waitStart)
                }
            }
        }
    }

    private var specsCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Thông số & Hồ sơ kỹ thuật")
                .font(.headline)
                .foregroundColor(AppTheme.textPrimary)

            ForEach(machine.sortedSpecs) { pair in
                VStack(alignment: .leading, spacing: 2) {
                    Text(pair.key)
                        .font(.caption.weight(.bold))
                        .foregroundColor(AppTheme.info)
                    Text(pair.value)
                        .font(.subheadline)
                        .foregroundColor(AppTheme.textSecondary)
                }
                .padding(.vertical, 2)
            }
        }
        .padding(16)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(AppTheme.border, lineWidth: 1)
        )
    }

    private func bulletSection(title: String, icon: String, color: Color, items: [String]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Label(title, systemImage: icon)
                .font(.headline)
                .foregroundColor(color)

            ForEach(Array(items.enumerated()), id: \.offset) { idx, line in
                HStack(alignment: .top, spacing: 8) {
                    Text("\(idx + 1).")
                        .font(.caption.weight(.bold))
                        .foregroundColor(color)
                    Text(line)
                        .font(.subheadline)
                        .foregroundColor(AppTheme.textSecondary)
                }
            }
        }
        .padding(16)
        .background(AppTheme.surface)
        .cornerRadius(14)
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(AppTheme.border, lineWidth: 1)
        )
    }

    private func infoRow(label: String, value: String) -> some View {
        HStack(alignment: .top) {
            Text(label)
                .font(.caption)
                .foregroundColor(AppTheme.textSecondary)
            Spacer()
            Text(value)
                .font(.caption.weight(.semibold))
                .foregroundColor(AppTheme.textPrimary)
                .multilineTextAlignment(.trailing)
        }
    }

    private var sosSheet: some View {
        NavigationStack {
            Form {
                Section("Báo sự cố thiết bị: \(machine.name)") {
                    TextField("Mô tả tình trạng hỏng hóc hoặc cảnh báo an toàn...", text: $sosMessage, axis: .vertical)
                        .lineLimit(3...6)
                }
            }
            .navigationTitle("Gửi báo động SOS")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Hủy") { showSOSSheet = false }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Gửi SOS") {
                        Task { await submitSOS() }
                    }
                    .foregroundColor(AppTheme.danger)
                    .disabled(sosMessage.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || isBusy)
                }
            }
        }
    }

    private var checkOutSheet: some View {
        NavigationStack {
            Form {
                Section("Xác nhận trả máy") {
                    TextField("Ghi chú bàn giao sau ca chạy", text: $checkoutNote, axis: .vertical)
                        .lineLimit(2...4)
                    TextField("Vật tư tiêu hao đã dùng (nếu có)", text: $checkoutConsumables)
                    Toggle("Báo có sự cố / bất thường", isOn: $checkoutIssue)
                }
            }
            .navigationTitle("Trả máy")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Hủy") { showCheckOutSheet = false }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Xác nhận trả") {
                        if let bId = activeCheckOutBooking?.id {
                            Task { await checkOut(bId) }
                        }
                    }
                    .disabled(isBusy)
                }
            }
        }
    }

    private func checkIn(_ bookingId: String) async {
        guard let token = auth.token else { return }
        isBusy = true
        errorMessage = nil
        defer { isBusy = false }
        do {
            try await APIClient.shared.send(
                "/api/bookings/\(bookingId)/check-in",
                method: "POST",
                baseURL: auth.serverURL,
                token: token
            )
            feedbackMessage = "Đã nhận máy thành công!"
            onChanged()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func cancelBooking(_ bookingId: String) async {
        guard let token = auth.token else { return }
        isBusy = true
        errorMessage = nil
        defer { isBusy = false }
        do {
            try await APIClient.shared.send(
                "/api/bookings/\(bookingId)/cancel",
                method: "POST",
                baseURL: auth.serverURL,
                token: token
            )
            feedbackMessage = "Đã hủy lịch đặt máy."
            onChanged()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func checkOut(_ bookingId: String) async {
        guard let token = auth.token else { return }
        isBusy = true
        errorMessage = nil
        defer { isBusy = false }
        do {
            try await APIClient.shared.send(
                "/api/bookings/\(bookingId)/check-out",
                method: "POST",
                body: CheckOutRequest(
                    publicNote: checkoutNote.trimmingCharacters(in: .whitespacesAndNewlines),
                    consumablesUsed: checkoutConsumables.trimmingCharacters(in: .whitespacesAndNewlines),
                    issueReported: checkoutIssue
                ),
                baseURL: auth.serverURL,
                token: token
            )
            showCheckOutSheet = false
            feedbackMessage = "Đã trả máy và ghi nhận giờ vận hành."
            onChanged()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func submitSOS() async {
        guard let token = auth.token else { return }
        let msg = sosMessage.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !msg.isEmpty else { return }

        isBusy = true
        errorMessage = nil
        defer { isBusy = false }
        do {
            try await APIClient.shared.send(
                "/api/incidents",
                method: "POST",
                body: CreateIncidentRequest(
                    machineId: machine.id,
                    bookingId: activeOrScheduledBooking?.id,
                    message: msg
                ),
                baseURL: auth.serverURL,
                token: token
            )
            sosMessage = ""
            showSOSSheet = false
            feedbackMessage = "Đã gửi cảnh báo SOS tới kỹ thuật viên phụ trách."
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func extendBooking(_ bookingId: String, minutes: Int) async {
        guard let token = auth.token else { return }
        isBusy = true
        errorMessage = nil
        defer { isBusy = false }
        do {
            let res: ExtendBookingResponse = try await APIClient.shared.request(
                "/api/bookings/\(bookingId)/extend",
                method: "POST",
                body: ExtendBookingRequest(minutes: minutes),
                baseURL: auth.serverURL,
                token: token
            )
            if res.canExtend {
                feedbackMessage = "Đã gia hạn ca vận hành thêm \(minutes) phút."
                onChanged()
            } else {
                errorMessage = "Không thể gia hạn vì có lịch đặt kế tiếp sát giờ."
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func joinWaitlist() async {
        guard let token = auth.token else { return }
        isBusy = true
        errorMessage = nil
        defer { isBusy = false }
        do {
            try await APIClient.shared.send(
                "/api/waitlist",
                method: "POST",
                body: CreateWaitlistRequest(
                    machineId: machine.id,
                    desiredStartsAt: DateFormatting.isoString(from: waitStart),
                    desiredEndsAt: DateFormatting.isoString(from: waitEnd)
                ),
                baseURL: auth.serverURL,
                token: token
            )
            showWaitlistSheet = false
            feedbackMessage = "Đã đăng ký vào danh sách chờ thông báo."
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

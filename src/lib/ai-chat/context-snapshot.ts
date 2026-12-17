import type {
  EquipmentBriefing,
  ReadOnlyTaskItem,
  RoomsBriefing,
  ScheduleAndAccountBriefing,
  TasksBriefing,
} from "./readonly-queries";

/**
 * Compact, Vietnamese-labeled, size-bounded context sent to the LLM.
 * Explicit Vietnamese keys prevent 7B models from confusing clock time with PVCD credit hours,
 * mistranslating workflow statuses (e.g. "Review" -> "Chờ duyệt"), or mixing overdue tasks with due-soon tasks.
 */
export interface CompactTask {
  tieuDe: string;
  trangThai: string;
  hanChot: string;
  nguoiPhuTrach: string;
  biChanBoi?: string;
}

export interface CompactContextOptions {
  includeUnitTasks?: boolean;
  includeEvents?: boolean;
  includeBookings?: boolean;
  includeNotifications?: boolean;
  includePvcd?: boolean;
  targetDateLabel?: string; // e.g. "17/12"
}

export interface CompactContextSnapshot {
  ngayThamChieu: string;
  nguoiDung: { hoTen: string; vaiTro: string; donVi: string };
  khungThoiGianHoi?: { ngay: string; moTa: string; sucChuaToiThieu: number | null };
  tasks?: {
    summary: string;
    ketLuanSapDenHan: string;
    viecCuaBanSapDenHan48Gio: CompactTask[];
    viecCuaBanSapDenHan7Ngay?: CompactTask[];
    viecCuaBanDaQuaHan: CompactTask[];
    viecDangBiChan?: CompactTask[];
    viecDangChoDuyet?: CompactTask[];
    viecKhacTrongDonVi?: CompactTask[];
  };
  rooms?: {
    khungGio: string;
    ketLuanPhongTrong: string;
    tongSoPhong: number;
    soPhongTrong: number;
    danhSachPhongTrong: string[];
    phongKhopTen: Array<{
      tenPhong: string;
      sucChua: number;
      trongKhungGioNay: boolean;
      lichTrung: string[];
      khungGioTrongTrongNgay: string[];
    }>;
    mauPhongDangBan?: Array<{ tenPhong: string; lichTrung: string[] }>;
  };
  equipment?: {
    khungGio: string;
    tongQuan: string;
    nhomMayRanhTheoPhong: string[];
    danhSachMayRanhMau: Array<{ tenMay: string; viTri: string; daTapHuan: boolean }>;
    mayKhopTen: Array<{
      tenMay: string;
      viTri: string;
      ranhKhungGioNay: boolean;
      trangThai: string;
      lyDoBan: string | null;
      daTapHuan: boolean;
      khungGioTrongTrongNgay: string[];
    }>;
    mauMayDangBanHoacBaoTri?: Array<{ tenMay: string; lyDo: string }>;
  };
  lichHop?: {
    ngayDangHoi: string;
    cuocHopTrongNgayDangHoi: Array<{ tieuDe: string; gio: string; ngay: string; phong: string | null }>;
    cuocHop7NgayToi: Array<{ tieuDe: string; gio: string; ngay: string; phong: string | null }>;
  };
  lichDatMayCaNhan?: Array<{ tenMay: string; gio: string; ngay: string; trangThai: string }>;
  thongBaoChuaDoc?: {
    soLuongChuaDoc: number;
    moiNhat: string[];
  };
  gioChuanPVCD?: {
    tongGioTinChiDaDuyet: number;
    soMinhChungDaDuyet: number;
    soMinhChungChoDuyet: number;
    ketLuanChuan: string;
  };
}

const TASK_STATUS_VI: Record<string, string> = {
  Pending: "Cần làm",
  "In Progress": "Đang thực hiện",
  "External Review": "Chờ duyệt ngoài",
  Review: "Chờ duyệt",
  Done: "Hoàn thành",
};

export function translateTaskStatusVi(status: string): string {
  return TASK_STATUS_VI[status] || status;
}

function cut(text: string, max: number): string {
  const clean = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function formatOwnerSummary(item: ReadOnlyTaskItem): string {
  const owners = item.assigneeNames.length > 0 ? item.assigneeNames : item.groupNames;
  if (owners.length === 0) return cut(item.creatorName, 45);
  if (owners.length <= 2) return owners.join(", ");
  return `${owners.slice(0, 2).join(", ")} và ${owners.length - 2} người khác`;
}

function compactTask(item: ReadOnlyTaskItem): CompactTask {
  const task: CompactTask = {
    tieuDe: cut(item.title, 90),
    trangThai: translateTaskStatusVi(item.status),
    hanChot: item.dueLabel,
    nguoiPhuTrach: formatOwnerSummary(item),
  };
  if (item.blockedByTitles.length > 0) {
    task.biChanBoi = cut(item.blockedByTitles[0], 60);
  }
  return task;
}

function groupMachinesByLocation(
  machines: Array<{ name: string; location: string }>
): string[] {
  const byLoc = new Map<string, string[]>();
  for (const m of machines) {
    const normalizedLoc = (m.location || "Phòng thí nghiệm")
      .trim()
      .replace(/\s*-\s*/g, "-");
    const list = byLoc.get(normalizedLoc) || [];
    list.push(cut(m.name, 45));
    byLoc.set(normalizedLoc, list);
  }
  const sortedEntries = Array.from(byLoc.entries()).sort((a, b) => b[1].length - a[1].length);
  const top = sortedEntries.slice(0, 3).map(([loc, names]) => {
    const sample = names.slice(0, 2).join(", ");
    const extra = names.length > 2 ? ` và ${names.length - 2} máy khác` : "";
    return `Phòng ${loc} có ${names.length} máy rảnh (${sample}${extra})`;
  });
  if (sortedEntries.length > 3) {
    const restCount = sortedEntries.slice(3).reduce((acc, [, arr]) => acc + arr.length, 0);
    top.push(`Các phòng khác còn ${restCount} máy rảnh`);
  }
  return top;
}

export function buildCompactContextSnapshot(input: {
  nowLabel: string;
  todayShort?: string;
  user: { fullName: string; role: string; department: string };
  window: { date: string; label: string; minCapacity?: number };
  tasks: TasksBriefing | null;
  rooms: RoomsBriefing | null;
  equipment: EquipmentBriefing | null;
  account: ScheduleAndAccountBriefing | null;
  options?: CompactContextOptions;
}): CompactContextSnapshot {
  const opts = input.options || {};
  // Strip raw HH:MM clock prefix when only non-time queries (like PVCD) run, avoiding "giờ đồng hồ" vs "giờ chuẩn PVCD" confusion
  const datePartMatch = input.nowLabel.match(/ngày\s+(\d{2}\/\d{2})/i);
  const cleanDateRef = input.todayShort || (datePartMatch ? datePartMatch[1] : input.window.date);

  const snapshot: CompactContextSnapshot = {
    ngayThamChieu: cleanDateRef,
    nguoiDung: {
      hoTen: input.user.fullName,
      vaiTro: input.user.role,
      donVi: input.user.department,
    },
  };

  if (input.rooms || input.equipment || opts.includeEvents) {
    snapshot.khungThoiGianHoi = {
      ngay: input.window.date,
      moTa: input.window.label,
      sucChuaToiThieu: input.window.minCapacity ?? null,
    };
  }

  if (input.tasks) {
    const t = input.tasks;
    const includeUnit = Boolean(opts.includeUnitTasks);
    const myDue48 = t.dueWithin48h.filter((i) => i.isMine);
    const myDue7d = t.dueWithin7d.filter((i) => i.isMine);
    const myOverdue = t.overdue.filter((i) => i.isMine);

    const mineLine = `Việc của riêng bạn: ${t.mine.open} việc đang mở, trong đó ${t.mine.overdue} việc đã quá hạn và ${t.mine.dueWithin48h} việc sắp đến hạn trong 48 giờ tới.`;
    const scopeLine = t.hasWiderScope
      ? ` Trong phạm vi ${t.scopeLabel}: tổng cộng ${t.scope.open} việc đang mở, trong đó ${t.scope.overdue} việc đã quá hạn và ${t.scope.dueWithin48h} việc sắp đến hạn trong 48 giờ.`
      : "";

    const totalMyDueSoon = myDue48.length + myDue7d.length;
    const ketLuanSapDenHan =
      totalMyDueSoon === 0
        ? myOverdue.length > 0
          ? `Bạn KHÔNG có công việc nào sắp đến hạn trong 7 ngày tới (0 việc). Tuy nhiên bạn đang có ${t.mine.overdue} việc ĐÃ QUÁ HẠN từ trước (nằm ở danh sách viecCuaBanDaQuaHan, không được gọi các việc quá hạn đó là việc sắp đến hạn).`
          : "Bạn không có công việc nào sắp đến hạn trong 7 ngày tới và cũng không có việc quá hạn."
        : `Bạn có ${myDue48.length} việc sắp đến hạn trong 48 giờ tới và ${myDue7d.length} việc đến hạn trong 7 ngày tới.`;

    const unitExtras = includeUnit
      ? [...t.overdue.filter((i) => !i.isMine), ...t.dueWithin48h.filter((i) => !i.isMine)].slice(0, 5).map(compactTask)
      : undefined;

    snapshot.tasks = {
      summary: `${mineLine}${scopeLine}`,
      ketLuanSapDenHan,
      viecCuaBanSapDenHan48Gio: myDue48.slice(0, 5).map(compactTask),
      viecCuaBanSapDenHan7Ngay: myDue7d.slice(0, 4).map(compactTask),
      viecCuaBanDaQuaHan: myOverdue.slice(0, 5).map(compactTask),
      viecDangBiChan: t.blocked.filter((i) => includeUnit || i.isMine).slice(0, 3).map(compactTask),
      viecDangChoDuyet: t.inReview.filter((i) => includeUnit || i.isMine).slice(0, 3).map(compactTask),
      ...(unitExtras && unitExtras.length > 0 ? { viecKhacTrongDonVi: unitExtras } : {}),
    };
  }

  if (input.rooms) {
    const r = input.rooms;
    const topFree = r.freeRooms
      .slice(0, 4)
      .map((room) => `${room.name} (${room.capacity} chỗ${room.requiresApproval ? ", cần duyệt" : ""})`);
    if (r.freeRooms.length > 4) {
      topFree.push(`và ${r.freeRooms.length - 4} phòng trống khác`);
    }
    snapshot.rooms = {
      khungGio: r.windowLabel,
      ketLuanPhongTrong:
        r.freeRooms.length > 0
          ? `Có tổng cộng ${r.freeRooms.length} phòng họp đang trống vào khung ${r.windowLabel}.`
          : `Không có phòng họp nào trống vào khung ${r.windowLabel}.`,
      tongSoPhong: r.totalRooms,
      soPhongTrong: r.freeRooms.length,
      danhSachPhongTrong: topFree,
      phongKhopTen: r.matchedRooms.slice(0, 3).map((room) => ({
        tenPhong: room.name,
        sucChua: room.capacity,
        trongKhungGioNay: room.isFreeInWindow,
        lichTrung: room.conflictsInWindow.slice(0, 3).map((c) => `${c.timeRange} ${cut(c.title, 40)}`),
        khungGioTrongTrongNgay: room.freeSlotsToday.slice(0, 5).map((s) => s.label),
      })),
      mauPhongDangBan: r.busyRooms.slice(0, 4).map((room) => ({
        tenPhong: room.name,
        lichTrung: room.conflictsInWindow.slice(0, 2).map((c) => c.timeRange),
      })),
    };
  }

  if (input.equipment) {
    const e = input.equipment;
    snapshot.equipment = {
      khungGio: e.windowLabel,
      tongQuan: `Có ${e.availableMachines.length} trên tổng số ${e.totalMachines} thiết bị thí nghiệm đang rảnh vào khung ${e.windowLabel}.`,
      nhomMayRanhTheoPhong: groupMachinesByLocation(e.availableMachines),
      danhSachMayRanhMau:
        e.matchedMachines.length > 0
          ? []
          : e.availableMachines.slice(0, 3).map((m) => ({
              tenMay: cut(m.name, 55),
              viTri: cut(m.location, 35),
              daTapHuan: m.hasUserTraining,
            })),
      mayKhopTen: e.matchedMachines.slice(0, 3).map((m) => ({
        tenMay: cut(m.name, 55),
        viTri: cut(m.location, 35),
        ranhKhungGioNay: m.isFreeInWindow,
        trangThai: m.dynamicLabel,
        lyDoBan: m.conflictReason,
        daTapHuan: m.hasUserTraining,
        khungGioTrongTrongNgay: m.freeSlotsToday.slice(0, 5).map((s) => s.label),
      })),
      mauMayDangBanHoacBaoTri: e.busyOrDownMachines.slice(0, 4).map((m) => ({
        tenMay: cut(m.name, 55),
        lyDo: m.conflictReason || m.dynamicLabel,
      })),
    };
  }

  if (input.account) {
    const a = input.account;
    const wantEvents = opts.includeEvents ?? true;
    const wantBookings = opts.includeBookings ?? true;
    const wantNotifications = opts.includeNotifications ?? true;
    const wantPvcd = opts.includePvcd ?? true;
    const targetDayShort = opts.targetDateLabel || cleanDateRef;

    if (wantEvents) {
      const mapped = a.upcomingEvents.slice(0, 6).map((ev) => ({
        tieuDe: cut(ev.title, 70),
        gio: ev.timeRange,
        ngay: ev.dateLabel,
        phong: ev.roomName,
      }));
      snapshot.lichHop = {
        ngayDangHoi: targetDayShort,
        cuocHopTrongNgayDangHoi: mapped.filter((ev) => ev.ngay === targetDayShort),
        cuocHop7NgayToi: mapped,
      };
    }

    if (wantBookings && a.upcomingBookings.length > 0) {
      snapshot.lichDatMayCaNhan = a.upcomingBookings.slice(0, 4).map((b) => ({
        tenMay: cut(b.machineName, 60),
        gio: b.timeRange,
        ngay: b.dateLabel,
        trangThai: b.status === "active" ? "Đang sử dụng" : "Đã đặt lịch",
      }));
    }

    if (wantNotifications) {
      snapshot.thongBaoChuaDoc = {
        soLuongChuaDoc: a.unreadNotificationCount,
        moiNhat: a.unreadNotifications.slice(0, 3).map((n) => cut(n.content, 110)),
      };
    }

    if (wantPvcd) {
      snapshot.gioChuanPVCD = {
        tongGioTinChiDaDuyet: a.pvcSummary.approvedHours,
        soMinhChungDaDuyet: a.pvcSummary.approvedCount,
        soMinhChungChoDuyet: a.pvcSummary.pendingCount,
        ketLuanChuan: `Hiện tại bạn đã tích lũy được ${a.pvcSummary.approvedHours} giờ chuẩn PVCD đã duyệt (${a.pvcSummary.approvedCount} hoạt động đã duyệt, ${a.pvcSummary.pendingCount} hoạt động đang chờ duyệt).`,
      };
    }
  }

  return snapshot;
}

type Reducer = (s: CompactContextSnapshot) => void;

// Ordered from least to most important information to drop when fitting small model context.
const REDUCERS: Reducer[] = [
  (s) => { if (s.tasks) delete s.tasks.viecDangChoDuyet; },
  (s) => { if (s.rooms) delete s.rooms.mauPhongDangBan; },
  (s) => { if (s.equipment) delete s.equipment.mauMayDangBanHoacBaoTri; },
  (s) => { if (s.tasks) delete s.tasks.viecCuaBanSapDenHan7Ngay; },
  (s) => {
    if (s.lichHop) s.lichHop.cuocHop7NgayToi = s.lichHop.cuocHop7NgayToi.slice(0, 3);
    if (s.lichDatMayCaNhan) s.lichDatMayCaNhan = s.lichDatMayCaNhan.slice(0, 2);
    if (s.thongBaoChuaDoc) s.thongBaoChuaDoc.moiNhat = s.thongBaoChuaDoc.moiNhat.slice(0, 1);
  },
  (s) => {
    if (s.rooms) s.rooms.danhSachPhongTrong = s.rooms.danhSachPhongTrong.slice(0, 5);
    if (s.equipment) s.equipment.danhSachMayRanhMau = s.equipment.danhSachMayRanhMau.slice(0, 3);
  },
  (s) => { if (s.tasks) delete s.tasks.viecDangBiChan; },
  (s) => {
    if (s.tasks) {
      s.tasks.viecCuaBanDaQuaHan = s.tasks.viecCuaBanDaQuaHan.slice(0, 3);
      s.tasks.viecCuaBanSapDenHan48Gio = s.tasks.viecCuaBanSapDenHan48Gio.slice(0, 3);
      if (s.tasks.viecKhacTrongDonVi) s.tasks.viecKhacTrongDonVi = s.tasks.viecKhacTrongDonVi.slice(0, 3);
    }
  },
  (s) => {
    if (s.rooms) s.rooms.phongKhopTen = s.rooms.phongKhopTen.slice(0, 1);
    if (s.equipment) s.equipment.mayKhopTen = s.equipment.mayKhopTen.slice(0, 1);
  },
];

export function fitSnapshotToBudget(
  snapshot: CompactContextSnapshot,
  maxChars: number
): { snapshot: CompactContextSnapshot; json: string; trimmed: boolean } {
  const working: CompactContextSnapshot = JSON.parse(JSON.stringify(snapshot));
  let json = JSON.stringify(working);
  let trimmed = false;
  for (const reduce of REDUCERS) {
    if (json.length <= maxChars) break;
    reduce(working);
    json = JSON.stringify(working);
    trimmed = true;
  }
  return { snapshot: working, json, trimmed };
}

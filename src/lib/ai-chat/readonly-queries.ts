import { getEffectiveRole, getManagedOrgUnitIds, getMentionableOrgUnitIds, isCurrentAdmin } from "@/lib/authz";
import { machineStatusSummary } from "@/lib/machine-status";
import { prisma } from "@/lib/prisma";
import { findConflicts, generatePostBookingBuffer, hasValidTraining, type Interval } from "@/lib/scheduling";
import { readAppData } from "@/lib/store";
import type { BookingBuffer } from "@/lib/types";
import { formatViDateShort, formatViTimeHHMM, fuzzyMatchScore, stripDiacritics } from "./vietnam-date-parser";

async function loadLabDataReadOnly() {
  const data = await readAppData();
  const buffers = data.bookings
    .filter((booking) => booking.status !== "canceled")
    .map((booking) => {
      const machine = data.machines.find((candidate) => candidate.id === booking.machineId);
      return machine ? generatePostBookingBuffer(booking, machine) : undefined;
    })
    .filter((buffer): buffer is BookingBuffer => Boolean(buffer));
  return { ...data, buffers };
}

export interface ReadOnlyTaskItem {
  id: string;
  title: string;
  status: string;
  priority: string;
  dueDateIso: string | null;
  dueLabel: string;
  isOverdue: boolean;
  isDueSoon48h: boolean;
  isBlocked: boolean;
  assigneeNames: string[];
  groupNames: string[];
  creatorName: string;
  blockedByTitles: string[];
  /** True when the current user created the task or is a direct assignee. */
  isMine: boolean;
}

export interface TaskCounts {
  open: number;
  overdue: number;
  dueWithin48h: number;
}

export interface TasksBriefing {
  /** Exact counts for tasks the user created or is directly assigned to. */
  mine: TaskCounts;
  /** Exact counts for everything the user is allowed to see (unit / managed units / whole system for Admin). */
  scope: TaskCounts;
  /** Human readable Vietnamese label of the wider visibility scope. */
  scopeLabel: string;
  /** True when the user can see more open tasks than their own (Leader / Admin / shared unit tasks). */
  hasWiderScope: boolean;
  overdue: ReadOnlyTaskItem[];
  dueWithin48h: ReadOnlyTaskItem[];
  dueWithin7d: ReadOnlyTaskItem[];
  blocked: ReadOnlyTaskItem[];
  inReview: ReadOnlyTaskItem[];
  otherOpen: ReadOnlyTaskItem[];
}

export interface FreeSlotSummary {
  startsAtIso: string;
  endsAtIso: string;
  label: string;
}

export interface RoomAvailabilityItem {
  id: string;
  name: string;
  capacity: number;
  isFreeInWindow: boolean;
  requiresApproval: boolean;
  conflictsInWindow: Array<{ title: string; timeRange: string }>;
  freeSlotsToday: FreeSlotSummary[];
  matchScore: number;
}

export interface RoomsBriefing {
  windowLabel: string;
  totalRooms: number;
  freeRooms: RoomAvailabilityItem[];
  busyRooms: RoomAvailabilityItem[];
  matchedRooms: RoomAvailabilityItem[];
}

export interface MachineAvailabilityItem {
  id: string;
  name: string;
  type: string;
  location: string;
  status: string;
  dynamicLabel: string;
  isOperational: boolean;
  isFreeInWindow: boolean;
  hasUserTraining: boolean;
  freeSlotsToday: FreeSlotSummary[];
  conflictReason: string | null;
  matchScore: number;
}

export interface EquipmentBriefing {
  windowLabel: string;
  totalMachines: number;
  availableMachines: MachineAvailabilityItem[];
  busyOrDownMachines: MachineAvailabilityItem[];
  matchedMachines: MachineAvailabilityItem[];
}

export interface ScheduleAndAccountBriefing {
  upcomingEvents: Array<{
    id: string;
    title: string;
    timeRange: string;
    dateLabel: string;
    roomName: string | null;
    organizerName: string;
  }>;
  upcomingBookings: Array<{
    id: string;
    machineName: string;
    location: string;
    timeRange: string;
    dateLabel: string;
    status: string;
  }>;
  unreadNotificationCount: number;
  unreadNotifications: Array<{ id: string; content: string; type: string; createdAtLabel: string }>;
  pvcSummary: {
    approvedHours: number;
    approvedCount: number;
    pendingCount: number;
  };
}

function mergeBusyIntervals(intervals: Array<{ start: number; end: number }>): Array<{ start: number; end: number }> {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const merged: Array<{ start: number; end: number }> = [sorted[0]];
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

function computeFreeSlotsForDay(
  dateStr: string,
  dayStartHour: number,
  dayEndHour: number,
  busyIntervals: Array<{ start: number; end: number }>
): FreeSlotSummary[] {
  const winStart = new Date(`${dateStr}T${String(dayStartHour).padStart(2, "0")}:00:00+07:00`).getTime();
  const winEnd = new Date(`${dateStr}T${String(dayEndHour).padStart(2, "0")}:00:00+07:00`).getTime();
  const clamped = busyIntervals
    .map((b) => ({ start: Math.max(winStart, b.start), end: Math.min(winEnd, b.end) }))
    .filter((b) => b.end > b.start);
  const merged = mergeBusyIntervals(clamped);

  const slots: FreeSlotSummary[] = [];
  let cursor = winStart;
  for (const busy of merged) {
    if (busy.start - cursor >= 30 * 60_000) {
      const s = new Date(cursor);
      const e = new Date(busy.start);
      slots.push({
        startsAtIso: s.toISOString(),
        endsAtIso: e.toISOString(),
        label: `${formatViTimeHHMM(s)}–${formatViTimeHHMM(e)}`,
      });
    }
    cursor = Math.max(cursor, busy.end);
  }
  if (winEnd - cursor >= 30 * 60_000) {
    const s = new Date(cursor);
    const e = new Date(winEnd);
    slots.push({
      startsAtIso: s.toISOString(),
      endsAtIso: e.toISOString(),
      label: `${formatViTimeHHMM(s)}–${formatViTimeHHMM(e)}`,
    });
  }
  return slots;
}

export async function getVocabularyForUser(userId: string): Promise<string[]> {
  const [rooms, dash, currentUser, mentionableOrgIds] = await Promise.all([
    prisma.room.findMany({ select: { name: true }, orderBy: { name: "asc" }, take: 40 }),
    loadLabDataReadOnly(),
    prisma.user.findUnique({ where: { id: userId }, select: { orgUnitId: true } }),
    getMentionableOrgUnitIds(userId),
  ]);

  const orgScopeIds = Array.from(
    new Set([currentUser?.orgUnitId, ...mentionableOrgIds].filter((id): id is string => Boolean(id)))
  );
  const colleagues = orgScopeIds.length
    ? await prisma.user.findMany({
        where: { disabled: false, orgUnitId: { in: orgScopeIds } },
        select: { name: true },
        take: 40,
      })
    : [];

  const terms = new Set<string>([
    "UTT-Smart",
    "công việc sắp đến hạn",
    "công việc quá hạn",
    "phòng họp trống",
    "thiết bị thí nghiệm",
    "khung giờ trống",
    "giờ chuẩn PVCD",
    "lịch họp hôm nay",
  ]);

  for (const r of rooms) {
    if (r.name) terms.add(r.name);
  }
  for (const m of dash.machines.slice(0, 45)) {
    if (m.name) terms.add(m.name);
    if (m.type) terms.add(m.type);
    if (m.location) terms.add(m.location);
  }
  for (const u of colleagues) {
    if (u.name) terms.add(u.name);
  }

  return Array.from(terms).slice(0, 150);
}

export async function getTasksBriefingForUser(userId: string, now = new Date()): Promise<TasksBriefing> {
  const [role, currentUser, managedGroupIds] = await Promise.all([
    getEffectiveRole(userId),
    prisma.user.findUnique({ where: { id: userId }, select: { orgUnitId: true } }),
    getManagedOrgUnitIds(userId),
  ]);

  const myGroupId = currentUser?.orgUnitId;
  const mineCondition: Record<string, unknown>[] = [
    { creatorId: userId },
    { assignees: { some: { id: userId } } },
  ];
  const accessCondition: Record<string, unknown>[] = [...mineCondition];

  const publicGroupConditions: Record<string, unknown>[] = [];
  if (myGroupId) {
    publicGroupConditions.push({ assigneeGroups: { some: { id: myGroupId } } });
  }
  if (managedGroupIds.length > 0) {
    publicGroupConditions.push({ assigneeGroups: { some: { id: { in: managedGroupIds } } } });
  }

  if (role === "Admin") {
    accessCondition.push({ isPrivate: false });
  } else if (publicGroupConditions.length > 0) {
    accessCondition.push({
      AND: [{ isPrivate: false }, { OR: publicGroupConditions }],
    });
  }

  const nowMs = now.getTime();
  const ms48h = 48 * 3_600_000;
  const ms7d = 7 * 24 * 3_600_000;
  const in48h = new Date(nowMs + ms48h);

  const openBase = { isArchived: false, deletedAt: null, status: { not: "Done" } };
  const mineWhere = { ...openBase, OR: mineCondition };
  const scopeWhere = { ...openBase, OR: accessCondition };
  const overdueFilter = { dueDate: { lt: now } };
  const due48hFilter = { dueDate: { gte: now, lte: in48h } };

  const taskInclude = {
    assignees: { select: { id: true, name: true } },
    assigneeGroups: { select: { id: true, name: true } },
    creator: { select: { id: true, name: true } },
    blockedBy: { where: { deletedAt: null }, select: { title: true, status: true } },
  } as const;

  // Exact counts (no artificial cap), plus two bounded item lists: the user's own tasks first,
  // then the wider visible scope, so the briefing never mixes "my tasks" with "system tasks".
  const [
    mineOpen,
    mineOverdue,
    mineDue48h,
    scopeOpen,
    scopeOverdue,
    scopeDue48h,
    myRawTasks,
    scopeRawTasks,
  ] = await Promise.all([
    prisma.task.count({ where: mineWhere }),
    prisma.task.count({ where: { ...mineWhere, ...overdueFilter } }),
    prisma.task.count({ where: { ...mineWhere, ...due48hFilter } }),
    prisma.task.count({ where: scopeWhere }),
    prisma.task.count({ where: { ...scopeWhere, ...overdueFilter } }),
    prisma.task.count({ where: { ...scopeWhere, ...due48hFilter } }),
    prisma.task.findMany({
      where: mineWhere,
      take: 80,
      orderBy: [{ dueDate: "asc" }, { updatedAt: "desc" }],
      include: taskInclude,
    }),
    prisma.task.findMany({
      where: scopeWhere,
      take: 80,
      orderBy: [{ dueDate: "asc" }, { updatedAt: "desc" }],
      include: taskInclude,
    }),
  ]);

  const seen = new Set<string>();
  const rawTasks = [...myRawTasks, ...scopeRawTasks].filter((t) => {
    if (seen.has(t.id)) return false;
    seen.add(t.id);
    return true;
  });

  const items: ReadOnlyTaskItem[] = [];
  for (const t of rawTasks) {
    const isDirectMember = t.creatorId === userId || t.assignees.some((a) => a.id === userId);
    if (t.isPrivate && !isDirectMember) {
      continue;
    }

    const dueMs = t.dueDate ? t.dueDate.getTime() : null;
    const isOverdue = dueMs !== null && dueMs < nowMs;
    const isDueSoon48h = dueMs !== null && dueMs >= nowMs && dueMs <= nowMs + ms48h;
    const dueLabel = t.dueDate
      ? `${formatViTimeHHMM(t.dueDate)} ngày ${formatViDateShort(t.dueDate)}`
      : "Chưa đặt hạn";

    items.push({
      id: t.id,
      title: t.title,
      status: t.status,
      priority: t.priority,
      dueDateIso: t.dueDate ? t.dueDate.toISOString() : null,
      dueLabel,
      isOverdue,
      isDueSoon48h,
      isBlocked: t.isBlocked || t.blockedBy.some((b) => b.status !== "Done"),
      assigneeNames: t.assignees.map((a) => a.name).filter((n): n is string => Boolean(n)),
      groupNames: t.assigneeGroups.map((g) => g.name),
      creatorName: t.creator?.name || "Hệ thống",
      blockedByTitles: t.blockedBy.filter((b) => b.status !== "Done").map((b) => b.title),
      isMine: isDirectMember,
    });
  }

  // Own tasks first, then by due date (nulls last)
  items.sort((a, b) => {
    if (a.isMine !== b.isMine) return a.isMine ? -1 : 1;
    const da = a.dueDateIso ? new Date(a.dueDateIso).getTime() : Number.POSITIVE_INFINITY;
    const db = b.dueDateIso ? new Date(b.dueDateIso).getTime() : Number.POSITIVE_INFINITY;
    return da - db;
  });

  const scopeLabel =
    role === "Admin"
      ? "toàn hệ thống"
      : managedGroupIds.length > 0
      ? "các đơn vị bạn quản lý"
      : "đơn vị của bạn";

  const overdue = items.filter((i) => i.isOverdue);
  const dueWithin48h = items.filter((i) => i.isDueSoon48h);
  const dueWithin7d = items.filter((i) => {
    if (!i.dueDateIso) return false;
    const d = new Date(i.dueDateIso).getTime();
    return d > nowMs + ms48h && d <= nowMs + ms7d;
  });
  const blocked = items.filter((i) => i.isBlocked);
  const inReview = items.filter((i) => i.status === "Review" || i.status === "External Review");
  const categorizedIds = new Set([...overdue, ...dueWithin48h, ...dueWithin7d, ...blocked].map((x) => x.id));
  const otherOpen = items.filter((i) => !categorizedIds.has(i.id));

  return {
    mine: { open: mineOpen, overdue: mineOverdue, dueWithin48h: mineDue48h },
    scope: { open: scopeOpen, overdue: scopeOverdue, dueWithin48h: scopeDue48h },
    scopeLabel,
    hasWiderScope: scopeOpen > mineOpen,
    overdue,
    dueWithin48h,
    dueWithin7d,
    blocked,
    inReview,
    otherOpen,
  };
}

export async function getFreeRoomsBriefing(params: {
  userId: string;
  startsAt: Date;
  endsAt: Date;
  dateStr: string;
  windowLabel: string;
  minCapacity?: number;
  question: string;
}): Promise<RoomsBriefing> {
  const dayStart = new Date(`${params.dateStr}T00:00:00+07:00`);
  const dayEnd = new Date(`${params.dateStr}T23:59:59+07:00`);

  const [rooms, dayEvents, admin] = await Promise.all([
    prisma.room.findMany({ orderBy: [{ capacity: "asc" }, { name: "asc" }] }),
    prisma.event.findMany({
      where: {
        roomId: { not: null },
        approvalStatus: "APPROVED",
        startTime: { lt: dayEnd },
        endTime: { gt: dayStart },
      },
      orderBy: { startTime: "asc" },
    }),
    isCurrentAdmin(params.userId),
  ]);

  const winStartMs = params.startsAt.getTime();
  const winEndMs = params.endsAt.getTime();

  const evaluated: RoomAvailabilityItem[] = rooms.map((room) => {
    const roomEvents = dayEvents.filter((ev) => ev.roomId === room.id);
    const busyInWin = roomEvents.filter(
      (ev) => ev.startTime.getTime() < winEndMs && ev.endTime.getTime() > winStartMs
    );
    const freeSlotsToday = computeFreeSlotsForDay(
      params.dateStr,
      7,
      18,
      roomEvents.map((ev) => ({ start: ev.startTime.getTime(), end: ev.endTime.getTime() }))
    );

    const score = fuzzyMatchScore(room.name, params.question);
    return {
      id: room.id,
      name: room.name,
      capacity: room.capacity,
      isFreeInWindow: busyInWin.length === 0,
      requiresApproval: Boolean(room.approverId),
      conflictsInWindow: busyInWin.map((ev) => {
        const canSeeTitle = !ev.isPrivate || ev.organizerId === params.userId || admin;
        return {
          title: canSeeTitle ? ev.title : "Cuộc họp riêng tư",
          timeRange: `${formatViTimeHHMM(ev.startTime)}–${formatViTimeHHMM(ev.endTime)}`,
        };
      }),
      freeSlotsToday,
      matchScore: score,
    };
  });

  const capacityFiltered = params.minCapacity
    ? evaluated.filter((r) => r.capacity >= params.minCapacity!)
    : evaluated;

  const matchedRooms = evaluated.filter((r) => r.matchScore >= 60).sort((a, b) => b.matchScore - a.matchScore);

  return {
    windowLabel: params.windowLabel,
    totalRooms: rooms.length,
    freeRooms: capacityFiltered.filter((r) => r.isFreeInWindow),
    busyRooms: capacityFiltered.filter((r) => !r.isFreeInWindow),
    matchedRooms,
  };
}

export async function getAvailableEquipmentBriefing(params: {
  userId: string;
  startsAt: Date;
  endsAt: Date;
  dateStr: string;
  windowLabel: string;
  question: string;
  now?: Date;
}): Promise<EquipmentBriefing> {
  const now = params.now ?? new Date();
  const dash = await loadLabDataReadOnly();
  const dayStartMs = new Date(`${params.dateStr}T00:00:00+07:00`).getTime();
  const dayEndMs = new Date(`${params.dateStr}T23:59:59+07:00`).getTime();

  const reqInterval: Interval = {
    startsAt: params.startsAt.toISOString(),
    endsAt: params.endsAt.toISOString(),
  };

  const items: MachineAvailabilityItem[] = dash.machines.map((machine) => {
    const statusInfo = machineStatusSummary(machine, dash.bookings, now, "vi");
    const isOperational = machine.status !== "offline" && machine.status !== "maintenance_pending";
    const conflicts = findConflicts({ ...reqInterval, machineId: machine.id }, dash.bookings, dash.buffers, now);
    const isFreeInWindow = isOperational && !conflicts.hasConflict;

    // Collect busy intervals for this machine on target date (bookings + post-booking buffers)
    const busyIntervals: Array<{ start: number; end: number }> = [];
    for (const b of dash.bookings) {
      if (b.machineId !== machine.id) continue;
      if (b.status !== "scheduled" && b.status !== "active") continue;
      const s = new Date(b.startsAt).getTime();
      const e = new Date(b.endsAt).getTime();
      if (s < dayEndMs && e > dayStartMs) {
        busyIntervals.push({ start: s, end: e });
      }
    }
    for (const buf of dash.buffers) {
      if (buf.machineId !== machine.id) continue;
      const s = new Date(buf.startsAt).getTime();
      const e = new Date(buf.endsAt).getTime();
      if (s < dayEndMs && e > dayStartMs) {
        busyIntervals.push({ start: s, end: e });
      }
    }

    const freeSlotsToday = isOperational
      ? computeFreeSlotsForDay(params.dateStr, 7, 20, busyIntervals)
      : [];

    let conflictReason: string | null = null;
    if (!isOperational) {
      conflictReason = statusInfo.label;
    } else if (conflicts.bookingConflicts.length > 0) {
      const c = conflicts.bookingConflicts[0];
      conflictReason = `Đã có lịch ${formatViTimeHHMM(new Date(c.startsAt))}–${formatViTimeHHMM(new Date(c.endsAt))}`;
    } else if (conflicts.bufferConflicts.length > 0) {
      conflictReason = "Đang trong thời gian vệ sinh/hồi máy giữa ca";
    }

    const nameScore = fuzzyMatchScore(machine.name, params.question);
    const typeScore = fuzzyMatchScore(machine.type, params.question);
    const locScore = fuzzyMatchScore(machine.location, params.question);
    const matchScore = Math.max(nameScore, typeScore, locScore);

    return {
      id: machine.id,
      name: machine.name,
      type: machine.type,
      location: machine.location,
      status: machine.status,
      dynamicLabel: statusInfo.label,
      isOperational,
      isFreeInWindow,
      hasUserTraining: hasValidTraining(params.userId, machine, dash.trainingRecords, now),
      freeSlotsToday,
      conflictReason,
      matchScore,
    };
  });

  const matchedMachines = items.filter((m) => m.matchScore >= 55).sort((a, b) => b.matchScore - a.matchScore);

  return {
    windowLabel: params.windowLabel,
    totalMachines: items.length,
    availableMachines: items.filter((m) => m.isFreeInWindow),
    busyOrDownMachines: items.filter((m) => !m.isFreeInWindow),
    matchedMachines,
  };
}

export interface AccountQueryOptions {
  includeEvents?: boolean;
  includeBookings?: boolean;
  includeNotifications?: boolean;
  includePvcd?: boolean;
}

export async function getPersonalScheduleAndAccountSummary(
  userId: string,
  targetStartsAt: Date,
  now = new Date(),
  options: AccountQueryOptions = {}
): Promise<ScheduleAndAccountBriefing> {
  const wantEvents = options.includeEvents ?? true;
  const wantBookings = options.includeBookings ?? true;
  const wantNotifications = options.includeNotifications ?? true;
  const wantPvcd = options.includePvcd ?? true;

  const userRecord = wantEvents
    ? await prisma.user.findUnique({
        where: { id: userId },
        select: { orgUnitId: true },
      })
    : null;

  const horizonStart = new Date(Math.min(now.getTime(), targetStartsAt.getTime()) - 60 * 60_000);
  const horizonEnd = new Date(Math.max(now.getTime(), targetStartsAt.getTime()) + 7 * 24 * 3_600_000);

  const eventScope: Record<string, unknown>[] = [
    { organizerId: userId },
    { attendees: { some: { id: userId } } },
  ];
  if (userRecord?.orgUnitId) {
    eventScope.push({ attendeeGroups: { some: { id: userRecord.orgUnitId } } });
  }

  const [events, dash, unreadCount, unreadItems, pvcApprovedAgg, pvcPendingCount] = await Promise.all([
    wantEvents
      ? prisma.event.findMany({
          where: {
            OR: eventScope,
            endTime: { gt: horizonStart },
            startTime: { lt: horizonEnd },
          },
          orderBy: { startTime: "asc" },
          take: 20,
          include: {
            room: { select: { name: true } },
            organizer: { select: { name: true } },
          },
        })
      : Promise.resolve([]),
    wantBookings ? loadLabDataReadOnly() : Promise.resolve(null),
    wantNotifications ? prisma.notification.count({ where: { userId, isRead: false } }) : Promise.resolve(0),
    wantNotifications
      ? prisma.notification.findMany({
          where: { userId, isRead: false },
          orderBy: { createdAt: "desc" },
          take: 5,
        })
      : Promise.resolve([]),
    wantPvcd
      ? prisma.pvcActivity.aggregate({
          where: { submittedById: userId, status: "approved" },
          _sum: { creditHours: true },
          _count: { id: true },
        })
      : Promise.resolve({ _sum: { creditHours: 0 }, _count: { id: 0 } }),
    wantPvcd
      ? prisma.pvcActivity.count({
          where: { submittedById: userId, status: "pending" },
        })
      : Promise.resolve(0),
  ]);

  const machineMap = new Map((dash?.machines || []).map((m) => [m.id, m]));
  const upcomingBookings = (dash?.bookings || [])
    .filter(
      (b) =>
        b.userId === userId &&
        (b.status === "scheduled" || b.status === "active") &&
        new Date(b.endsAt).getTime() >= horizonStart.getTime()
    )
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime())
    .slice(0, 12)
    .map((b) => {
      const m = machineMap.get(b.machineId);
      const s = new Date(b.startsAt);
      const e = new Date(b.endsAt);
      return {
        id: b.id,
        machineName: m?.name || "Thiết bị phòng lab",
        location: m?.location || "",
        timeRange: `${formatViTimeHHMM(s)}–${formatViTimeHHMM(e)}`,
        dateLabel: formatViDateShort(s),
        status: b.status,
      };
    });

  return {
    upcomingEvents: events.map((ev) => ({
      id: ev.id,
      title: ev.title,
      timeRange: `${formatViTimeHHMM(ev.startTime)}–${formatViTimeHHMM(ev.endTime)}`,
      dateLabel: formatViDateShort(ev.startTime),
      roomName: ev.room?.name || null,
      organizerName: ev.organizer?.name || "Ban tổ chức",
    })),
    upcomingBookings,
    unreadNotificationCount: unreadCount,
    unreadNotifications: unreadItems.map((n) => ({
      id: n.id,
      content: stripDiacritics(n.content).length > 0 ? n.content : "",
      type: n.type,
      createdAtLabel: `${formatViTimeHHMM(n.createdAt)} ${formatViDateShort(n.createdAt)}`,
    })),
    pvcSummary: {
      approvedHours: Number((pvcApprovedAgg._sum.creditHours ?? 0).toFixed(1)),
      approvedCount: pvcApprovedAgg._count.id,
      pendingCount: pvcPendingCount,
    },
  };
}

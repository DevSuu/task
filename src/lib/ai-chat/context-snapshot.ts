import type {
  EquipmentBriefing,
  ReadOnlyTaskItem,
  RoomsBriefing,
  ScheduleAndAccountBriefing,
  TasksBriefing,
} from "./readonly-queries";

/**
 * Compact, size-bounded context sent to the LLM.
 * Small local models (e.g. qwen2.5:7b on Ollama with a 4k context) silently drop the beginning of
 * prompts that are too long, which would remove the system rules. So we keep only the fields the
 * model needs and trim lists until the JSON fits the configured character budget.
 */
export interface CompactTask {
  title: string;
  status: string;
  due: string;
  owner: string;
  mine: boolean;
  blockedBy?: string;
}

export interface CompactContextSnapshot {
  now: string;
  user: { fullName: string; role: string; department: string };
  requestedWindow: { date: string; label: string; minCapacity: number | null };
  tasks?: {
    summary: string;
    overdue: CompactTask[];
    dueWithin48h: CompactTask[];
    dueWithin7d?: CompactTask[];
    blocked?: CompactTask[];
    inReview?: CompactTask[];
  };
  rooms?: {
    window: string;
    totalRooms: number;
    freeCount: number;
    free: string[];
    matched: Array<{ name: string; capacity: number; freeInWindow: boolean; conflicts: string[]; freeSlotsToday: string[] }>;
    busySample?: Array<{ name: string; conflicts: string[] }>;
  };
  equipment?: {
    window: string;
    totalMachines: number;
    availableCount: number;
    available: Array<{ name: string; location: string; trained: boolean }>;
    matched: Array<{
      name: string;
      location: string;
      freeInWindow: boolean;
      status: string;
      reason: string | null;
      trained: boolean;
      freeSlotsToday: string[];
    }>;
    busySample?: Array<{ name: string; reason: string }>;
  };
  account?: {
    events: Array<{ title: string; time: string; date: string; room: string | null }>;
    bookings: Array<{ machine: string; time: string; date: string; status: string }>;
    unreadNotifications: number;
    latestNotifications: string[];
    pvc: ScheduleAndAccountBriefing["pvcSummary"];
  };
}

function cut(text: string, max: number): string {
  const clean = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function compactTask(item: ReadOnlyTaskItem): CompactTask {
  const owners = item.assigneeNames.length > 0 ? item.assigneeNames : item.groupNames;
  const task: CompactTask = {
    title: cut(item.title, 90),
    status: item.status,
    due: item.dueLabel,
    owner: cut(owners.join(", ") || item.creatorName, 60),
    mine: item.isMine,
  };
  if (item.blockedByTitles.length > 0) {
    task.blockedBy = cut(item.blockedByTitles[0], 60);
  }
  return task;
}

export function buildCompactContextSnapshot(input: {
  nowLabel: string;
  user: { fullName: string; role: string; department: string };
  window: { date: string; label: string; minCapacity?: number };
  tasks: TasksBriefing | null;
  rooms: RoomsBriefing | null;
  equipment: EquipmentBriefing | null;
  account: ScheduleAndAccountBriefing | null;
}): CompactContextSnapshot {
  const snapshot: CompactContextSnapshot = {
    now: input.nowLabel,
    user: input.user,
    requestedWindow: {
      date: input.window.date,
      label: input.window.label,
      minCapacity: input.window.minCapacity ?? null,
    },
  };

  if (input.tasks) {
    const t = input.tasks;
    const mineLine = `Việc của riêng bạn: ${t.mine.open} việc đang mở, trong đó ${t.mine.overdue} việc quá hạn và ${t.mine.dueWithin48h} việc sắp đến hạn trong 48 giờ.`;
    const scopeLine = t.hasWiderScope
      ? ` Trong phạm vi ${t.scopeLabel}: tổng cộng ${t.scope.open} việc đang mở, trong đó ${t.scope.overdue} việc quá hạn và ${t.scope.dueWithin48h} việc sắp đến hạn trong 48 giờ.`
      : "";
    snapshot.tasks = {
      summary: `${mineLine}${scopeLine} (Các danh sách bên dưới chỉ là ví dụ; mine: true là việc của bạn, mine: false là việc của người khác.)`,
      overdue: t.overdue.slice(0, 5).map(compactTask),
      dueWithin48h: t.dueWithin48h.slice(0, 5).map(compactTask),
      dueWithin7d: t.dueWithin7d.slice(0, 4).map(compactTask),
      blocked: t.blocked.slice(0, 3).map(compactTask),
      inReview: t.inReview.slice(0, 3).map(compactTask),
    };
  }

  if (input.rooms) {
    const r = input.rooms;
    snapshot.rooms = {
      window: r.windowLabel,
      totalRooms: r.totalRooms,
      freeCount: r.freeRooms.length,
      free: r.freeRooms.slice(0, 8).map((room) => `${room.name} (${room.capacity} chỗ${room.requiresApproval ? ", cần duyệt" : ""})`),
      matched: r.matchedRooms.slice(0, 3).map((room) => ({
        name: room.name,
        capacity: room.capacity,
        freeInWindow: room.isFreeInWindow,
        conflicts: room.conflictsInWindow.slice(0, 3).map((c) => `${c.timeRange} ${cut(c.title, 40)}`),
        freeSlotsToday: room.freeSlotsToday.slice(0, 5).map((s) => s.label),
      })),
      busySample: r.busyRooms.slice(0, 4).map((room) => ({
        name: room.name,
        conflicts: room.conflictsInWindow.slice(0, 2).map((c) => c.timeRange),
      })),
    };
  }

  if (input.equipment) {
    const e = input.equipment;
    snapshot.equipment = {
      window: e.windowLabel,
      totalMachines: e.totalMachines,
      availableCount: e.availableMachines.length,
      available: e.availableMachines.slice(0, 8).map((m) => ({
        name: cut(m.name, 60),
        location: cut(m.location, 40),
        trained: m.hasUserTraining,
      })),
      matched: e.matchedMachines.slice(0, 3).map((m) => ({
        name: cut(m.name, 60),
        location: cut(m.location, 40),
        freeInWindow: m.isFreeInWindow,
        status: m.dynamicLabel,
        reason: m.conflictReason,
        trained: m.hasUserTraining,
        freeSlotsToday: m.freeSlotsToday.slice(0, 5).map((s) => s.label),
      })),
      busySample: e.busyOrDownMachines.slice(0, 4).map((m) => ({
        name: cut(m.name, 60),
        reason: m.conflictReason || m.dynamicLabel,
      })),
    };
  }

  if (input.account) {
    const a = input.account;
    snapshot.account = {
      events: a.upcomingEvents.slice(0, 6).map((ev) => ({
        title: cut(ev.title, 70),
        time: ev.timeRange,
        date: ev.dateLabel,
        room: ev.roomName,
      })),
      bookings: a.upcomingBookings.slice(0, 4).map((b) => ({
        machine: cut(b.machineName, 60),
        time: b.timeRange,
        date: b.dateLabel,
        status: b.status,
      })),
      unreadNotifications: a.unreadNotificationCount,
      latestNotifications: a.unreadNotifications.slice(0, 3).map((n) => cut(n.content, 110)),
      pvc: a.pvcSummary,
    };
  }

  return snapshot;
}

type Reducer = (s: CompactContextSnapshot) => void;

// Ordered from least to most important information to drop.
const REDUCERS: Reducer[] = [
  (s) => { if (s.tasks) delete s.tasks.inReview; },
  (s) => { if (s.rooms) delete s.rooms.busySample; },
  (s) => { if (s.equipment) delete s.equipment.busySample; },
  (s) => { if (s.tasks) delete s.tasks.dueWithin7d; },
  (s) => {
    if (s.account) {
      s.account.events = s.account.events.slice(0, 3);
      s.account.bookings = s.account.bookings.slice(0, 2);
      s.account.latestNotifications = s.account.latestNotifications.slice(0, 1);
    }
  },
  (s) => {
    if (s.rooms) s.rooms.free = s.rooms.free.slice(0, 5);
    if (s.equipment) s.equipment.available = s.equipment.available.slice(0, 5);
  },
  (s) => { if (s.tasks) delete s.tasks.blocked; },
  (s) => {
    if (s.tasks) {
      s.tasks.overdue = s.tasks.overdue.slice(0, 3);
      s.tasks.dueWithin48h = s.tasks.dueWithin48h.slice(0, 3);
    }
  },
  (s) => {
    if (s.rooms) s.rooms.matched = s.rooms.matched.slice(0, 1);
    if (s.equipment) s.equipment.matched = s.equipment.matched.slice(0, 1);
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

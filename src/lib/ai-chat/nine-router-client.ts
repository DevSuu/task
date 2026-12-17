import { randomUUID } from "node:crypto";
import type { Profile } from "@/lib/types";
import { READ_ONLY_NOTICE, detectMutationIntent, enforceReadOnlyAnswer, parseLlmAnswer } from "./answer-guard";
import { buildCompactContextSnapshot, fitSnapshotToBudget, translateTaskStatusVi } from "./context-snapshot";
import {
  callChatCompletion,
  checkLlmReachable,
  containsCjk,
  isLlmConfigured,
  resolveAiConfig,
  type LlmChatMessage,
} from "./llm-client";
import { detectIntents, type DetectedIntents } from "./intent-router";
import { buildMutationReminder, buildSystemPrompt } from "./prompt";
import {
  getAvailableEquipmentBriefing,
  getFreeRoomsBriefing,
  getPersonalScheduleAndAccountSummary,
  getTasksBriefingForUser,
  type EquipmentBriefing,
  type RoomsBriefing,
  type ScheduleAndAccountBriefing,
  type TasksBriefing,
} from "./readonly-queries";
import type { AiChatCard, AiChatHistoryTurn, AiChatMode, AiChatResponsePayload } from "./types";
import {
  extractVietnamTimeWindow,
  formatViDateShort,
  formatViTimeHHMM,
  sanitizeForSpeech,
} from "./vietnam-date-parser";

export { resolveAiConfig } from "./llm-client";
export { buildSystemPrompt } from "./prompt";
export { detectIntents, type DetectedIntents } from "./intent-router";

function buildCardsAndSuggestions(params: {
  intents: DetectedIntents;
  targetDateShort: string;
  tasks: TasksBriefing | null;
  rooms: RoomsBriefing | null;
  equipment: EquipmentBriefing | null;
  account: ScheduleAndAccountBriefing | null;
}): { cards: AiChatCard[]; suggestions: string[] } {
  const cards: AiChatCard[] = [];
  const { intents } = params;

  if (params.tasks && intents.tasks) {
    const filterScope = (items: TasksBriefing["overdue"]) =>
      intents.askUnitTasks ? items : items.filter((i) => i.isMine);

    const dueSoonPool = [...filterScope(params.tasks.dueWithin48h), ...filterScope(params.tasks.dueWithin7d)];
    const overduePool = filterScope(params.tasks.overdue);

    const orderedTasks = intents.onlyDueSoon
      ? dueSoonPool
      : intents.onlyOverdue
      ? overduePool
      : [...dueSoonPool.slice(0, 3), ...overduePool.slice(0, 2)];

    for (const t of orderedTasks.slice(0, 4)) {
      const owners = [...t.assigneeNames, ...t.groupNames].slice(0, 2).join(", ");
      cards.push({
        id: `task-${t.id}`,
        kind: "task",
        title: t.title,
        subtitle: `${translateTaskStatusVi(t.status)} • Hạn: ${t.dueLabel}${owners ? ` • ${owners}` : ""}`,
        badge: t.isOverdue ? "Quá hạn" : "Sắp đến hạn",
        tone: t.isOverdue ? "rose" : "orange",
      });
    }
  }

  if (params.rooms && intents.rooms) {
    const roomList =
      params.rooms.matchedRooms.length > 0
        ? params.rooms.matchedRooms.slice(0, 4)
        : params.rooms.freeRooms.slice(0, 4);
    for (const r of roomList) {
      cards.push({
        id: `room-${r.id}`,
        kind: "room",
        title: `${r.name} (${r.capacity} chỗ)`,
        subtitle: r.isFreeInWindow
          ? `Trống ${params.rooms.windowLabel}${r.requiresApproval ? " • Cần duyệt" : ""}`
          : `Đang bận • Trống trong ngày: ${r.freeSlotsToday.map((s) => s.label).join(", ") || "Không còn trống"}`,
        badge: r.isFreeInWindow ? "Phòng trống" : "Đang có lịch",
        tone: r.isFreeInWindow ? "emerald" : "amber",
      });
    }
  }

  if (params.equipment && intents.equipment) {
    const eqList =
      params.equipment.matchedMachines.length > 0
        ? params.equipment.matchedMachines.slice(0, 4)
        : params.equipment.availableMachines.slice(0, 4);
    for (const m of eqList) {
      cards.push({
        id: `eq-${m.id}`,
        kind: "machine",
        title: m.name,
        subtitle: m.isFreeInWindow
          ? `${m.location} • Sẵn sàng (${m.hasUserTraining ? "Đã tập huấn" : "Chưa có chứng chỉ"})`
          : `${m.location} • ${m.conflictReason || m.dynamicLabel}`,
        badge: m.isFreeInWindow ? "Thiết bị trống" : m.dynamicLabel,
        tone: m.isFreeInWindow ? "emerald" : m.isOperational ? "amber" : "rose",
      });
    }
  }

  if (params.account) {
    if (intents.meetings) {
      const dayMatches = params.account.upcomingEvents.filter((ev) => ev.dateLabel === params.targetDateShort);
      const evList = dayMatches.length > 0 ? dayMatches : params.account.upcomingEvents.slice(0, 2);
      for (const ev of evList.slice(0, 3)) {
        cards.push({
          id: `ev-${ev.id}`,
          kind: "schedule",
          title: ev.title,
          subtitle: `${ev.timeRange} ngày ${ev.dateLabel}${ev.roomName ? ` • ${ev.roomName}` : ""}`,
          badge: "Lịch họp",
          tone: "blue",
        });
      }
    }

    if (intents.myBookings) {
      for (const b of params.account.upcomingBookings.slice(0, 3)) {
        cards.push({
          id: `bk-${b.id}`,
          kind: "schedule",
          title: `Đặt máy: ${b.machineName}`,
          subtitle: `${b.timeRange} ngày ${b.dateLabel}${b.location ? ` • ${b.location}` : ""}`,
          badge: b.status === "active" ? "Đang chạy" : "Đã đặt lịch",
          tone: "blue",
        });
      }
    }

    if (intents.pvcd) {
      const p = params.account.pvcSummary;
      cards.push({
        id: "pvc-summary",
        kind: "summary",
        title: `${p.approvedHours} giờ chuẩn PVCD đã duyệt`,
        subtitle: `${p.approvedCount} hoạt động đã duyệt • ${p.pendingCount} hoạt động đang chờ duyệt`,
        badge: "PVCD",
        tone: "blue",
      });
    }

    if (intents.notifications) {
      for (const n of params.account.unreadNotifications.slice(0, 3)) {
        cards.push({
          id: `notif-${n.id}`,
          kind: "summary",
          title: n.content.slice(0, 90),
          subtitle: n.createdAtLabel,
          badge: "Chưa đọc",
          tone: "amber",
        });
      }
    }
  }

  const suggestions: string[] = [];
  if (!intents.tasks) suggestions.push("Công việc nào của tôi sắp đến hạn?");
  if (!intents.rooms) suggestions.push("Chiều mai có phòng họp nào trống?");
  if (!intents.equipment) suggestions.push("Thiết bị thí nghiệm nào đang rảnh hôm nay?");
  if (!intents.meetings) suggestions.push("Lịch họp hôm nay của tôi có gì?");
  if (!intents.pvcd && suggestions.length < 3) suggestions.push("Giờ chuẩn PVCD của tôi được bao nhiêu giờ?");

  return {
    cards: cards.slice(0, 6),
    suggestions: suggestions.slice(0, 3),
  };
}

function buildDeterministicVietnameseAnswer(params: {
  user: Profile;
  intents: DetectedIntents;
  windowLabel: string;
  targetDateShort: string;
  tasks: TasksBriefing | null;
  rooms: RoomsBriefing | null;
  equipment: EquipmentBriefing | null;
  account: ScheduleAndAccountBriefing | null;
}): { displayText: string; spokenText: string } {
  const displaySections: string[] = [];
  const spokenParts: string[] = [];
  const { intents } = params;

  if (params.tasks && intents.tasks) {
    const t = params.tasks;
    const myOverdue = t.overdue.filter((i) => i.isMine);
    const myDueSoon = [...t.dueWithin48h.filter((i) => i.isMine), ...t.dueWithin7d.filter((i) => i.isMine)];

    if (intents.onlyDueSoon) {
      if (myDueSoon.length === 0) {
        const extraOverdue =
          t.mine.overdue > 0 ? ` Tuy nhiên bạn đang có ${t.mine.overdue} công việc đã quá hạn từ trước.` : "";
        displaySections.push(`📋 Bạn không có công việc nào sắp đến hạn trong 7 ngày tới.${extraOverdue}`);
        spokenParts.push(`Bạn không có công việc nào sắp đến hạn trong 7 ngày tới.${extraOverdue}`);
      } else {
        const lines = [`📋 Bạn có ${myDueSoon.length} công việc sắp đến hạn trong 7 ngày tới:`];
        for (const item of myDueSoon.slice(0, 4)) {
          const who = item.assigneeNames.join(", ") || item.groupNames.join(", ") || item.creatorName;
          lines.push(`• ${item.title} (${translateTaskStatusVi(item.status)}) — Hạn: ${item.dueLabel} — Phụ trách: ${who}`);
        }
        displaySections.push(lines.join("\n"));
        spokenParts.push(
          `Bạn có ${myDueSoon.length} công việc sắp đến hạn, gần nhất là ${myDueSoon
            .slice(0, 2)
            .map((i) => `${i.title}, hạn ${i.dueLabel}, do ${i.assigneeNames[0] || i.creatorName} phụ trách`)
            .join("; ")}.`
        );
      }
    } else if (t.mine.open === 0 && (!intents.askUnitTasks || t.scope.open === 0)) {
      displaySections.push("📋 Hiện tại bạn không có công việc nào đang mở.");
      spokenParts.push("Hiện tại bạn không có công việc nào đang mở.");
    } else {
      const lines: string[] = [
        `📋 Việc của bạn: ${t.mine.open} việc đang mở (${t.mine.overdue} quá hạn, ${t.mine.dueWithin48h} sắp đến hạn trong 48 giờ).`,
      ];
      if (intents.askUnitTasks && t.hasWiderScope) {
        lines.push(
          `🏢 Phạm vi ${t.scopeLabel}: ${t.scope.open} việc đang mở (${t.scope.overdue} quá hạn, ${t.scope.dueWithin48h} sắp đến hạn trong 48 giờ).`
        );
      }
      const listToShow = intents.onlyOverdue
        ? (intents.askUnitTasks ? t.overdue : myOverdue).slice(0, 4)
        : [...myDueSoon.slice(0, 3), ...myOverdue.slice(0, 3)];
      for (const item of listToShow) {
        const who = item.assigneeNames.join(", ") || item.groupNames.join(", ") || item.creatorName;
        lines.push(
          `• [${item.isOverdue ? "Quá hạn" : "Sắp hạn"}] ${item.title} (${translateTaskStatusVi(item.status)}) — Hạn: ${item.dueLabel} — Phụ trách: ${who}`
        );
      }
      displaySections.push(lines.join("\n"));
      spokenParts.push(
        `Bạn có ${t.mine.open} việc đang mở, gồm ${t.mine.overdue} việc quá hạn và ${t.mine.dueWithin48h} việc sắp đến hạn trong 48 giờ.`
      );
    }
  }

  if (params.rooms && intents.rooms) {
    const r = params.rooms;
    if (r.matchedRooms.length > 0) {
      const top = r.matchedRooms[0];
      const slots = top.freeSlotsToday.map((s) => s.label).join(", ") || "đã kín lịch cả ngày";
      displaySections.push(
        `🏢 ${top.name} (${top.capacity} chỗ) khung ${r.windowLabel}: ${
          top.isFreeInWindow ? "Đang trống." : `Đang có lịch (${top.conflictsInWindow.map((c) => c.timeRange).join(", ")}).`
        }\n• Giờ trống trong ngày: ${slots}`
      );
      spokenParts.push(
        top.isFreeInWindow
          ? `${top.name} sức chứa ${top.capacity} chỗ đang trống vào ${r.windowLabel}.`
          : `${top.name} đang bận khung ${r.windowLabel}, còn trống các khung ${slots}.`
      );
    } else if (r.freeRooms.length > 0) {
      const topRooms = r.freeRooms.slice(0, 5);
      displaySections.push(
        `🏢 Có ${r.freeRooms.length} phòng họp trống khung ${r.windowLabel}:\n` +
          topRooms.map((rm) => `• ${rm.name} (${rm.capacity} chỗ)`).join("\n")
      );
      spokenParts.push(
        `Khung ${r.windowLabel} có ${r.freeRooms.length} phòng trống, gồm ${topRooms
          .slice(0, 3)
          .map((rm) => `${rm.name} sức chứa ${rm.capacity} chỗ`)
          .join(", ")}.`
      );
    } else {
      displaySections.push(`🏢 Không còn phòng họp nào trống đúng khung ${r.windowLabel}.`);
      spokenParts.push(`Khung ${r.windowLabel} hiện không còn phòng họp nào trống.`);
    }
  }

  if (params.equipment && intents.equipment) {
    const e = params.equipment;
    if (e.matchedMachines.length > 0) {
      const top = e.matchedMachines[0];
      const slots = top.freeSlotsToday.map((s) => s.label).join(", ") || "không còn giờ trống";
      displaySections.push(
        `🔬 ${top.name} (${top.location}) khung ${e.windowLabel}: ${
          top.isFreeInWindow ? "Đang rảnh." : `${top.conflictReason || top.dynamicLabel}.`
        }\n• Tập huấn của bạn: ${top.hasUserTraining ? "Đã đạt" : "Chưa có chứng chỉ"}\n• Khung trống trong ngày: ${slots}`
      );
      spokenParts.push(
        top.isFreeInWindow
          ? `Thiết bị ${top.name} tại ${top.location} đang rảnh vào ${e.windowLabel}.`
          : `Thiết bị ${top.name} hiện ${top.conflictReason || top.dynamicLabel}, còn trống lúc ${slots}.`
      );
    } else if (e.availableMachines.length > 0) {
      const byRoom = new Map<string, string[]>();
      for (const m of e.availableMachines) {
        const loc = m.location || "Phòng Lab";
        const arr = byRoom.get(loc) || [];
        arr.push(m.name);
        byRoom.set(loc, arr);
      }
      const groupLines = Array.from(byRoom.entries())
        .slice(0, 4)
        .map(([loc, names]) => {
          const sample = names.slice(0, 3).join(", ");
          return `• Phòng ${loc} (${names.length} máy): ${sample}${names.length > 3 ? ` và ${names.length - 3} máy khác` : ""}`;
        });
      displaySections.push(
        `🔬 Có ${e.availableMachines.length}/${e.totalMachines} thiết bị đang rảnh (${e.windowLabel}):\n` +
          groupLines.join("\n")
      );
      const topGroupSpoken = Array.from(byRoom.entries())
        .slice(0, 2)
        .map(([loc, names]) => `phòng ${loc} có ${names.length} máy như ${names.slice(0, 2).join(", ")}`)
        .join("; ");
      spokenParts.push(
        `Hiện có ${e.availableMachines.length} trên ${e.totalMachines} thiết bị đang rảnh, tiêu biểu tại ${topGroupSpoken}.`
      );
    } else {
      displaySections.push(`🔬 Hiện không có thiết bị nào rảnh vào khung ${e.windowLabel}.`);
      spokenParts.push(`Hiện không có thiết bị thí nghiệm nào rảnh vào ${e.windowLabel}.`);
    }
  }

  if (params.account) {
    const a = params.account;
    if (intents.meetings) {
      const dayEvents = a.upcomingEvents.filter((ev) => ev.dateLabel === params.targetDateShort);
      if (dayEvents.length > 0) {
        displaySections.push(
          `📅 Lịch họp ngày ${params.targetDateShort} (${dayEvents.length} cuộc họp):\n` +
            dayEvents.map((ev) => `• ${ev.timeRange}: ${ev.title}${ev.roomName ? ` (${ev.roomName})` : ""}`).join("\n")
        );
        spokenParts.push(
          `Ngày ${params.targetDateShort} bạn có ${dayEvents.length} cuộc họp, gần nhất là ${dayEvents[0].title} lúc ${dayEvents[0].timeRange}.`
        );
      } else {
        displaySections.push(`📅 Bạn không có lịch họp nào trong ngày ${params.targetDateShort}.`);
        spokenParts.push(`Bạn không có lịch họp nào trong ngày ${params.targetDateShort}.`);
      }
    }

    if (intents.myBookings) {
      if (a.upcomingBookings.length > 0) {
        displaySections.push(
          `🧪 Lịch đặt máy sắp tới (${a.upcomingBookings.length}):\n` +
            a.upcomingBookings.slice(0, 3).map((b) => `• ${b.machineName}: ${b.timeRange} ngày ${b.dateLabel}`).join("\n")
        );
        spokenParts.push(
          `Bạn có ${a.upcomingBookings.length} ca đặt máy sắp tới, gần nhất là ${a.upcomingBookings[0].machineName} lúc ${a.upcomingBookings[0].timeRange} ngày ${a.upcomingBookings[0].dateLabel}.`
        );
      } else if (!intents.broadOverview) {
        displaySections.push("🧪 Hiện bạn chưa có lịch đặt máy thí nghiệm nào sắp tới.");
        spokenParts.push("Hiện bạn chưa có lịch đặt máy thí nghiệm nào sắp tới.");
      }
    }

    if (intents.notifications) {
      if (a.unreadNotificationCount === 0) {
        if (!intents.broadOverview) {
          displaySections.push("🔔 Bạn không có thông báo nào chưa đọc.");
          spokenParts.push("Bạn không có thông báo nào chưa đọc.");
        }
      } else {
        displaySections.push(
          `🔔 Bạn có ${a.unreadNotificationCount} thông báo chưa đọc` +
            (a.unreadNotifications.length > 0
              ? `:\n` + a.unreadNotifications.slice(0, 3).map((n) => `• ${n.content}`).join("\n")
              : ".")
        );
        spokenParts.push(`Bạn đang có ${a.unreadNotificationCount} thông báo chưa đọc.`);
      }
    }

    if (intents.pvcd) {
      const p = a.pvcSummary;
      const line = `🎓 Giờ chuẩn PVCD của bạn: ${p.approvedHours} giờ đã được duyệt (${p.approvedCount} hoạt động đã duyệt, ${p.pendingCount} hoạt động đang chờ duyệt).`;
      displaySections.push(line);
      spokenParts.push(
        `Hiện tại bạn đạt ${p.approvedHours} giờ chuẩn PVCD đã được duyệt, với ${p.approvedCount} hoạt động đã duyệt và ${p.pendingCount} hoạt động đang chờ duyệt.`
      );
    }
  }

  if (displaySections.length === 0) {
    const greet = `Xin chào ${params.user.fullName}! Bạn có thể hỏi mình về công việc sắp đến hạn, phòng họp trống, thiết bị thí nghiệm rảnh, lịch họp cá nhân hoặc giờ chuẩn PVCD.`;
    return { displayText: greet, spokenText: sanitizeForSpeech(greet) };
  }

  return {
    displayText: displaySections.join("\n\n"),
    spokenText: sanitizeForSpeech(spokenParts.join(" ")),
  };
}

function buildTargetedMutationNotice(intents: DetectedIntents): string {
  if (intents.rooms || intents.meetings) {
    return 'Mình đang ở chế độ hỏi đáp chỉ đọc nên không thể đặt phòng hay tạo lịch họp giúp bạn. Bạn vui lòng mở tab "Lịch & Phòng" trong ứng dụng để đặt nhé.';
  }
  if (intents.equipment || intents.myBookings) {
    return 'Mình đang ở chế độ hỏi đáp chỉ đọc nên không thể đặt hay huỷ lịch máy thí nghiệm giúp bạn. Bạn vui lòng mở tab "Thiết bị" (hoặc quét mã QR trên máy) để thao tác nhé.';
  }
  if (intents.tasks) {
    return 'Mình đang ở chế độ hỏi đáp chỉ đọc nên không thể tạo hay chỉnh sửa công việc giúp bạn. Bạn vui lòng mở tab "Công việc" trong ứng dụng để thao tác nhé.';
  }
  return READ_ONLY_NOTICE;
}

export async function answerReadOnlyQuestion(params: {
  user: Profile;
  message: string;
  mode: AiChatMode;
  history: AiChatHistoryTurn[];
}): Promise<AiChatResponsePayload> {
  const now = new Date();
  const cfg = resolveAiConfig();
  const intents = detectIntents(params.message, params.history);
  const mutationIntent = detectMutationIntent(params.message);

  // 1. Fast-path for pure greetings / capability check (zero DB clutter, instant crisp reply)
  if (intents.greetingOnly && !mutationIntent) {
    const greetDisplay = `Xin chào ${params.user.fullName}! Mình có thể tra cứu nhanh giúp bạn công việc sắp đến hạn, phòng họp trống, thiết bị thí nghiệm rảnh, lịch họp và giờ chuẩn PVCD.`;
    return {
      replyId: randomUUID(),
      displayText: greetDisplay,
      spokenText: sanitizeForSpeech(greetDisplay),
      cards: [],
      suggestions: [
        "Công việc nào của tôi sắp đến hạn?",
        "Chiều mai có phòng họp nào trống?",
        "Thiết bị thí nghiệm nào đang rảnh hôm nay?",
      ],
      providerMode: isLlmConfigured(cfg) ? "llm" : "local_fallback",
      modelName: isLlmConfigured(cfg) ? cfg.model : "UTT Trợ lý",
      generatedAt: now.toISOString(),
    };
  }

  const timeWin = extractVietnamTimeWindow(params.message, now);
  const targetDateShort = formatViDateShort(timeWin.startsAt);
  const todayShort = formatViDateShort(now);

  // 2. Fast-path for write/mutation requests: crisp single refusal without redundant LLM chatter or unrelated task cards.
  // If user tried to book a room or equipment, include a 1-line factual availability lookup for that room/equipment.
  if (mutationIntent) {
    const notice = buildTargetedMutationNotice(intents);
    let lookupLine = "";
    const lookupCards: AiChatCard[] = [];

    if (intents.rooms) {
      const rooms = await getFreeRoomsBriefing({
        userId: params.user.id,
        startsAt: timeWin.startsAt,
        endsAt: timeWin.endsAt,
        dateStr: timeWin.dateStr,
        windowLabel: timeWin.labelVi,
        minCapacity: timeWin.minCapacity,
        question: params.message,
      });
      if (rooms.matchedRooms.length > 0) {
        const r = rooms.matchedRooms[0];
        lookupLine = r.isFreeInWindow
          ? `Thông tin tra cứu nhanh: ${r.name} (${r.capacity} chỗ) hiện đang trống vào khung ${rooms.windowLabel}.`
          : `Thông tin tra cứu nhanh: ${r.name} hiện đã có lịch vào khung ${rooms.windowLabel} (còn trống: ${
              r.freeSlotsToday.map((s) => s.label).join(", ") || "hết chỗ trong ngày"
            }).`;
        lookupCards.push({
          id: `room-${r.id}`,
          kind: "room",
          title: `${r.name} (${r.capacity} chỗ)`,
          subtitle: r.isFreeInWindow ? `Trống ${rooms.windowLabel}` : "Đang có lịch trùng",
          badge: r.isFreeInWindow ? "Phòng trống" : "Đang có lịch",
          tone: r.isFreeInWindow ? "emerald" : "amber",
        });
      }
    } else if (intents.equipment) {
      const eq = await getAvailableEquipmentBriefing({
        userId: params.user.id,
        startsAt: timeWin.startsAt,
        endsAt: timeWin.endsAt,
        dateStr: timeWin.dateStr,
        windowLabel: timeWin.labelVi,
        question: params.message,
        now,
      });
      if (eq.matchedMachines.length > 0) {
        const m = eq.matchedMachines[0];
        lookupLine = m.isFreeInWindow
          ? `Thông tin tra cứu nhanh: ${m.name} (${m.location}) hiện đang rảnh vào khung ${eq.windowLabel}.`
          : `Thông tin tra cứu nhanh: ${m.name} hiện ${m.conflictReason || m.dynamicLabel}.`;
        lookupCards.push({
          id: `eq-${m.id}`,
          kind: "machine",
          title: m.name,
          subtitle: `${m.location} • ${m.isFreeInWindow ? "Đang rảnh" : m.conflictReason || m.dynamicLabel}`,
          badge: m.isFreeInWindow ? "Thiết bị trống" : m.dynamicLabel,
          tone: m.isFreeInWindow ? "emerald" : "amber",
        });
      }
    }

    const fullDisplay = lookupLine ? `${notice}\n\n${lookupLine}` : notice;
    return {
      replyId: randomUUID(),
      displayText: fullDisplay,
      spokenText: sanitizeForSpeech(lookupLine ? `${notice} ${lookupLine}` : notice),
      cards: lookupCards,
      suggestions: [
        "Công việc nào của tôi sắp đến hạn?",
        "Chiều mai có phòng họp nào trống?",
        "Thiết bị thí nghiệm nào đang rảnh hôm nay?",
      ],
      providerMode: isLlmConfigured(cfg) ? "llm" : "local_fallback",
      modelName: isLlmConfigured(cfg) ? cfg.model : "UTT Trợ lý",
      generatedAt: now.toISOString(),
    };
  }

  const needAccountQuery = intents.meetings || intents.myBookings || intents.notifications || intents.pvcd;

  const [tasks, rooms, equipment, account] = await Promise.all([
    intents.tasks ? getTasksBriefingForUser(params.user.id, now) : Promise.resolve(null),
    intents.rooms
      ? getFreeRoomsBriefing({
          userId: params.user.id,
          startsAt: timeWin.startsAt,
          endsAt: timeWin.endsAt,
          dateStr: timeWin.dateStr,
          windowLabel: timeWin.labelVi,
          minCapacity: timeWin.minCapacity,
          question: params.message,
        })
      : Promise.resolve(null),
    intents.equipment
      ? getAvailableEquipmentBriefing({
          userId: params.user.id,
          startsAt: timeWin.startsAt,
          endsAt: timeWin.endsAt,
          dateStr: timeWin.dateStr,
          windowLabel: timeWin.labelVi,
          question: params.message,
          now,
        })
      : Promise.resolve(null),
    needAccountQuery
      ? getPersonalScheduleAndAccountSummary(params.user.id, timeWin.startsAt, now, {
          includeEvents: intents.meetings,
          includeBookings: intents.myBookings,
          includeNotifications: intents.notifications,
          includePvcd: intents.pvcd,
        })
      : Promise.resolve(null),
  ]);

  const { cards, suggestions } = buildCardsAndSuggestions({
    intents,
    targetDateShort,
    tasks,
    rooms,
    equipment,
    account,
  });

  const deterministic = buildDeterministicVietnameseAnswer({
    user: params.user,
    intents,
    windowLabel: timeWin.labelVi,
    targetDateShort,
    tasks,
    rooms,
    equipment,
    account,
  });

  let displayText = deterministic.displayText;
  let spokenText = deterministic.spokenText;
  let providerMode: "llm" | "local_fallback" = "local_fallback";
  let modelName = "UTT Dữ liệu trực tiếp (AI chưa cấu hình)";

  if (isLlmConfigured(cfg)) {
    modelName = "UTT Dữ liệu trực tiếp (AI chưa kết nối được)";
    const reachable = await checkLlmReachable(cfg);

    if (reachable) {
      const compact = buildCompactContextSnapshot({
        nowLabel: `${formatViTimeHHMM(now)} ngày ${todayShort}`,
        todayShort,
        user: {
          fullName: params.user.fullName,
          role: params.user.role,
          department: params.user.department,
        },
        window: { date: timeWin.dateStr, label: timeWin.labelVi, minCapacity: timeWin.minCapacity },
        tasks,
        rooms,
        equipment,
        account,
        options: {
          includeUnitTasks: intents.askUnitTasks,
          includeEvents: intents.meetings,
          includeBookings: intents.myBookings,
          includeNotifications: intents.notifications,
          includePvcd: intents.pvcd,
          targetDateLabel: targetDateShort,
        },
      });
      const { json: contextJson } = fitSnapshotToBudget(compact, cfg.maxContextChars);

      const trimmedHistory: LlmChatMessage[] = params.history.slice(-4).map((h) => ({
        role: h.role,
        content: h.content.slice(0, 500),
      }));

      try {
        const result = await callChatCompletion(cfg, [
          { role: "system", content: buildSystemPrompt(params.mode) },
          ...trimmedHistory,
          {
            role: "user",
            content: `Câu hỏi của ${params.user.fullName}: "${params.message}"\n\n${
              mutationIntent ? `${buildMutationReminder()}\n\n` : ""
            }Dữ liệu JSON để trả lời:\n${contextJson}`,
          },
        ]);
        const parsed = parseLlmAnswer(result.content);
        if (parsed.displayText && !containsCjk(parsed.displayText) && !containsCjk(parsed.spokenText)) {
          displayText = parsed.displayText;
          spokenText = parsed.spokenText;
          providerMode = "llm";
          modelName = result.model;
        } else if (parsed.displayText) {
          console.warn("[ai-chat] AI answer contained non-Vietnamese CJK text; using local data answer instead.");
        }
      } catch (error) {
        console.warn(
          "[ai-chat] AI request failed; falling back to local data answer:",
          error instanceof Error ? error.message : error
        );
      }
    }
  }

  const guarded = enforceReadOnlyAnswer({ displayText, spokenText }, mutationIntent);

  return {
    replyId: randomUUID(),
    displayText: guarded.displayText,
    spokenText: guarded.spokenText,
    cards,
    suggestions,
    providerMode,
    modelName,
    generatedAt: now.toISOString(),
  };
}

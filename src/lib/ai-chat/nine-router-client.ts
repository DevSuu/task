import { randomUUID } from "node:crypto";
import type { Profile } from "@/lib/types";
import { buildCompactContextSnapshot, fitSnapshotToBudget } from "./context-snapshot";
import {
  callChatCompletion,
  checkLlmReachable,
  containsCjk,
  isLlmConfigured,
  resolveAiConfig,
  type LlmChatMessage,
} from "./llm-client";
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
  normalizeViText,
  sanitizeForSpeech,
  stripThinkingAndCleanRawReply,
} from "./vietnam-date-parser";

export { resolveAiConfig } from "./llm-client";

export function buildSystemPrompt(mode: AiChatMode): string {
  return [
    "Bạn là Trợ lý AI hỏi-đáp của hệ thống UTT-Smart (Trường Đại học Công nghệ Giao thông Vận tải).",
    "QUY TẮC BẮT BUỘC:",
    "1. CHỈ ĐỌC: Chỉ trả lời dựa trên dữ liệu JSON được cung cấp. Không bao giờ nói đã tạo, sửa, xoá, đặt phòng hay đặt máy. Nếu người dùng yêu cầu thao tác, hãy nói bạn đang ở chế độ hỏi đáp chỉ đọc và hướng dẫn mở tab Công việc / Lịch & Phòng / Thiết bị.",
    "2. CHÍNH XÁC: Chỉ nêu tên công việc, người phụ trách, phòng, thiết bị, giờ giấc có trong dữ liệu (giờ Việt Nam GMT+7). Không bịa. Nếu dữ liệu không có, nói rõ là không có.",
    "3. GIỌNG NÓI: Câu hỏi có thể bị nhận diện giọng nói nghe nhầm (ví dụ 'đến hạng' là 'đến hạn', 'phòng chống' là 'phòng trống', 'bê ba không hai' là 'P.302'). Hãy đối chiếu với tên chuẩn trong dữ liệu.",
    "4. NGÔN NGỮ: Luôn trả lời hoàn toàn bằng tiếng Việt có dấu. Không dùng tiếng Trung, chữ Hán hay tiếng Anh.",
    `5. CHẾ ĐỘ: ${mode === "speech" ? "hội thoại giọng nói, trả lời ngắn gọn (tối đa khoảng 5 câu)" : "chat văn bản"}.`,
    '6. ĐẦU RA: Chỉ trả về một JSON object hợp lệ: {"displayText": "...", "spokenText": "..."}. "displayText" là nội dung hiển thị (có thể xuống dòng). "spokenText" là văn nói tự nhiên để đọc lên loa, không có ký tự *, #, _, gạch đầu dòng, đọc giờ kiểu "14 giờ đến 16 giờ".',
  ].join("\n");
}

interface DetectedIntents {
  tasks: boolean;
  rooms: boolean;
  equipment: boolean;
  schedule: boolean;
}

function detectIntents(message: string, history: AiChatHistoryTurn[]): DetectedIntents {
  const norm = normalizeViText(message);
  const recentContext = normalizeViText(
    history
      .slice(-2)
      .map((h) => h.content)
      .join(" ")
  );

  const askTasks =
    /\b(cong viec|viec|task|nhiem vu|han|den han|qua han|tre|blocker|bi chan|hoan thanh|kpi|duyet|tong hop|ai lam|ai phu trach|phan cong)\b/.test(
      norm
    );
  const askRooms = /\b(phong hop|phong|cho ngoi|nguoi|suc chua|hoi truong|p\d{2,4})\b/.test(norm);
  const askEquipment =
    /\b(thiet bi|may|thi nghiem|lab|phong lab|bao tri|tap huan|chung chi|dung cu|thiet bi trong|may trong)\b/.test(
      norm
    );
  const askSchedule =
    /\b(lich|cuoc hop|hop|lich dat|hom nay co gi|ngay mai co gi|thong bao|pvcd|gio chuan|tinh hinh|tong quan|xin chao|chao)\b/.test(
      norm
    );

  // Follow-up pronouns ("còn ngày mai thì sao?", "vậy khung giờ nào?") inherit recent domain
  const isShortFollowUp = norm.split(" ").length <= 10 && !askTasks && !askRooms && !askEquipment;
  const inheritRooms = isShortFollowUp && /\b(phong hop|phong|hoi truong)\b/.test(recentContext);
  const inheritEquip = isShortFollowUp && /\b(thiet bi|may|thi nghiem)\b/.test(recentContext);
  const inheritTasks = isShortFollowUp && /\b(cong viec|den han|qua han)\b/.test(recentContext);

  const anyMatched = askTasks || askRooms || askEquipment || askSchedule || inheritRooms || inheritEquip || inheritTasks;

  return {
    tasks: askTasks || inheritTasks || !anyMatched || /\b(tong hop|tinh hinh|hom nay)\b/.test(norm),
    rooms: askRooms || inheritRooms,
    equipment: askEquipment || inheritEquip,
    schedule: askSchedule || !anyMatched || /\b(tong hop|tinh hinh|hom nay)\b/.test(norm),
  };
}

function buildCardsAndSuggestions(params: {
  intents: DetectedIntents;
  tasks: TasksBriefing | null;
  rooms: RoomsBriefing | null;
  equipment: EquipmentBriefing | null;
  account: ScheduleAndAccountBriefing | null;
}): { cards: AiChatCard[]; suggestions: string[] } {
  const cards: AiChatCard[] = [];

  if (params.tasks) {
    for (const t of params.tasks.overdue.slice(0, 2)) {
      const owners = [...t.assigneeNames, ...t.groupNames].slice(0, 2).join(", ");
      cards.push({
        id: `task-${t.id}`,
        kind: "task",
        title: t.title,
        subtitle: `Hạn: ${t.dueLabel}${owners ? ` • ${owners}` : ""}`,
        badge: "Quá hạn",
        tone: "rose",
      });
    }
    for (const t of params.tasks.dueWithin48h.slice(0, 3)) {
      const owners = [...t.assigneeNames, ...t.groupNames].slice(0, 2).join(", ");
      cards.push({
        id: `task-${t.id}`,
        kind: "task",
        title: t.title,
        subtitle: `Hạn: ${t.dueLabel}${owners ? ` • ${owners}` : ""}`,
        badge: "Sắp đến hạn",
        tone: "orange",
      });
    }
    if (cards.length < 3 && params.tasks.blocked.length > 0) {
      for (const t of params.tasks.blocked.slice(0, 2)) {
        if (cards.some((c) => c.id === `task-${t.id}`)) continue;
        cards.push({
          id: `task-${t.id}`,
          kind: "task",
          title: t.title,
          subtitle: `Đang bị chặn${t.blockedByTitles.length ? `: ${t.blockedByTitles[0]}` : ""}`,
          badge: "Bị chặn",
          tone: "amber",
        });
      }
    }
  }

  if (params.rooms) {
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

  if (params.equipment) {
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
    for (const ev of params.account.upcomingEvents.slice(0, 2)) {
      cards.push({
        id: `ev-${ev.id}`,
        kind: "schedule",
        title: ev.title,
        subtitle: `${ev.timeRange} ngày ${ev.dateLabel}${ev.roomName ? ` • ${ev.roomName}` : ""}`,
        badge: "Lịch họp",
        tone: "blue",
      });
    }
    for (const b of params.account.upcomingBookings.slice(0, 2)) {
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

  const suggestions: string[] = [];
  if (!params.intents.tasks) suggestions.push("Tổng hợp công việc sắp đến hạn");
  if (!params.intents.rooms) suggestions.push("Chiều nay có phòng họp nào trống?");
  if (!params.intents.equipment) suggestions.push("Thiết bị thí nghiệm nào đang rảnh hôm nay?");
  if (!params.intents.schedule) suggestions.push("Lịch họp và thông báo của tôi hôm nay");
  if (suggestions.length < 3) {
    suggestions.push("Ngày mai từ 9h đến 11h phòng nào trống?");
  }

  return {
    cards: cards.slice(0, 6),
    suggestions: suggestions.slice(0, 3),
  };
}

function buildDeterministicVietnameseAnswer(params: {
  user: Profile;
  intents: DetectedIntents;
  windowLabel: string;
  tasks: TasksBriefing | null;
  rooms: RoomsBriefing | null;
  equipment: EquipmentBriefing | null;
  account: ScheduleAndAccountBriefing | null;
}): { displayText: string; spokenText: string } {
  const displaySections: string[] = [];
  const spokenParts: string[] = [];

  if (params.tasks) {
    const t = params.tasks;
    const myOverdueItems = t.overdue.filter((i) => i.isMine);
    const myDueSoonItems = t.dueWithin48h.filter((i) => i.isMine);

    if (t.mine.open === 0 && !t.hasWiderScope) {
      displaySections.push("📋 Công việc: Hiện tại bạn không còn công việc nào chưa hoàn thành.");
      spokenParts.push("Hiện tại tài khoản của bạn không có công việc nào đang mở.");
    } else {
      const lines: string[] = [
        `📋 Việc của bạn (bạn tạo hoặc được giao): ${t.mine.open} việc đang mở — ${t.mine.overdue} quá hạn, ${t.mine.dueWithin48h} sắp đến hạn trong 48 giờ.`,
      ];
      if (t.hasWiderScope) {
        lines.push(
          `🏢 Phạm vi ${t.scopeLabel}: ${t.scope.open} việc đang mở — ${t.scope.overdue} quá hạn, ${t.scope.dueWithin48h} sắp đến hạn trong 48 giờ.`
        );
      }

      const highlightItems =
        myOverdueItems.length + myDueSoonItems.length > 0
          ? [...myOverdueItems.slice(0, 3), ...myDueSoonItems.slice(0, 3)]
          : [...t.overdue.slice(0, 3), ...t.dueWithin48h.slice(0, 3)];
      for (const item of highlightItems) {
        const who =
          item.assigneeNames.length > 0
            ? item.assigneeNames.join(", ")
            : item.groupNames.join(", ") || item.creatorName;
        lines.push(
          `• [${item.isOverdue ? "Quá hạn" : "Sắp hạn"}${item.isMine ? "" : " • đơn vị"}] ${item.title} — Hạn: ${item.dueLabel} — Phụ trách: ${who}`
        );
      }
      displaySections.push(lines.join("\n"));

      const spokenItems: string[] = [];
      spokenItems.push(
        `Bạn đang có ${t.mine.open} công việc của riêng mình chưa xong, trong đó ${t.mine.overdue} việc quá hạn và ${t.mine.dueWithin48h} việc sắp đến hạn trong 48 giờ tới.`
      );
      if (t.hasWiderScope) {
        spokenItems.push(
          `Trong phạm vi ${t.scopeLabel} có ${t.scope.open} việc đang mở, ${t.scope.overdue} việc quá hạn.`
        );
      }
      for (const item of highlightItems.slice(0, 3)) {
        const who = item.assigneeNames[0] || item.groupNames[0] || item.creatorName;
        spokenItems.push(
          `${item.isOverdue ? "Việc quá hạn là" : "Việc sắp hạn là"} ${item.title}, hạn ${item.dueLabel}, do ${who} phụ trách.`
        );
      }
      spokenParts.push(spokenItems.join(" "));
    }
  }

  if (params.rooms) {
    const r = params.rooms;
    if (r.matchedRooms.length > 0) {
      const top = r.matchedRooms[0];
      const slots = top.freeSlotsToday.map((s) => s.label).join(", ") || "đã kín lịch cả ngày";
      displaySections.push(
        `🏢 Phòng ${top.name} (${top.capacity} chỗ) khung ${r.windowLabel}: ${
          top.isFreeInWindow ? "ĐANG TRỐNG." : `ĐANG CÓ LỊCH (${top.conflictsInWindow.map((c) => c.timeRange).join(", ")}).`
        }\n• Khung giờ trống trong ngày: ${slots}`
      );
      spokenParts.push(
        top.isFreeInWindow
          ? `Phòng ${top.name} sức chứa ${top.capacity} chỗ đang trống vào ${r.windowLabel}.`
          : `Phòng ${top.name} bận vào ${r.windowLabel}, nhưng còn trống các khung ${slots}.`
      );
    } else if (r.freeRooms.length > 0) {
      const topRooms = r.freeRooms.slice(0, 5);
      displaySections.push(
        `🏢 Phòng họp trống (${r.windowLabel}): Có ${r.freeRooms.length} phòng phù hợp:\n` +
          topRooms.map((rm) => `• ${rm.name} (${rm.capacity} chỗ)`).join("\n")
      );
      spokenParts.push(
        `Trong khung ${r.windowLabel} có ${r.freeRooms.length} phòng họp đang trống, ví dụ ${topRooms
          .slice(0, 3)
          .map((rm) => `${rm.name} sức chứa ${rm.capacity} chỗ`)
          .join(", ")}.`
      );
    } else {
      const alt = r.busyRooms.find((b) => b.freeSlotsToday.length > 0);
      displaySections.push(
        `🏢 Không có phòng họp nào trống đúng khung ${r.windowLabel}.${
          alt ? ` Gợi ý: ${alt.name} trống lúc ${alt.freeSlotsToday.map((s) => s.label).join(", ")}.` : ""
        }`
      );
      spokenParts.push(
        `Khung ${r.windowLabel} hiện các phòng đều kín.${
          alt ? ` Bạn có thể tham khảo phòng ${alt.name} trống lúc ${alt.freeSlotsToday[0].label}.` : ""
        }`
      );
    }
  }

  if (params.equipment) {
    const e = params.equipment;
    if (e.matchedMachines.length > 0) {
      const top = e.matchedMachines[0];
      const slots = top.freeSlotsToday.map((s) => s.label).join(", ") || "không còn giờ trống trong ngày";
      displaySections.push(
        `🔬 Thiết bị ${top.name} (${top.location}) khung ${e.windowLabel}: ${
          top.isFreeInWindow ? "SẴN SÀNG TRỐNG GIỜ." : `${top.conflictReason || top.dynamicLabel}.`
        }\n• Chứng chỉ tập huấn của bạn: ${top.hasUserTraining ? "Đã đạt" : "Chưa có/Hết hạn"}\n• Các khung giờ trống trong ngày: ${slots}`
      );
      spokenParts.push(
        top.isFreeInWindow
          ? `Thiết bị ${top.name} tại ${top.location} đang trống vào ${e.windowLabel}.`
          : `Thiết bị ${top.name} hiện ${top.conflictReason || top.dynamicLabel}. Các khung trống trong ngày là ${slots}.`
      );
    } else {
      const topAvail = e.availableMachines.slice(0, 5);
      if (topAvail.length > 0) {
        displaySections.push(
          `🔬 Thiết bị thí nghiệm trống (${e.windowLabel}): Có ${e.availableMachines.length}/${e.totalMachines} máy sẵn sàng:\n` +
            topAvail.map((m) => `• ${m.name} (${m.location})`).join("\n")
        );
        spokenParts.push(
          `Trong khung ${e.windowLabel} có ${e.availableMachines.length} thiết bị đang trống, nổi bật như ${topAvail
            .slice(0, 3)
            .map((m) => m.name)
            .join(", ")}.`
        );
      } else {
        displaySections.push(`🔬 Hiện tại không có thiết bị nào trống vào khung ${e.windowLabel}.`);
        spokenParts.push(`Hiện tại không có thiết bị thí nghiệm nào trống vào ${e.windowLabel}.`);
      }
    }
  }

  if (params.account && params.intents.schedule) {
    const a = params.account;
    const lines: string[] = [];
    if (a.upcomingEvents.length > 0) {
      lines.push(
        `📅 Lịch họp sắp tới (${a.upcomingEvents.length}): ` +
          a.upcomingEvents
            .slice(0, 3)
            .map((ev) => `${ev.title} (${ev.timeRange} ${ev.dateLabel}${ev.roomName ? `, ${ev.roomName}` : ""})`)
            .join("; ")
      );
    }
    if (a.upcomingBookings.length > 0) {
      lines.push(
        `🧪 Lịch đặt máy của bạn (${a.upcomingBookings.length}): ` +
          a.upcomingBookings.slice(0, 2).map((b) => `${b.machineName} (${b.timeRange} ${b.dateLabel})`).join("; ")
      );
    }
    lines.push(
      `🔔 Thông báo chưa đọc: ${a.unreadNotificationCount} • Giờ chuẩn PVCD đã duyệt: ${a.pvcSummary.approvedHours} giờ (${a.pvcSummary.pendingCount} hồ sơ chờ duyệt).`
    );
    displaySections.push(lines.join("\n"));

    if (spokenParts.length === 0 || a.upcomingEvents.length > 0) {
      const nextEv = a.upcomingEvents[0];
      spokenParts.push(
        nextEv
          ? `Lịch họp gần nhất của bạn là ${nextEv.title} lúc ${nextEv.timeRange} ngày ${nextEv.dateLabel}. Hiện bạn có ${a.unreadNotificationCount} thông báo chưa đọc và ${a.pvcSummary.approvedHours} giờ PVCD đã duyệt.`
          : `Bạn đang có ${a.unreadNotificationCount} thông báo chưa đọc và ${a.pvcSummary.approvedHours} giờ PVCD đã duyệt.`
      );
    }
  }

  if (displaySections.length === 0) {
    const fallback = `Xin chào ${params.user.fullName}, tôi là Trợ lý hỏi đáp chỉ đọc UTT-Smart. Bạn có thể hỏi về công việc sắp đến hạn, phòng họp trống, thiết bị thí nghiệm trống hoặc lịch cá nhân của mình.`;
    return { displayText: fallback, spokenText: fallback };
  }

  const displayText = displaySections.join("\n\n");
  const spokenText = sanitizeForSpeech(spokenParts.join(" "));
  return { displayText, spokenText };
}

function parseLlmJsonOrText(rawContent: string): { displayText: string; spokenText: string } {
  const cleaned = stripThinkingAndCleanRawReply(rawContent);
  const fencedMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonCandidate = fencedMatch ? fencedMatch[1].trim() : cleaned;

  const firstBrace = jsonCandidate.indexOf("{");
  const lastBrace = jsonCandidate.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(jsonCandidate.slice(firstBrace, lastBrace + 1)) as {
        displayText?: unknown;
        spokenText?: unknown;
      };
      if (typeof parsed.displayText === "string" && parsed.displayText.trim().length > 0) {
        const displayText = parsed.displayText.trim();
        const spokenText =
          typeof parsed.spokenText === "string" && parsed.spokenText.trim().length > 0
            ? sanitizeForSpeech(parsed.spokenText)
            : sanitizeForSpeech(displayText);
        return { displayText, spokenText };
      }
    } catch {
      // Fall through to plain text handling
    }
  }

  return {
    displayText: cleaned,
    spokenText: sanitizeForSpeech(cleaned),
  };
}

export async function answerReadOnlyQuestion(params: {
  user: Profile;
  message: string;
  mode: AiChatMode;
  history: AiChatHistoryTurn[];
}): Promise<AiChatResponsePayload> {
  const now = new Date();
  const cfg = resolveAiConfig();
  const timeWin = extractVietnamTimeWindow(params.message, now);
  const intents = detectIntents(params.message, params.history);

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
    intents.schedule
      ? getPersonalScheduleAndAccountSummary(params.user.id, timeWin.startsAt, now)
      : Promise.resolve(null),
  ]);

  const { cards, suggestions } = buildCardsAndSuggestions({
    intents,
    tasks,
    rooms,
    equipment,
    account,
  });

  const deterministic = buildDeterministicVietnameseAnswer({
    user: params.user,
    intents,
    windowLabel: timeWin.labelVi,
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
        nowLabel: `${formatViTimeHHMM(now)} ngày ${formatViDateShort(now)}`,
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
      });
      const { json: contextJson } = fitSnapshotToBudget(compact, cfg.maxContextChars);

      const trimmedHistory: LlmChatMessage[] = params.history.slice(-4).map((h) => ({
        role: h.role,
        content: h.content.slice(0, 600),
      }));

      try {
        const result = await callChatCompletion(cfg, [
          { role: "system", content: buildSystemPrompt(params.mode) },
          ...trimmedHistory,
          {
            role: "user",
            content: `Câu hỏi của ${params.user.fullName}: "${params.message}"\n\nDữ liệu tài khoản & hệ thống hiện tại (JSON):\n${contextJson}`,
          },
        ]);
        const parsed = parseLlmJsonOrText(result.content);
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


  return {
    replyId: randomUUID(),
    displayText,
    spokenText,
    cards,
    suggestions,
    providerMode,
    modelName,
    generatedAt: now.toISOString(),
  };
}

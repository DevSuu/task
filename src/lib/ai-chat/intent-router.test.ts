import { describe, expect, it } from "vitest";
import { buildCompactContextSnapshot, translateTaskStatusVi } from "./context-snapshot";
import { detectIntents } from "./intent-router";

describe("ai-chat surgical intent router", () => {
  it("does NOT trigger meeting rooms when user says 'Ai là người phụ trách các việc quá hạn?'", () => {
    const intents = detectIntents("Ai là người phụ trách các việc quá hạn?");
    expect(intents.tasks).toBe(true);
    expect(intents.onlyOverdue).toBe(true);
    expect(intents.rooms).toBe(false);
    expect(intents.equipment).toBe(false);
    expect(intents.meetings).toBe(false);
  });

  it("does NOT trigger tasks or meetings when user asks 'Thiết bị thí nghiệm nào đang rảnh hôm nay?'", () => {
    const intents = detectIntents("Thiết bị thí nghiệm nào đang rảnh hôm nay?");
    expect(intents.equipment).toBe(true);
    expect(intents.tasks).toBe(false);
    expect(intents.rooms).toBe(false);
    expect(intents.meetings).toBe(false);
    expect(intents.pvcd).toBe(false);
  });

  it("does NOT trigger tasks or PVCD when user asks 'Lịch họp hôm nay của tôi có gì?'", () => {
    const intents = detectIntents("Lịch họp hôm nay của tôi có gì?");
    expect(intents.meetings).toBe(true);
    expect(intents.tasks).toBe(false);
    expect(intents.pvcd).toBe(false);
    expect(intents.notifications).toBe(false);
  });

  it("isolates PVCD questions strictly to pvcd=true without extra domains", () => {
    const intents = detectIntents("Giờ chuẩn PVCD của tôi hiện được bao nhiêu giờ?");
    expect(intents.pvcd).toBe(true);
    expect(intents.tasks).toBe(false);
    expect(intents.rooms).toBe(false);
    expect(intents.equipment).toBe(false);
    expect(intents.meetings).toBe(false);
  });

  it("detects pure greetings without querying heavy domain tables", () => {
    const intents = detectIntents("Xin chào");
    expect(intents.greetingOnly).toBe(true);
    expect(intents.tasks).toBe(false);
    expect(intents.meetings).toBe(false);
  });

  it("detects meeting room capacity queries like 'cho 10 người' without breaking task queries", () => {
    const roomIntent = detectIntents("Chiều mai từ 14h đến 16h có phòng họp nào trống cho 10 người không?");
    expect(roomIntent.rooms).toBe(true);
    expect(roomIntent.tasks).toBe(false);

    const deptTaskIntent = detectIntents("Việc của Phòng Khoa học Công nghệ có gì quá hạn?");
    expect(deptTaskIntent.tasks).toBe(true);
    expect(deptTaskIntent.askUnitTasks).toBe(true);
    expect(deptTaskIntent.rooms).toBe(false);
  });
});

describe("ai-chat Vietnamese context clarity guards", () => {
  it("translates Review status to 'Chờ duyệt' and prevents clock time collision on PVCD snapshot", () => {
    expect(translateTaskStatusVi("Review")).toBe("Chờ duyệt");
    expect(translateTaskStatusVi("In Progress")).toBe("Đang thực hiện");

    const snap = buildCompactContextSnapshot({
      nowLabel: "16:10 ngày 17/12",
      todayShort: "17/12",
      user: { fullName: "Nguyễn Trọng Dũng", role: "lecturer", department: "Khoa Công trình" },
      window: { date: "2026-12-17", label: "cả ngày" },
      tasks: null,
      rooms: null,
      equipment: null,
      account: {
        upcomingEvents: [],
        upcomingBookings: [],
        unreadNotificationCount: 0,
        unreadNotifications: [],
        pvcSummary: { approvedHours: 14.5, approvedCount: 4, pendingCount: 1 },
      },
      options: {
        includeEvents: false,
        includeBookings: false,
        includeNotifications: false,
        includePvcd: true,
      },
    });

    const json = JSON.stringify(snap);
    expect(json).not.toContain("16:10");
    expect(snap.gioChuanPVCD?.ketLuanChuan).toContain("14.5 giờ chuẩn PVCD đã duyệt");
    expect(snap.lichHop).toBeUndefined();
    expect(snap.thongBaoChuaDoc).toBeUndefined();
  });
});

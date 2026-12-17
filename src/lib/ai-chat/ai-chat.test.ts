import { describe, expect, it } from "vitest";
import {
  extractVietnamTimeWindow,
  formatViTimeHHMM,
  fuzzyMatchScore,
  normalizeViText,
  sanitizeForSpeech,
  stripThinkingAndCleanRawReply,
} from "./vietnam-date-parser";

describe("ai-chat vietnam-date-parser & STT normalizer", () => {
  it("normalizes Vietnamese diacritics and common STT homophones", () => {
    expect(normalizeViText("Công việc sắp đến hạng")).toBe("cong viec sap den han");
    expect(normalizeViText("Tìm thiết bị chống chiều mai")).toBe("tim thiet bi trong chieu mai");
    expect(normalizeViText("Kiểm tra phòng họp chống")).toBe("kiem tra phong hop trong");
  });

  it("matches STT garbled room codes accurately with fuzzyMatchScore", () => {
    expect(fuzzyMatchScore("P.302", "kiểm tra phòng bê 302 chiều nay")).toBeGreaterThanOrEqual(85);
    expect(fuzzyMatchScore("P.204", "phòng p204 có trống không")).toBeGreaterThanOrEqual(90);
    expect(fuzzyMatchScore("Máy quang phổ UV-Vis", "máy quang phổ còn trống không")).toBeGreaterThanOrEqual(55);
  });

  it("strips <think> reasoning tags and cleans markdown for spoken Vietnamese", () => {
    const raw = `<think>Người dùng hỏi phòng P.302...</think>\n**1. Phòng P.302**\n- Trống từ 14:00 - 16:00\n- Hoặc 09:30`;
    expect(stripThinkingAndCleanRawReply(raw)).not.toContain("<think>");
    const spoken = sanitizeForSpeech(raw);
    expect(spoken).not.toContain("<think>");
    expect(spoken).not.toContain("**");
    expect(spoken).toContain("14 giờ đến 16 giờ");
    expect(spoken).toContain("9 giờ 30");
  });

  it("parses Vietnamese relative date, time range, and capacity in GMT+7", () => {
    // Fixed reference: 2026-12-09 08:00 GMT+7
    const now = new Date("2026-12-09T08:00:00+07:00");
    const tomorrowAfternoon = extractVietnamTimeWindow(
      "Tìm phòng họp trống chiều mai từ 14h đến 16h30 cho 20 người",
      now
    );

    expect(tomorrowAfternoon.dateStr).toBe("2026-12-10");
    expect(formatViTimeHHMM(tomorrowAfternoon.startsAt)).toBe("14:00");
    expect(formatViTimeHHMM(tomorrowAfternoon.endsAt)).toBe("16:30");
    expect(tomorrowAfternoon.minCapacity).toBe(20);
    expect(tomorrowAfternoon.hasExplicitTime).toBe(true);

    const morningToday = extractVietnamTimeWindow("Sáng hôm nay có thiết bị nào rảnh?", now);
    expect(morningToday.dateStr).toBe("2026-12-09");
    expect(formatViTimeHHMM(morningToday.startsAt)).toBe("08:00");
    expect(formatViTimeHHMM(morningToday.endsAt)).toBe("11:30");
  });
});

import { describe, expect, it } from "vitest";
import {
  READ_ONLY_NOTICE,
  detectMutationIntent,
  enforceReadOnlyAnswer,
  parseLlmAnswer,
  repairJsonStringLiterals,
} from "./answer-guard";
import { sanitizeForSpeech } from "./vietnam-date-parser";

describe("ai-chat answer parsing", () => {
  it("repairs raw newlines inside JSON strings (real qwen2.5:7b output)", () => {
    const raw =
      '{"displayText": "Tổng hợp công việc sắp đến hạn của bạn:\n\n1. Duyệt đề cương luận văn thạc sĩ K32.\n\n2. Chuẩn bị hồ sơ kiểm định chất lượng.", "spokenText": "Có hai việc sắp đến hạn."}';
    expect(() => JSON.parse(raw)).toThrow();
    expect(() => JSON.parse(repairJsonStringLiterals(raw))).not.toThrow();

    const parsed = parseLlmAnswer(raw);
    expect(parsed.displayText.startsWith("Tổng hợp công việc")).toBe(true);
    expect(parsed.displayText).toContain("\n");
    expect(parsed.displayText).not.toContain('"displayText"');
    expect(parsed.spokenText).toBe("Có hai việc sắp đến hạn.");
  });

  it("handles code fences, think tags and plain text answers", () => {
    expect(parseLlmAnswer('```json\n{"displayText":"A","spokenText":"B"}\n```')).toEqual({
      displayText: "A",
      spokenText: "B",
    });
    expect(parseLlmAnswer('<think>suy nghĩ</think>{"displayText":"Xin chào"}').displayText).toBe("Xin chào");
    expect(parseLlmAnswer("Hiện có 2 phòng trống.").displayText).toBe("Hiện có 2 phòng trống.");
  });

  it("reads dd/mm dates naturally for text-to-speech", () => {
    expect(sanitizeForSpeech("Hạn 09:00 ngày 18/12")).toBe("Hạn 9 giờ ngày 18 tháng 12");
    expect(sanitizeForSpeech("ngày 05/01/2027")).toBe("ngày 05 tháng 01 năm 2027");
  });
});

describe("ai-chat read-only guard", () => {
  it("detects requests to change data", () => {
    expect(detectMutationIntent("Đặt giúp tôi phòng P.302 chiều mai")).toBe(true);
    expect(detectMutationIntent("Tạo công việc mới giao cho Bình")).toBe(true);
    expect(detectMutationIntent("Hãy đánh dấu báo cáo NCKH là hoàn thành")).toBe(true);
    expect(detectMutationIntent("giúp mình huỷ lịch đặt máy chiều nay")).toBe(true);
  });

  it("does not flag normal read-only questions", () => {
    expect(detectMutationIntent("Lịch đặt máy của tôi hôm nay")).toBe(false);
    expect(detectMutationIntent("Ai tạo công việc kiểm định chất lượng?")).toBe(false);
    expect(detectMutationIntent("Chiều mai có phòng nào trống để đặt không?")).toBe(false);
    expect(detectMutationIntent("Tổng hợp công việc sắp đến hạn")).toBe(false);
  });

  it("removes offers to book and adds one consistent read-only notice", () => {
    const answer = {
      displayText: "Tôi chỉ hỗ trợ tra cứu thông tin. Phòng P.302 có sẵn vào 14:00–16:00 ngày mai. Bạn có muốn đặt không?",
      spokenText: "Phòng P.302 có sẵn. Bạn có muốn đặt không?",
    };
    const guarded = enforceReadOnlyAnswer(answer, true);
    expect(guarded.displayText.startsWith(READ_ONLY_NOTICE)).toBe(true);
    expect(guarded.displayText).toContain("Phòng P.302 có sẵn");
    expect(guarded.displayText).not.toContain("Bạn có muốn đặt");
    expect(guarded.displayText).not.toContain("Tôi chỉ hỗ trợ tra cứu");
    expect(guarded.spokenText).not.toContain("Bạn có muốn đặt");
  });

  it("keeps normal answers unchanged", () => {
    const answer = { displayText: "Có 2 phòng trống: P.302 và P.204.", spokenText: "Có hai phòng trống." };
    expect(enforceReadOnlyAnswer(answer, false)).toEqual(answer);
  });
});

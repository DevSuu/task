import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildCompactContextSnapshot, fitSnapshotToBudget } from "./context-snapshot";
import {
  callChatCompletion,
  checkLlmReachable,
  containsCjk,
  resetLlmReachabilityCacheForTests,
  resolveAiConfig,
  type AiLlmConfig,
} from "./llm-client";
import type { ReadOnlyTaskItem, TasksBriefing } from "./readonly-queries";

function fakeTask(i: number, mine: boolean): ReadOnlyTaskItem {
  return {
    id: `task-${i}`,
    title: `Báo cáo tiến độ đề tài nghiên cứu khoa học cấp trường số ${i} — giai đoạn ${i % 4}`,
    status: "In Progress",
    priority: "High",
    dueDateIso: new Date(Date.now() + i * 3_600_000).toISOString(),
    dueLabel: `17:00 ngày ${String((i % 28) + 1).padStart(2, "0")}/12`,
    isOverdue: i % 3 === 0,
    isDueSoon48h: i % 3 === 1,
    isBlocked: i % 5 === 0,
    assigneeNames: ["Nguyễn Văn An", "Trần Thị Bình"],
    groupNames: ["Phòng Khoa học Công nghệ"],
    creatorName: "Lê Văn Cường",
    blockedByTitles: i % 5 === 0 ? ["Chờ phê duyệt kinh phí"] : [],
    isMine: mine,
  };
}

function bigTasksBriefing(): TasksBriefing {
  const items = Array.from({ length: 40 }, (_, i) => fakeTask(i, i % 2 === 0));
  return {
    mine: { open: 20, overdue: 7, dueWithin48h: 6 },
    scope: { open: 340, overdue: 51, dueWithin48h: 38 },
    scopeLabel: "toàn hệ thống",
    hasWiderScope: true,
    overdue: items.slice(0, 10),
    dueWithin48h: items.slice(10, 20),
    dueWithin7d: items.slice(20, 30),
    blocked: items.slice(30, 36),
    inReview: items.slice(36, 40),
    otherOpen: [],
  };
}

describe("ai-chat compact context snapshot", () => {
  it("keeps exact mine/scope counts and fits a small-model character budget", () => {
    const snapshot = buildCompactContextSnapshot({
      nowLabel: "15:00 ngày 17/12",
      user: { fullName: "Admin UTT", role: "admin", department: "Ban Giám hiệu" },
      window: { date: "2026-12-17", label: "cả ngày", minCapacity: undefined },
      tasks: bigTasksBriefing(),
      rooms: null,
      equipment: null,
      account: null,
    });

    const fitted = fitSnapshotToBudget(snapshot, 3000);
    expect(fitted.json.length).toBeLessThanOrEqual(3000);
    expect(fitted.trimmed).toBe(true);
    expect(fitted.snapshot.tasks?.summary).toContain("20 việc đang mở");
    expect(fitted.snapshot.tasks?.summary).toContain("tổng cộng 340 việc đang mở");
    expect(fitted.snapshot.tasks?.viecCuaBanDaQuaHan.length).toBeGreaterThan(0);
    // Internal ids must never be sent to the model
    expect(fitted.json).not.toContain("task-1");
  });

  it("does not trim when the snapshot already fits", () => {
    const snapshot = buildCompactContextSnapshot({
      nowLabel: "15:00 ngày 17/12",
      user: { fullName: "A", role: "lecturer", department: "Khoa CNTT" },
      window: { date: "2026-12-17", label: "cả ngày" },
      tasks: null,
      rooms: null,
      equipment: null,
      account: null,
    });
    const fitted = fitSnapshotToBudget(snapshot, 7000);
    expect(fitted.trimmed).toBe(false);
  });
});

describe("ai-chat llm-client", () => {
  const baseCfg: AiLlmConfig = {
    baseUrl: "http://ai.test/v1",
    model: "qwen2.5:7b",
    apiKey: "local",
    timeoutMs: 5000,
    maxTokens: 800,
    maxContextChars: 7000,
    jsonMode: true,
  };

  beforeEach(() => {
    resetLlmReachabilityCacheForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("reads Ollama style configuration from env", () => {
    vi.stubEnv("AI_CHAT_BASE_URL", "http://100.127.32.13:11434/v1/");
    vi.stubEnv("AI_CHAT_MODEL", "qwen2.5:7b");
    vi.stubEnv("AI_CHAT_API_KEY", "local");
    vi.stubEnv("AI_CHAT_MAX_CONTEXT_CHARS", "12000");
    const cfg = resolveAiConfig();
    expect(cfg.baseUrl).toBe("http://100.127.32.13:11434/v1");
    expect(cfg.model).toBe("qwen2.5:7b");
    expect(cfg.apiKey).toBe("local");
    expect(cfg.maxContextChars).toBe(12000);
    expect(cfg.jsonMode).toBe(true);
  });

  it("caches an unreachable AI server so later requests fall back immediately", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("connect ETIMEDOUT"));
    vi.stubGlobal("fetch", fetchMock);

    expect(await checkLlmReachable(baseCfg)).toBe(false);
    expect(await checkLlmReachable(baseCfg)).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("treats any HTTP answer from /models as reachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("not found", { status: 404 })));
    expect(await checkLlmReachable(baseCfg)).toBe(true);
  });

  it("retries without response_format when the gateway rejects JSON mode", async () => {
    const okBody = JSON.stringify({
      model: "qwen2.5:7b",
      choices: [{ message: { content: '{"displayText":"Xin chào","spokenText":"Xin chào"}' } }],
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("bad request", { status: 400 }))
      .mockResolvedValueOnce(new Response(okBody, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await callChatCompletion(baseCfg, [{ role: "user", content: "hi" }]);
    expect(result.model).toBe("qwen2.5:7b");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstBody = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    const secondBody = JSON.parse(fetchMock.mock.calls[1][1].body as string);
    expect(firstBody.response_format).toEqual({ type: "json_object" });
    expect(secondBody.response_format).toBeUndefined();
    expect(firstBody.max_tokens).toBe(800);
  });

  it("detects Chinese characters leaking into Vietnamese answers", () => {
    expect(containsCjk("Bạn có 3 công việc quá hạn")).toBe(false);
    expect(containsCjk("Bạn có 3 công việc 已经 quá hạn")).toBe(true);
  });
});

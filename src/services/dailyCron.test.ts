import { beforeEach, describe, expect, it, vi } from "vitest";

const { cronScheduleMock, sendMailMock, userFindManyMock, taskFindManyMock, eventFindManyMock } = vi.hoisted(() => ({
  cronScheduleMock: vi.fn(),
  sendMailMock: vi.fn().mockResolvedValue({ messageId: "test-msg-1" }),
  userFindManyMock: vi.fn(),
  taskFindManyMock: vi.fn(),
  eventFindManyMock: vi.fn(),
}));

vi.mock("node-cron", () => ({
  default: {
    schedule: cronScheduleMock,
  },
}));

vi.mock("nodemailer", () => ({
  default: {
    createTransport: vi.fn(() => ({
      sendMail: sendMailMock,
    })),
    createTestAccount: vi.fn().mockResolvedValue({ user: "test", pass: "pass" }),
    getTestMessageUrl: vi.fn(() => "https://ethereal.test/msg"),
  },
}));

vi.mock("../lib/prisma", () => ({
  prisma: {
    user: {
      findMany: userFindManyMock,
    },
    task: {
      findMany: taskFindManyMock,
      deleteMany: vi.fn(),
    },
    event: {
      findMany: eventFindManyMock,
    },
  },
}));

vi.mock("./meetingReminder", () => ({
  runMeetingReminders: vi.fn(),
}));

vi.mock("./deadlineReminder", () => ({
  runDeadlineReminders: vi.fn(),
}));

import { generateWeeklyBriefings, initCronJobs } from "./dailyCron";

describe("initCronJobs (weekly Monday 07:30 AM email schedule)", () => {
  it("registers weekly Monday 07:30 AM cron (30 7 * * 1) and does not register daily 07:30 AM cron (30 7 * * *)", () => {
    initCronJobs();

    const scheduledExpressions = cronScheduleMock.mock.calls.map((call) => call[0]);
    expect(scheduledExpressions).toContain("30 7 * * 1");
    expect(scheduledExpressions).not.toContain("30 7 * * *");
  });
});

describe("generateWeeklyBriefings (weekly Monday 07:30 AM email toggle)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SMTP_HOST = "smtp.test.local";
  });

  it("queries only users with dailyBriefingEnabled: true and emailEnabled: true", async () => {
    userFindManyMock.mockResolvedValue([]);

    const count = await generateWeeklyBriefings({ interMailDelayMs: 0 });

    expect(count).toBe(0);
    expect(userFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          disabled: false,
          emailEnabled: true,
          dailyBriefingEnabled: true,
        }),
      }),
    );
  });

  it("sends weekly reminder bounded to 7-day events only to opted-in users and skips opted-out or admin users", async () => {
    userFindManyMock.mockResolvedValue([
      {
        id: "u-opted-in",
        name: "Nguyễn Văn <A>",
        email: "nguyenvana@utt.edu.vn",
        role: "Employee",
        pvcRole: null,
        orgUnitId: "org-1",
        emailEnabled: true,
        dailyBriefingEnabled: true,
        disabled: false,
      },
      {
        id: "u-opted-out",
        name: "Trần Thị B",
        email: "tranthib@utt.edu.vn",
        role: "Employee",
        pvcRole: null,
        orgUnitId: "org-1",
        emailEnabled: true,
        dailyBriefingEnabled: false,
        disabled: false,
      },
      {
        id: "u-admin",
        name: "System Admin",
        email: "admin@utt.edu.vn",
        role: "Admin",
        pvcRole: "Admin",
        orgUnitId: null,
        emailEnabled: true,
        dailyBriefingEnabled: true,
        disabled: false,
      },
    ]);

    taskFindManyMock.mockResolvedValue([
      {
        id: "t-1",
        title: "Báo cáo <Khẩn>",
        status: "In Progress",
        dueDate: new Date("2026-11-10T09:00:00Z"),
        assignees: [{ id: "u-opted-in" }],
        subtasks: [],
      },
    ]);
    eventFindManyMock.mockResolvedValue([]);

    const count = await generateWeeklyBriefings({ interMailDelayMs: 0 });

    expect(count).toBe(1);
    expect(eventFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          startTime: expect.objectContaining({
            gte: expect.any(Date),
            lte: expect.any(Date),
          }),
        }),
      }),
    );
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "nguyenvana@utt.edu.vn",
        subject: expect.stringContaining("[UTT-Smart] Nhắc việc đầu tuần"),
        html: expect.stringContaining("Báo cáo &lt;Khẩn&gt;"),
      }),
    );
    expect(sendMailMock.mock.calls[0][0].html).toContain("Nguyễn Văn &lt;A&gt;");
  });
});

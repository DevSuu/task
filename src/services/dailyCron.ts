import cron from "node-cron";
import nodemailer from "nodemailer";

import { SYSTEM_EMAIL_FROM } from "../lib/emailIdentity";
import { prisma } from "../lib/prisma";
import { runMeetingReminders } from "./meetingReminder";
import { runDeadlineReminders } from "./deadlineReminder";
import {
  APP_TIMEZONE,
  APP_TIMEZONE_LABEL,
  ensureServerTimezone,
  formatDateInAppTimezone,
} from "../lib/timezone";

let isInitialized = false;

export function initCronJobs() {
  if (isInitialized) return;
  isInitialized = true;
  ensureServerTimezone();

  console.log(
    `Centralized Notification Daemon Activated. Listening for Weekly Monday 07:30 AM Cron Target (${APP_TIMEZONE_LABEL}).`,
  );

  cron.schedule(
    "30 7 * * 1",
    async () => {
      console.log(
        `Weekly Monday 07:30 AM Cron Target Intercepted (${APP_TIMEZONE_LABEL}). Commencing Weekly Task Reminders...`,
      );
      try {
        await generateWeeklyBriefings();
        console.log("Weekly Task Reminders successfully completed.");
      } catch (error) {
        console.error("Cron Target Execution Failure:", error);
      }
    },
    { timezone: APP_TIMEZONE },
  );

  cron.schedule(
    "0 * * * *",
    async () => {
      console.log("[Recycle Bin Cron] Starting hourly purge cycle...");
      try {
        const result = await purgeOldTrashedTasks();
        console.log(
          `[Recycle Bin Cron] Purge cycle completed. Removed ${result.count} stale tasks.`,
        );
      } catch (error) {
        console.error("[Recycle Bin Cron] Purge cycle failure:", error);
      }
    },
    { timezone: APP_TIMEZONE },
  );

  // Meeting reminder: every minute, finds events starting in 30-31 min and notifies attendees.
  cron.schedule(
    "* * * * *",
    async () => {
      try {
        await runMeetingReminders();
      } catch (error) {
        console.error("[Meeting Reminder Cron] Failure:", error);
      }
    },
    { timezone: APP_TIMEZONE },
  );

  // Booking auto-expiry: every minute, cancels unconfirmed/expired scheduled bookings,
  // completes active bookings whose endsAt has passed, and releases machines to available.
  cron.schedule(
    "* * * * *",
    async () => {
      try {
        const { cleanupExpiredBookings } = await import("@/lib/booking-expiry");
        const res = await cleanupExpiredBookings();
        if (res.canceledCount > 0 || res.completedCount > 0 || res.releasedMachinesCount > 0) {
          console.log(
            `[Booking Expiry Cron] Released: ${res.canceledCount} canceled, ${res.completedCount} completed, ${res.releasedMachinesCount} machines set available.`
          );
        }
      } catch (error) {
        console.error("[Booking Expiry Cron] Failure:", error);
      }
    },
    { timezone: APP_TIMEZONE },
  );

  // Daily deadline reminder at 07:00 Bangkok: notifies creator + assignees of any task whose
  // dueDate falls within the next 24h. Each task is reminded exactly once (Activity dedup).
  cron.schedule(
    "0 7 * * *",
    async () => {
      try {
        await runDeadlineReminders();
      } catch (error) {
        console.error("[Deadline Reminder Cron] Failure:", error);
      }
    },
    { timezone: APP_TIMEZONE },
  );
}

async function purgeOldTrashedTasks() {
  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

  return prisma.task.deleteMany({
    where: {
      deletedAt: {
        lte: twentyFourHoursAgo,
      },
    },
  });
}

let cachedBriefingTransporter: nodemailer.Transporter | null = null;

async function getBriefingTransporter() {
  if (cachedBriefingTransporter) return cachedBriefingTransporter;

  if (process.env.SMTP_HOST) {
    cachedBriefingTransporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || "587", 10),
      secure: process.env.SMTP_SECURE === "true",
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
    return cachedBriefingTransporter;
  }

  // Dev fallback: create the Ethereal test account once and reuse it instead of
  // hitting Ethereal's API on every cron tick.
  const testAccount = await nodemailer.createTestAccount();
  cachedBriefingTransporter = nodemailer.createTransport({
    host: "smtp.ethereal.email",
    port: 587,
    secure: false,
    auth: { user: testAccount.user, pass: testAccount.pass },
  });
  return cachedBriefingTransporter;
}

function getRsvpBadgeHtml(status: string, isOrganizer: boolean): string {
  if (isOrganizer) {
    return `<span style="display:inline-block;padding:2px 6px;border-radius:4px;font-size:12px;font-weight:bold;background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;">Người tổ chức</span>`;
  }
  switch (status) {
    case "ACCEPTED":
      return `<span style="display:inline-block;padding:2px 6px;border-radius:4px;font-size:12px;font-weight:bold;background:#ecfdf5;color:#047857;border:1px solid #a7f3d0;">Đồng ý</span>`;
    case "DECLINED":
      return `<span style="display:inline-block;padding:2px 6px;border-radius:4px;font-size:12px;font-weight:bold;background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;">Từ chối</span>`;
    case "TENTATIVE":
      return `<span style="display:inline-block;padding:2px 6px;border-radius:4px;font-size:12px;font-weight:bold;background:#fffbeb;color:#b45309;border:1px solid #fde68a;">Có thể</span>`;
    case "PENDING":
    default:
      return `<span style="display:inline-block;padding:2px 6px;border-radius:4px;font-size:12px;font-weight:bold;background:#f8fafc;color:#475569;border:1px solid #e2e8f0;">Chờ xác nhận</span>`;
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function generateWeeklyBriefings(options: { interMailDelayMs?: number } = {}) {
  const interMailDelayMs = options.interMailDelayMs ?? 12000;
  ensureServerTimezone();

  const users = await prisma.user.findMany({
    where: {
      role: { not: "Admin", mode: "insensitive" },
      disabled: false,
      emailEnabled: true,
      dailyBriefingEnabled: true,
      email: { not: null },
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      pvcRole: true,
      orgUnitId: true,
      emailEnabled: true,
      dailyBriefingEnabled: true,
      disabled: true,
    },
  });

  const transporter = await getBriefingTransporter();

  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const endOfWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  endOfWeek.setHours(23, 59, 59, 999);

  let dispatched = 0;

  for (const user of users) {
    if (!user.email || user.disabled || user.emailEnabled === false || user.dailyBriefingEnabled === false) continue;

    // Do not send weekly reminder emails to admin accounts
    const isAdminAccount =
      user.role?.trim().toLowerCase() === "admin" ||
      user.pvcRole?.trim().toLowerCase() === "admin" ||
      user.email.toLowerCase().startsWith("admin@") ||
      user.email.toLowerCase().startsWith("admin.") ||
      user.email.toLowerCase() === "admin@utt.edu.vn";

    if (isAdminAccount) {
      continue;
    }

    const candidateTasks = await prisma.task.findMany({
      where: {
        status: { not: "Done" },
        deletedAt: null,
        isArchived: false,
        OR: [
          { assignees: { some: { id: user.id } } },
          { subtasks: { some: { assigneeId: user.id } } },
        ],
      },
      include: {
        assignees: { select: { id: true } },
        subtasks: {
          orderBy: { createdAt: "asc" },
        },
      },
    });

    const briefingItems: Array<{ title: string; status: string; dueDate: Date | null }> = [];

    for (const task of candidateTasks) {
      const userSubtasks = task.subtasks.filter((s) => s.assigneeId === user.id);
      const isDirectAssignee = task.assignees.some((a) => a.id === user.id);

      if (userSubtasks.length > 0) {
        const unfinished = userSubtasks.filter((s) => !s.isCompleted);
        if (unfinished.length > 0) {
          for (const subtask of unfinished) {
            const cleanSubTitle = subtask.title.replace(/<[^>]*>/g, "").trim();
            briefingItems.push({
              title: `📋 [Checklist] ${cleanSubTitle} (Thẻ: ${task.title})`,
              status: "In Progress",
              dueDate: subtask.dueDate,
            });
          }
        } else if (isDirectAssignee) {
          // If the user has completed all their subtasks, but is still a direct assignee of the parent task, show the parent task
          briefingItems.push({
            title: task.title,
            status: task.status,
            dueDate: task.dueDate,
          });
        }
      } else {
        if (isDirectAssignee) {
          briefingItems.push({
            title: task.title,
            status: task.status,
            dueDate: task.dueDate,
          });
        }
      }
    }

    const dueBucket = (item: { status: string; dueDate: Date | null }) => {
      const isReviewState = ["Review", "External Review"].includes(item.status);
      if (isReviewState || !item.dueDate) return 3;
      const dueMs = new Date(item.dueDate).getTime();
      if (dueMs < startOfToday.getTime()) return 0; // overdue
      if (dueMs <= endOfWeek.getTime()) return 1; // due within next 7 days
      return 2; // later deadline
    };

    briefingItems.sort((a, b) => {
      const bucketDiff = dueBucket(a) - dueBucket(b);
      if (bucketDiff !== 0) return bucketDiff;
      if (a.dueDate && b.dueDate) {
        return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
      }
      return 0;
    });

    const overdueCount = briefingItems.filter((item) => dueBucket(item) === 0).length;
    const dueThisWeekCount = briefingItems.filter((item) => dueBucket(item) === 1).length;

    const upcomingEvents = await prisma.event.findMany({
      where: {
        startTime: { gte: now, lte: endOfWeek },
        OR: [
          { organizerId: user.id },
          { attendees: { some: { id: user.id } } },
          { attendeeGroups: { some: { id: { in: user.orgUnitId ? [user.orgUnitId] : [] } } } },
        ],
      },
      include: {
        rsvps: {
          where: { userId: user.id },
          select: { status: true },
        },
      },
      orderBy: { startTime: "asc" },
      take: 15,
    });

    if (briefingItems.length === 0 && upcomingEvents.length === 0) continue;

    let taskHtml =
      '<tr><td style="padding:10px;text-align:center;color:#64748b;font-style:italic;" colspan="3">Không có công việc tồn đọng nào được giao trong tuần này.</td></tr>';
    if (briefingItems.length > 0) {
      taskHtml = briefingItems
        .map((item) => {
          const isReviewState = ["Review", "External Review"].includes(item.status);
          const due = (item.dueDate && !isReviewState)
            ? formatDateInAppTimezone(new Date(item.dueDate), "vi-VN")
            : "-";
          const bucket = dueBucket(item);
          const dueStyle =
            bucket === 0
              ? "color:#ef4444;font-weight:bold;"
              : bucket === 1
                ? "color:#d97706;font-weight:600;"
                : "";

          return `
            <tr>
              <td style="padding:10px;border-bottom:1px solid #e2e8f0;${dueStyle}">${escapeHtml(item.title)}</td>
              <td style="padding:10px;border-bottom:1px solid #e2e8f0;">${escapeHtml(item.status)}</td>
              <td style="padding:10px;border-bottom:1px solid #e2e8f0;${dueStyle}">${due}</td>
            </tr>
          `;
        })
        .join("");
    }

    let eventHtml =
      '<tr><td style="padding:10px;text-align:center;color:#64748b;font-style:italic;" colspan="3">Không có lịch họp hay sự kiện nào trong 7 ngày tới.</td></tr>';
    if (upcomingEvents.length > 0) {
      eventHtml = upcomingEvents
        .map((event) => {
          const start = formatDateInAppTimezone(new Date(event.startTime), "vi-VN", {
            weekday: "short",
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          });
          const durationMs =
            new Date(event.endTime).getTime() - new Date(event.startTime).getTime();
          const hours = (durationMs / (1000 * 60 * 60)).toFixed(1);

          const isOrganizer = event.organizerId === user.id;
          const userRsvp = event.rsvps?.[0]?.status || "PENDING";
          const statusBadge = getRsvpBadgeHtml(userRsvp, isOrganizer);

          return `
            <tr>
              <td style="padding:10px;border-bottom:1px solid #e2e8f0;">${escapeHtml(event.title)}</td>
              <td style="padding:10px;border-bottom:1px solid #e2e8f0;">${start} (${hours}h)</td>
              <td style="padding:10px;border-bottom:1px solid #e2e8f0;">${statusBadge}</td>
            </tr>
          `;
        })
        .join("");
    }

    const userName = escapeHtml(user.name || user.email || "bạn");
    const weekRangeLabel = `${formatDateInAppTimezone(now, "vi-VN")} - ${formatDateInAppTimezone(endOfWeek, "vi-VN")}`;
    const emailHtml = `
      <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 620px; margin: 0 auto; background: white; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1);">
        <div style="background: #1e293b; color: white; padding: 20px; text-align: center;">
          <h2 style="margin: 0; font-size: 22px;">UTT-Smart | TaskFlow</h2>
          <p style="margin: 5px 0 0; color: #94a3b8; font-size: 14px;">Bản tin Nhắc việc &amp; Lịch trình Đầu tuần</p>
        </div>
        <div style="padding: 20px;">
          <p style="font-size: 16px; color: #334155;">Xin chào <strong>${userName}</strong>,</p>
          <p style="color: #64748b; font-size: 14px;">Đây là bản tổng hợp nhắc việc &amp; lịch trình 7 ngày tới (${weekRangeLabel}), được gửi định kỳ vào 07:30 sáng Thứ Hai hằng tuần (${APP_TIMEZONE_LABEL}).</p>

          <table style="width: 100%; border-collapse: separate; border-spacing: 8px; margin: 16px 0 22px;">
            <tr>
              <td style="width: 25%; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px; text-align: center;">
                <div style="font-size: 18px; font-weight: 700; color: #0f172a;">${briefingItems.length}</div>
                <div style="font-size: 11px; color: #64748b;">Tổng việc chưa xong</div>
              </td>
              <td style="width: 25%; background: #fffbeb; border: 1px solid #fde68a; border-radius: 6px; padding: 10px; text-align: center;">
                <div style="font-size: 18px; font-weight: 700; color: #d97706;">${dueThisWeekCount}</div>
                <div style="font-size: 11px; color: #b45309;">Đến hạn tuần này</div>
              </td>
              <td style="width: 25%; background: #fef2f2; border: 1px solid #fecaca; border-radius: 6px; padding: 10px; text-align: center;">
                <div style="font-size: 18px; font-weight: 700; color: #dc2626;">${overdueCount}</div>
                <div style="font-size: 11px; color: #b91c1c;">Quá hạn</div>
              </td>
              <td style="width: 25%; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 6px; padding: 10px; text-align: center;">
                <div style="font-size: 18px; font-weight: 700; color: #1d4ed8;">${upcomingEvents.length}</div>
                <div style="font-size: 11px; color: #1e40af;">Lịch họp 7 ngày tới</div>
              </td>
            </tr>
          </table>

          <h3 style="color: #0f172a; border-bottom: 2px solid #f97316; padding-bottom: 5px; margin-top: 20px;">📌 Công việc cần xử lý trong tuần</h3>
          <table style="width: 100%; border-collapse: collapse; font-size: 14px; text-align: left; color: #334155;">
            <thead>
              <tr style="background: #f1f5f9;">
                <th style="padding: 10px; border-bottom: 2px solid #cbd5e1;">Công việc</th>
                <th style="padding: 10px; border-bottom: 2px solid #cbd5e1;">Trạng thái</th>
                <th style="padding: 10px; border-bottom: 2px solid #cbd5e1;">Hạn xử lý</th>
              </tr>
            </thead>
            <tbody>${taskHtml}</tbody>
          </table>

          <h3 style="color: #0f172a; border-bottom: 2px solid #f97316; padding-bottom: 5px; margin-top: 28px;">📅 Lịch họp &amp; Sự kiện 7 ngày tới</h3>
          <table style="width: 100%; border-collapse: collapse; font-size: 14px; text-align: left; color: #334155;">
            <thead>
              <tr style="background: #f1f5f9;">
                <th style="padding: 10px; border-bottom: 2px solid #cbd5e1;">Sự kiện</th>
                <th style="padding: 10px; border-bottom: 2px solid #cbd5e1;">Thời gian</th>
                <th style="padding: 10px; border-bottom: 2px solid #cbd5e1;">Trạng thái</th>
              </tr>
            </thead>
            <tbody>${eventHtml}</tbody>
          </table>

          <p style="margin-top: 28px; font-size: 12px; color: #94a3b8; text-align: center;">Bạn có thể bật/tắt email nhắc việc 07:30 sáng Thứ Hai hằng tuần tại biểu tượng Chuông thông báo (🔔) trên hệ thống.</p>
        </div>
      </div>
    `;

    if (!user.email) continue;

    try {
      const info = await transporter.sendMail({
        from: SYSTEM_EMAIL_FROM,
        to: user.email,
        subject: `[UTT-Smart] Nhắc việc đầu tuần (${weekRangeLabel})`,
        html: emailHtml,
      });

      if (!process.env.SMTP_HOST) {
        console.log(
          `[TEST-CRON] Dispatched to ${user.email} -> ${nodemailer.getTestMessageUrl(info)}`,
        );
      }
      dispatched++;

      // Introduce a 12-second delay between emails to adhere to Gmail SMTP rate limits (5 emails/minute)
      if (interMailDelayMs > 0) {
        await sleep(interMailDelayMs);
      }
    } catch (emailError) {
      console.error(`Failed to send weekly reminder email to ${user.email}:`, emailError);
    }
  }

  console.log(`Successfully dispatched weekly summaries to ${dispatched} total units.`);
  return dispatched;
}

export const generateDailyBriefings = generateWeeklyBriefings;

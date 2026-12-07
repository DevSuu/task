import { prisma } from "../lib/prisma";
import { NotificationEngine } from "../lib/NotificationEngine";

/**
 * Daily-at-07:00-Bangkok deadline reminder.
 *
 * Sends a single chuông + push to creator and assignees of every task whose dueDate falls
 * between "now" and "end of tomorrow". The cron schedule is owned by `dailyCron.ts`; this
 * file just exports the worker.
 *
 * Dedup: we write an Activity row with actionText === REMINDER_MARKER and skip any task that
 * already has one. So the reminder fires exactly once per task, ever — matching the spec
 * "gửi thông báo duy nhất 1 lần và những lần sau ko gửi nữa".
 */

const REMINDER_MARKER = "DEADLINE_24H_REMINDER";

export async function runDeadlineReminders() {
  const now = new Date();
  const endOfTomorrow = new Date(now);
  endOfTomorrow.setHours(23, 59, 59, 999);
  endOfTomorrow.setDate(endOfTomorrow.getDate() + 1);

  // We need a userId to attach the dedup Activity row.
  const systemUser = await prisma.user.findFirst({ where: { role: "Admin" }, select: { id: true } });
  if (!systemUser) {
    console.warn("[Deadline Reminder] No Admin user found; skipping run to keep dedup honest.");
    return;
  }

  // 1. PROCESS SUBTASK DEADLINES (FIRST CLASS CITIZENS)
  const subtaskCandidates = await prisma.subtask.findMany({
    where: {
      isCompleted: false,
      dueDate: { gte: now, lte: endOfTomorrow },
      assigneeId: { not: null },
      task: { deletedAt: null }
    },
    select: {
      id: true,
      title: true,
      dueDate: true,
      assigneeId: true,
      taskId: true,
      task: { select: { title: true } }
    }
  });

  for (const subtask of subtaskCandidates) {
    const subtaskMarker = `${REMINDER_MARKER}_SUBTASK_${subtask.id}`;
    const alreadyFired = await prisma.activity.findFirst({
      where: { taskId: subtask.taskId, actionText: subtaskMarker },
      select: { id: true },
    });
    if (alreadyFired) continue;

    const dueLocal = subtask.dueDate
      ? new Intl.DateTimeFormat("vi-VN", {
          timeZone: "Asia/Bangkok",
          day: "numeric",
          month: "numeric",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }).format(subtask.dueDate)
      : "";
    const cleanSubTitle = subtask.title.replace(/<[^>]*>/g, '').trim();
    const body = `Nhiệm vụ con "${cleanSubTitle}" trong thẻ "${subtask.task.title}" sắp đến hạn lúc ${dueLocal}. Bạn còn dưới 24 giờ để xử lý.`;

    try {
      await NotificationEngine.send({
        userId: subtask.assigneeId!,
        taskId: subtask.taskId,
        title: "⏰ Nhiệm vụ con sắp đến hạn",
        body,
        type: "DEADLINE_REMINDER",
      });
      
      await prisma.activity.create({
        data: { taskId: subtask.taskId, userId: systemUser.id, actionText: subtaskMarker },
      });
    } catch (err) {
      console.error("[Deadline Reminder] Subtask notify failed", err);
    }
  }

  // 2. PROCESS PARENT TASK DEADLINES (WITH EXCLUSION FILTERS)
  const candidates = await prisma.task.findMany({
    where: {
      status: { not: "Done" },
      deletedAt: null,
      dueDate: { gte: now, lte: endOfTomorrow },
    },
    select: {
      id: true,
      title: true,
      dueDate: true,
      creatorId: true,
      assignees: { select: { id: true } },
    },
  });

  if (candidates.length === 0) return;

  for (const task of candidates) {
    const alreadyFired = await prisma.activity.findFirst({
      where: { taskId: task.id, actionText: REMINDER_MARKER },
      select: { id: true },
    });
    if (alreadyFired) continue;

    const recipients = new Set<string>();
    if (task.creatorId) {
      recipients.add(task.creatorId);
    }
    
    // Smart Filter: Exclude users who have finished their specific subtasks in the task
    for (const a of task.assignees) {
      const unfinishedSubtasksForUser = await prisma.subtask.count({
        where: {
          taskId: task.id,
          assigneeId: a.id,
          isCompleted: false
        }
      });
      const totalSubtasksForUser = await prisma.subtask.count({
        where: {
          taskId: task.id,
          assigneeId: a.id
        }
      });
      
      // If user has subtasks and all are completed, they won't receive the parent deadline reminder spam
      if (totalSubtasksForUser > 0 && unfinishedSubtasksForUser === 0) {
        continue;
      }
      recipients.add(a.id);
    }

    if (recipients.size === 0) {
      // Still mark fired so we don't keep checking this task forever.
      await prisma.activity.create({
        data: { taskId: task.id, userId: systemUser.id, actionText: REMINDER_MARKER },
      }).catch(() => undefined);
      continue;
    }

    const dueLocal = task.dueDate
      ? new Intl.DateTimeFormat("vi-VN", {
          timeZone: "Asia/Bangkok",
          day: "numeric",
          month: "numeric",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }).format(task.dueDate)
      : "";
    const body = `Nhiệm vụ "${task.title}" đến hạn lúc ${dueLocal}. Bạn còn dưới 24 giờ để xử lý.`;

    for (const userId of Array.from(recipients)) {
      try {
        await NotificationEngine.send({
          userId,
          taskId: task.id,
          title: "⏰ Sắp đến hạn",
          body,
          type: "DEADLINE_REMINDER",
        });
      } catch (err) {
        console.error("[Deadline Reminder] notify failed", err);
      }
    }

    try {
      await prisma.activity.create({
        data: { taskId: task.id, userId: systemUser.id, actionText: REMINDER_MARKER },
      });
    } catch (err) {
      console.error("[Deadline Reminder] failed to log dedup marker", err);
    }
  }
}
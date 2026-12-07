import { prisma } from "@/lib/prisma";
import { sendPushToUser } from "@/services/pushNotification";

const titleMap: Record<string, string> = {
  status: "Cap nhat trang thai",
  timer: "Dong ho thuc thi",
  checklist: "Cap nhat checklist",
  comment: "Binh luan moi",
  attachment: "Tep dinh kem",
  blocker: "Canh bao tac nghen",
  trash: "Thung rac",
  assignment: "Thay doi phan cong",
  default: "Thong bao nhiem vu",
};

const DIGEST_WINDOW_MS = 5 * 60 * 1000;
const DIGEST_TYPE = "TASK_DIGEST";

function getTitleForAction(action: string): string {
  const lower = action.toLowerCase();
  if (lower.includes("status")) return titleMap.status;
  if (lower.includes("timer") || lower.includes("execution")) return titleMap.timer;
  if (lower.includes("checklist")) return titleMap.checklist;
  if (lower.includes("comment")) return titleMap.comment;
  if (lower.includes("attach") || lower.includes("file")) return titleMap.attachment;
  if (lower.includes("block")) return titleMap.blocker;
  if (lower.includes("trash") || lower.includes("recycle")) return titleMap.trash;
  if (lower.includes("assignee")) return titleMap.assignment;
  return titleMap.default;
}

function shouldSendImmediate(action: string) {
  const lower = action.toLowerCase();
  return (
    lower.includes("block") ||
    lower.includes("assigned") ||
    lower.includes("assignee") ||
    lower.includes("assignment") ||
    lower.includes("deadline") ||
    lower.includes("extend") ||
    lower.includes("completed task") ||
    lower.includes("recycle") ||
    lower.includes("trash") ||
    lower.includes("mentioned") ||
    lower.includes("@") ||
    lower.includes("phan cong") ||
    lower.includes("phân công") ||
    lower.includes("tao va phan cong") ||
    lower.includes("tạo và phân công") ||
    lower.includes("priority changed to high") ||
    lower.includes("priority changed to critical")
  );
}

function cleanAndTrim(actionText: string, maxLength: number) {
  const cleanActionText = actionText.replace(/<[^>]+>/g, "").trim();
  return cleanActionText.length > maxLength ? `${cleanActionText.substring(0, maxLength)}...` : cleanActionText;
}

function buildDigestContent(taskTitle: string, actorName: string, actionText: string, count: number) {
  const shortAction = cleanAndTrim(actionText, 80);
  if (count <= 1) return `${actorName} ${shortAction}`;
  return `Task "${taskTitle}" has ${count} updates in the last 5 minutes. Latest: ${actorName} ${shortAction}`;
}

async function upsertTaskDigestNotification({
  userId,
  taskId,
  taskTitle,
  actorName,
  actionText,
}: {
  userId: string;
  taskId: string;
  taskTitle: string;
  actorName: string;
  actionText: string;
}) {
  const windowStart = new Date(Date.now() - DIGEST_WINDOW_MS);
  const existing = await prisma.notification.findFirst({
    where: {
      userId,
      taskId,
      type: DIGEST_TYPE,
      isRead: false,
      createdAt: { gte: windowStart },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, content: true },
  });

  const currentCount = existing?.content.match(/has (\d+) updates/)?.[1];
  const nextCount = existing ? Math.max(2, Number(currentCount || 1) + 1) : 1;
  const content = buildDigestContent(taskTitle, actorName, actionText, nextCount);

  if (existing) {
    return prisma.notification.update({
      where: { id: existing.id },
      data: { content, actionLinkId: taskId },
    });
  }

  return prisma.notification.create({
    data: {
      userId,
      content,
      type: DIGEST_TYPE,
      taskId,
      actionLinkId: taskId,
    },
  });
}

export async function logActivityAndNotify(taskId: string, userId: string, actionText: string) {
  return logActivity(taskId, userId, actionText, { suppressNotifications: false });
}

export async function logActivity(
  taskId: string,
  userId: string,
  actionText: string,
  options: {
    suppressNotifications?: boolean;
    excludeUserIds?: string[];
    deliveryMode?: "auto" | "immediate" | "digest";
  } = {}
) {
  try {
    await prisma.activity.create({
      data: { taskId, userId, actionText },
    });

    if (options.suppressNotifications) return;

    const task = await prisma.task.findUnique({
      where: { id: taskId },
      include: { assignees: true, creator: true },
    });

    if (!task) return;

    const usersToNotify = new Set<string>();
    if (task.creatorId && task.creatorId !== userId) {
      usersToNotify.add(task.creatorId);
    }
    task.assignees.forEach((assignee) => {
      if (assignee.id !== userId) usersToNotify.add(assignee.id);
    });
    options.excludeUserIds?.forEach((excludedUserId) => usersToNotify.delete(excludedUserId));

    if (usersToNotify.size === 0) return;

    const actor = await prisma.user.findUnique({
      where: { id: userId },
      select: { name: true },
    });
    const actorName = actor?.name || "Someone";

    const truncatedText = cleanAndTrim(actionText, 120);
    const notificationContent = `${actorName} ${truncatedText}`;
    const sendImmediate =
      options.deliveryMode === "immediate"
        ? true
        : options.deliveryMode === "digest"
          ? false
          : shouldSendImmediate(actionText);
    const digestByUser = new Map<string, string>();

    if (sendImmediate) {
      await prisma.notification.createMany({
        data: Array.from(usersToNotify).map((id) => ({
          userId: id,
          content: notificationContent,
          type: "INFO",
          taskId,
          actionLinkId: taskId,
        })),
      });
    } else {
      await Promise.all(
        Array.from(usersToNotify).map(async (id) => {
          const digest = await upsertTaskDigestNotification({
            userId: id,
            taskId,
            taskTitle: task.title,
            actorName,
            actionText,
          });
          digestByUser.set(id, digest.content);
        })
      );
    }

    await Promise.all(Array.from(usersToNotify).map(async (targetUserId) => {
      let pushTitle = getTitleForAction(actionText);
      let pushBody = notificationContent;
      let pushTag = `task-${taskId}-${getTitleForAction(actionText)}`;

      if (!sendImmediate) {
        pushTitle = "Task updates";
        pushBody = digestByUser.get(targetUserId) || `Task "${task.title}" has new activity.`;
        pushTag = `task-digest-${taskId}`;
      }

      await sendPushToUser(targetUserId, {
        title: pushTitle,
        body: pushBody,
        icon: "/icon-192x192.png",
        url: `/dashboard?taskId=${encodeURIComponent(taskId)}`,
        tag: pushTag,
      }).catch((err) => console.error("Push dispatch skipped:", err));
    }));
  } catch (error) {
    console.error("Failed to log activity and notify:", error);
  }
}

import { prisma } from "./prisma";
import { sendPushToUser } from "@/services/pushNotification";

// Helper to find leaders for an array of users
export async function getLeadersForUsers(userIds: string[]) {
  const assignees = await prisma.user.findMany({
    where: { id: { in: userIds } },
    include: {
      orgUnit: {
        include: {
          leaders: { select: { userId: true } },
          parent: { include: { leaders: { select: { userId: true } } } },
        },
      },
    },
  });

  const leaders = new Set<string>();

  assignees.forEach((user) => {
    if (user.orgUnit?.managerId) {
      leaders.add(user.orgUnit.managerId);
    }
    user.orgUnit?.leaders.forEach((leader) => leaders.add(leader.userId));
    if (user.orgUnit?.parent?.managerId) {
      leaders.add(user.orgUnit.parent.managerId);
    }
    user.orgUnit?.parent?.leaders.forEach((leader) => leaders.add(leader.userId));
  });

  return Array.from(leaders);
}

export async function resolveMentionRecipientUserIds(html: string, actorId: string) {
  if (!html) return [];

  const mentionRegex = /data-id="([^"]+)"/g;
  const mentionedIds = new Set<string>();
  let match;
  while ((match = mentionRegex.exec(html)) !== null) {
    const id = match[1];
    if (id !== actorId) mentionedIds.add(id);
  }

  if (mentionedIds.size === 0) return [];

  const allIds = Array.from(mentionedIds);
  const [foundUsers, foundOrgs] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: allIds } }, select: { id: true } }),
    prisma.orgUnit.findMany({
      where: { id: { in: allIds } },
      include: { members: { select: { id: true } } },
    }),
  ]);

  const finalUserIds = new Set<string>();
  foundUsers.forEach((user) => finalUserIds.add(user.id));
  foundOrgs.forEach((org) => {
    org.members.forEach((member) => {
      if (member.id !== actorId) finalUserIds.add(member.id);
    });
  });

  return Array.from(finalUserIds);
}

// Map activity types to descriptive titles (localized)
const titleMap: Record<string, string> = {
  assignment: "Giao việc mới 📋",
  status: "Cập nhật trạng thái 🔄",
  milestone: "Mốc quan trọng ✨",
  sla: "Cảnh báo Lịch trình ⏰",
  mention: "Nhắc đến bạn @",
  restoration: "Khôi phục nhiệm vụ ♻️",
  activity: "Thông báo nhiệm vụ 🔔",
  blocker: "Cảnh báo Tắc nghẽn 🛑",
  checklist: "Cập nhật Checklist ✅",
  comment: "Bình luận mới 💬",
  timer: "Đồng hồ thực thi ⏱️",
  meeting: "Lịch họp sắp tới 📅"
};

export const NotificationEngine = {
  // Generic sender for both In-App and Push
  async send({ userId, taskId, title, body, type = "INFO" }: { userId: string, taskId?: string, title: string, body: string, type?: string }) {
    try {
      // 1. Create In-App Notification
      await prisma.notification.create({
        data: {
          userId,
          taskId: taskId || null,
          content: body,
          type
        }
      });

      // 2. Trigger Push Notification asynchronously in the background
      sendPushToUser(userId, {
        title,
        body,
        icon: "/icon-192x192.png",
        url: taskId ? `/dashboard?taskId=${encodeURIComponent(taskId)}` : "/dashboard/calendar",
        tag: taskId ? `task-${taskId}-general` : 'taskflow-default'
      }).catch((err) => console.error("[NotificationEngine] Background push failed:", err));
    } catch (err) {
      console.error("[NotificationEngine] send failed:", err);
    }
  },

  async notifyMeetingInvite({
    eventId,
    organizerId,
    attendeeIds,
    title,
    startTime,
    organizerName,
  }: {
    eventId: string;
    organizerId: string;
    attendeeIds: string[];
    title: string;
    startTime: Date;
    organizerName?: string | null;
  }) {
    const uniqueAttendeeIds = Array.from(new Set(attendeeIds.filter((id) => id && id !== organizerId)));
    const body = `${organizerName || "Someone"} invited you to "${title}" at ${startTime.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`;

    for (const userId of uniqueAttendeeIds) {
      try {
        await prisma.notification.create({
          data: {
            userId,
            content: body,
            type: "MEETING_INVITE",
            actionLinkId: eventId,
          },
        });

        // Trigger Push Notification asynchronously in the background
        sendPushToUser(userId, {
          title: "New meeting invitation",
          body,
          icon: "/icon-192x192.png",
          url: `/dashboard/calendar?eventId=${encodeURIComponent(eventId)}`,
          tag: `meeting-${eventId}`,
        }).catch((err) => console.error("[NotificationEngine] Background meeting push failed:", err));
      } catch (err) {
        console.error("[NotificationEngine] meeting invite failed:", err);
      }
    }
  },
  // Triggered when a new task is created and assigned
  async notifyAssignment(taskId: string, creatorId: string) {
    try {
      const task = await prisma.task.findUnique({
        where: { id: taskId },
        include: { assignees: true, creator: true },
      });
      if (!task || task.assignees.length === 0) return;

      const assigneeIds = task.assignees.map((a) => a.id);

      // Notify Assignees
      for (const id of assigneeIds) {
        if (id !== creatorId) {
          await this.send({
            userId: id,
            taskId,
            title: titleMap.assignment,
            body: `Bạn được giao nhiệm vụ mới: "${task.title}" bởi ${task.creator?.name || 'Hệ thống'}.`
          });
        }
      }
    } catch (err) {
      console.error("Failed to notify assignment:", err);
    }
  },

  // Triggered when task status changes 
  async notifyStatusChange(taskId: string, newStatus: string, actorId: string) {
    try {
      const task = await prisma.task.findUnique({
        where: { id: taskId },
        include: { assignees: true, creator: true },
      });
      if (!task || task.assignees.length === 0) return;

      const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { name: true } });
      const actorName = actor?.name || "Ai đó";
      const assigneeIds = task.assignees.map((a) => a.id);

      // Notify everyone
      for (const id of assigneeIds) {
        if (id !== actorId) {
          await this.send({
            userId: id,
            taskId,
            title: titleMap.status,
            body: `${actorName} đã chuyển trạng thái "${task.title}" sang [${newStatus}]`
          });
        }
      }

      // QA Approval
      if (newStatus === "Review" && task.creatorId && actorId !== task.creatorId) {
        await this.send({
          userId: task.creatorId,
          taskId,
          title: titleMap.status,
          body: `[Yêu cầu Duyệt] Nhiệm vụ "${task.title}" đã được gửi để bạn kiểm tra.`
        });
      }
    } catch (err) {
      console.error("Failed to notify status change:", err);
    }
  },

  // SLA / Cron hooks
  async notifySLA(taskId: string, type: "approaching" | "overdue") {
    try {
      const task = await prisma.task.findUnique({
        where: { id: taskId },
        include: { assignees: true },
      });
      if (!task || task.assignees.length === 0) return;

      const assigneeIds = task.assignees.map((a) => a.id);
      let prefixLabel = type === "overdue" ? "🚨 QUÁ HẠN" : "⚠️ SẮP HẾT HẠN";

      // Notify Assignees
      for (const id of assigneeIds) {
        await this.send({
          userId: id,
          taskId,
          title: titleMap.sla,
          body: `[${prefixLabel}] Nhiệm vụ "${task.title}" đang cần bạn xử lý ngay!`
        });
      }
    } catch (err) {
      console.error("Failed to notify SLA:", err);
    }
  },

  async notifyMentions(html: string, actorId: string, taskId: string, taskTitle: string, context: string) {
    if (!html) return;
    try {
      const mentionRegex = /data-id="([^"]+)"/g;
      const mentionedIds = new Set<string>();
      let match;
      while ((match = mentionRegex.exec(html)) !== null) {
        const id = match[1];
        if (id !== actorId) mentionedIds.add(id);
      }

      if (mentionedIds.size === 0) return;

      const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { name: true } });
      const actorName = actor?.name || 'Ai đó';

      const allIds = Array.from(mentionedIds);
      const [foundUsers, foundOrgs] = await Promise.all([
        prisma.user.findMany({ where: { id: { in: allIds } }, select: { id: true } }),
        prisma.orgUnit.findMany({ 
          where: { id: { in: allIds } }, 
          include: { members: { select: { id: true } } } 
        })
      ]);

      const finalUserIds = new Set<string>();
      foundUsers.forEach(u => finalUserIds.add(u.id));
      foundOrgs.forEach(org => {
        org.members.forEach(m => {
          if (m.id !== actorId) finalUserIds.add(m.id);
        });
      });

      for (const userId of Array.from(finalUserIds)) {
        await this.send({
          userId,
          taskId,
          title: titleMap.mention,
          body: `${actorName} đã nhắc đến bạn trong ${context} của: "${taskTitle}"`
        });
      }
    } catch (err) {
      console.error("[NotificationEngine] Failed to notify mentions:", err);
    }
  },

  async notifyRestoration(taskId: string, actorId: string) {
    try {
      const task = await prisma.task.findUnique({
        where: { id: taskId },
        include: { assignees: true, creator: true },
      });
      if (!task || task.assignees.length === 0) return;

      const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { name: true } });
      const actorName = actor?.name || "Ai đó";

      for (const a of task.assignees) {
        if (a.id !== actorId) {
          await this.send({
            userId: a.id,
            taskId,
            title: titleMap.restoration,
            body: `♻️ Nhiệm vụ "${task.title}" đã được khôi phục từ Thùng rác bởi ${actorName}.`
          });
        }
      }
    } catch (err) {
      console.error("Failed to notify restoration:", err);
    }
  }
};

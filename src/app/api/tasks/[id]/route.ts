import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logActivity, logActivityAndNotify } from "@/lib/activityLogger";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  canMutateTask,
  canMutateTaskInBoard,
  canMutateTaskInCalendar,
  canReadTask,
  canReadTaskInBoard,
  canReadTaskInCalendar,
  getMentionableOrgUnitIds,
  isCurrentAdmin,
} from "@/lib/authz";

import { NotificationEngine, resolveMentionRecipientUserIds } from "@/lib/NotificationEngine";
import emitter from "@/lib/eventEmitter";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const context = new URL(request.url).searchParams.get("context");
  const access = context === "board"
    ? await canReadTaskInBoard(session.user, id)
    : context === "calendar"
      ? await canReadTaskInCalendar(session.user, id)
      : await canReadTask(session.user, id);
  if (!access.found) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const task = await prisma.task.findUnique({
    where: { id },
    include: {
      assignees: { select: { id: true, name: true, email: true, role: true, orgUnitId: true } },
      assigneeGroups: { select: { id: true, name: true, parent: { select: { name: true } } } },
      creator: { select: { id: true, name: true, email: true, orgUnit: { select: { name: true } } } },
      boards: { where: { userId: session.user.id }, select: { id: true, name: true } },
      _count: { select: { comments: true } },
      blockedBy: { select: { id: true, title: true, status: true } },
      subtasks: { select: { id: true, isCompleted: true } },
    },
  });

  if (!task) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(task);
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const context = new URL(request.url).searchParams.get("context");
    const access = context === "board"
      ? await canMutateTaskInBoard(session.user, id)
      : context === "calendar"
        ? await canMutateTaskInCalendar(session.user, id)
        : await canMutateTask(session.user, id);
    if (!access.found) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const body = await request.json();
    const { title, description, status, priority, taskType, assigneeIds, assigneeGroupIds, dueDate, estimatedHours, loggedHours, addBlockerId, removeBlockerId, addBoardId, removeBoardId, isPrivate, isArchived, pendingDueDate, approveExtension, rejectExtension } = body;

    const oldTask = await prisma.task.findUnique({ where: { id }, include: { assignees: true, assigneeGroups: true } });
    if (!oldTask) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const requestedBoardIds = [addBoardId, removeBoardId].filter((value): value is string => typeof value === "string" && value.length > 0);
    if ((addBoardId !== undefined && typeof addBoardId !== "string") || (removeBoardId !== undefined && typeof removeBoardId !== "string")) {
      return NextResponse.json({ error: "Invalid board id" }, { status: 400 });
    }
    if (requestedBoardIds.length > 0) {
      const uniqueBoardIds = Array.from(new Set(requestedBoardIds));
      const ownedBoardCount = await prisma.board.count({ where: { id: { in: uniqueBoardIds }, userId: session.user.id } });
      if (ownedBoardCount !== uniqueBoardIds.length) {
        return NextResponse.json({ error: "Forbidden board access" }, { status: 403 });
      }
    }

    const requestedBlockerIds = [addBlockerId, removeBlockerId].filter((value): value is string => typeof value === "string" && value.length > 0);
    if ((addBlockerId !== undefined && typeof addBlockerId !== "string") || (removeBlockerId !== undefined && typeof removeBlockerId !== "string")) {
      return NextResponse.json({ error: "Invalid blocker id" }, { status: 400 });
    }
    for (const blockerId of Array.from(new Set(requestedBlockerIds))) {
      const blockerAccess = context === "board"
        ? await canReadTaskInBoard(session.user, blockerId)
        : context === "calendar"
          ? await canReadTaskInCalendar(session.user, blockerId)
          : await canReadTask(session.user, blockerId);
      if (!blockerAccess.found) return NextResponse.json({ error: "Blocker not found" }, { status: 404 });
      if (!blockerAccess.allowed) return NextResponse.json({ error: "Forbidden blocker access" }, { status: 403 });
    }

    // Handle mentions dynamically if description is updated
    const mentionedIds = new Set<string>();
    let validMentionedUserIds: string[] = [];
    let validMentionedOrgIds: string[] = [];
    
    if (description) {
      const regex = /data-id="([^"]+)"/g;
      let match;
      while ((match = regex.exec(description)) !== null) {
        mentionedIds.add(match[1]);
      }
      
      const allMentionedIds = Array.from(mentionedIds);
      if (allMentionedIds.length > 0) {
        const foundUsers = await prisma.user.findMany({ where: { id: { in: allMentionedIds } }, select: { id: true } });
        validMentionedUserIds = foundUsers.map(u => u.id);
        
        const mentionableOrgIds = await getMentionableOrgUnitIds(session.user.id);
        const foundOrgs = await prisma.orgUnit.findMany({ where: { id: { in: allMentionedIds.filter(mentionId => mentionableOrgIds.includes(mentionId)) } }, select: { id: true } });
        validMentionedOrgIds = foundOrgs.map(o => o.id);
      }
    }
    
    const taskData: any = {
      ...(title !== undefined && { title }),
      ...(description !== undefined && { description }),
      ...(status !== undefined && { status }),
      ...(taskType !== undefined && { taskType }),
      ...(priority !== undefined && { priority }),
      ...(estimatedHours !== undefined && { estimatedHours: Number(estimatedHours) }),
      ...(loggedHours !== undefined && { loggedHours: Number(loggedHours) }),
      ...(isPrivate !== undefined && { isPrivate }),
      ...(isArchived !== undefined && { isArchived }),
      ...(addBlockerId !== undefined && { blockedBy: { connect: { id: addBlockerId } } }),
      ...(removeBlockerId !== undefined && { blockedBy: { disconnect: { id: removeBlockerId } } }),
      ...(addBoardId !== undefined && { boards: { connect: { id: addBoardId } } }),
      ...(removeBoardId !== undefined && { boards: { disconnect: { id: removeBoardId } } }),
    };

    if (status !== undefined && oldTask && oldTask.status !== status) {
        const now = new Date();
        const deltaMs = now.getTime() - new Date(oldTask.lastStatusChangeAt).getTime();
        const deltaSec = Math.max(0, Math.floor(deltaMs / 1000));
        const addRunningTimerHours = () => {
          if (!oldTask.timerStartedAt) return oldTask.loggedHours || 0;
          const timerMs = Math.max(0, now.getTime() - oldTask.timerStartedAt.getTime());
          return (oldTask.loggedHours || 0) + timerMs / (1000 * 60 * 60);
        };
        
        if (oldTask.status === "Pending") taskData.pendingDurationMs = { increment: deltaSec };
        else if (oldTask.status === "In Progress") taskData.inProgressDurationMs = { increment: deltaSec };
        else if (oldTask.status === "External Review") taskData.externalReviewDurationMs = { increment: deltaSec };
        else if (oldTask.status === "Review") taskData.reviewDurationMs = { increment: deltaSec };
        
        if (status === "In Progress") {
          if (!oldTask.isTimerRunning) {
            taskData.isTimerRunning = true;
            taskData.timerStartedAt = now;
          }
        } else if (status === "Review" || status === "Internal Review") {
          if (oldTask.isTimerRunning) {
            taskData.loggedHours = addRunningTimerHours();
          }
          taskData.isTimerRunning = true;
          taskData.timerStartedAt = now;
        } else if (["Pending", "External Review", "Done"].includes(status)) {
          if (oldTask.isTimerRunning) {
            taskData.loggedHours = addRunningTimerHours();
          }
          taskData.isTimerRunning = false;
          taskData.timerStartedAt = null;
        }

        taskData.lastStatusChangeAt = now;
    }

    if (status === "Done") {
      if (oldTask && oldTask.creatorId !== session.user.id) {
         return NextResponse.json({ error: "QA Enforcement: Only the Task Creator can approve a task and move it to Done." }, { status: 403 });
      }
    }

    // Reverse-direction guards: only the creator (or Admin) can pull a task back to an earlier
    // stage. These keep the assignee's forward motion frictionless while preventing them from
    // overriding the creator's QA decision (Done -> anything) or recalling a review without
    // the creator's input (Review -> In Progress / External Review / Pending).
    if (
      status !== undefined &&
      oldTask &&
      oldTask.status === "Done" &&
      status !== "Done" &&
      oldTask.creatorId !== session.user.id
    ) {
      return NextResponse.json(
        { error: "Only the task creator can reopen a completed task." },
        { status: 403 }
      );
    }
    if (
      status !== undefined &&
      oldTask &&
      oldTask.status === "Review" &&
      (status === "In Progress" || status === "External Review" || status === "Pending") &&
      oldTask.creatorId !== session.user.id
    ) {
      return NextResponse.json(
        { error: "Only the task creator can send a task back from Review." },
        { status: 403 }
      );
    }

    if (title !== undefined && oldTask.creatorId !== session.user.id) {
      return NextResponse.json({ error: "Only the task creator can edit the title." }, { status: 403 });
    }
    const userIsAdmin = session.user.role === "Admin" || (await isCurrentAdmin(session.user.id));
    const __isCreator = oldTask.creatorId === session.user.id;
    const userIsAssignee = oldTask.assignees.some((a: any) => a.id === session.user.id);
    const canChangeArchive = __isCreator || userIsAdmin || userIsAssignee;

    if (isArchived !== undefined && !canChangeArchive) {
      return NextResponse.json({ error: "Only the task creator, assignees, or an Admin can archive this task." }, { status: 403 });
    }

    const __isPrivilegedActor = __isCreator;
    const __creatorOnlyFields: Array<[string, unknown]> = [
      ["priority", priority],
      ["taskType", taskType],
      ["estimatedHours", estimatedHours],
      ["loggedHours", loggedHours],
      ["isPrivate", isPrivate],
    ];
    for (const [__fieldName, __fieldValue] of __creatorOnlyFields) {
      if (__fieldValue !== undefined && !__isPrivilegedActor) {
        return NextResponse.json({ error: `Only the task creator can change .` }, { status: 403 });
      }
    }

    if (dueDate !== undefined) {
      if (oldTask && oldTask.creatorId !== session.user.id) {
         return NextResponse.json({ error: "Only the task creator or an Admin can alter the deadline." }, { status: 403 });
      }

      const newDate = new Date(dueDate);
      taskData.dueDate = newDate;

      if (oldTask) {
        const original = oldTask.originalDueDate || oldTask.dueDate;
        if (original) {
          const compNew = new Date(newDate);
          compNew.setHours(0,0,0,0);
          const compOrig = new Date(original);
          compOrig.setHours(0,0,0,0);
          
          if (compNew > compOrig && newDate.getTime() !== oldTask.dueDate?.getTime()) {
             taskData.extensionStrikes = { increment: 1 };
             await logActivityAndNotify(id, session.user.id, `extended the deadline (SLA Strike logged)`);
          }
        } else {
           taskData.originalDueDate = newDate;
        }
      }
    }

    if (pendingDueDate !== undefined) {
      taskData.pendingDueDate = new Date(pendingDueDate);
      taskData.extensionRequestedBy = session.user.id;
      
      if (oldTask) {
        await logActivity(id, session.user.id, `requested to extend the deadline to ${new Date(pendingDueDate).toLocaleDateString()}`, {
          suppressNotifications: true,
        });
        if (oldTask.creatorId && oldTask.creatorId !== session.user.id) {
          await NotificationEngine.send({
            userId: oldTask.creatorId,
            taskId: id,
            title: "Yêu cầu Gia hạn 📅",
            body: `[Yêu cầu] ${session.user.name} muốn gia hạn nhiệm vụ "${oldTask.title}" đến ngày ${new Date(pendingDueDate).toLocaleDateString()}.`
          });
        }
      }
    }

    if (approveExtension === true && oldTask?.pendingDueDate) {
      if (oldTask.creatorId !== session.user.id) {
         return NextResponse.json({ error: "Only Creator can approve." }, { status: 403 });
      }
      const approvedDate = oldTask.pendingDueDate;
      taskData.dueDate = approvedDate;
      taskData.pendingDueDate = null;
      taskData.extensionRequestedBy = null;
      
      const original = oldTask.originalDueDate || oldTask.dueDate;
      if (original) {
         const compNew = new Date(approvedDate);
         compNew.setHours(0,0,0,0);
         const compOrig = new Date(original);
         compOrig.setHours(0,0,0,0);
         if (compNew > compOrig && approvedDate.getTime() !== oldTask.dueDate?.getTime()) {
             taskData.extensionStrikes = { increment: 1 };
             await logActivity(id, session.user.id, `approved an extension to ${approvedDate.toLocaleDateString()} (SLA Strike logged)`, {
               suppressNotifications: true,
             });
         }
      } else {
         taskData.originalDueDate = approvedDate;
      }
      
      if (oldTask.extensionRequestedBy && oldTask.extensionRequestedBy !== session.user.id) {
         await NotificationEngine.send({
            userId: oldTask.extensionRequestedBy,
            taskId: id,
            title: "Kết quả Gia hạn ✅",
            body: `Gia hạn thành công: Yêu cầu gia hạn "${oldTask.title}" của bạn đã được duyệt.`
         });
      }
    }

    if (rejectExtension === true && oldTask?.pendingDueDate) {
      if (oldTask.creatorId !== session.user.id) {
         return NextResponse.json({ error: "Only Creator can reject." }, { status: 403 });
      }
      taskData.pendingDueDate = null;
      taskData.extensionRequestedBy = null;
      await logActivity(id, session.user.id, `rejected the deadline extension request`, {
        suppressNotifications: true,
      });
      if (oldTask.extensionRequestedBy) {
         await prisma.notification.create({
            data: {
               userId: oldTask.extensionRequestedBy,
               taskId: id,
               content: `Extension Denied: Your request to extend "${oldTask.title}" was rejected.`
            }
         });
      }
    }

    if (assigneeIds !== undefined) {
      if (!Array.isArray(assigneeIds)) {
        return NextResponse.json({ error: "Invalid assignees" }, { status: 400 });
      }
      if (oldTask && oldTask.creatorId !== session.user.id) {
         const oldIds = oldTask.assignees.map(a => a.id);
         const newIds = new Set(assigneeIds);
         if (!oldIds.every(id => newIds.has(id))) {
            return NextResponse.json({ error: "Only the Creator can remove assignees." }, { status: 403 });
         }
      }
      const requestedAssigneeIds = Array.from(
        new Set(
          [
            oldTask.creatorId,
            ...assigneeIds,
            ...validMentionedUserIds,
          ].filter(
            (assigneeId): assigneeId is string => typeof assigneeId === "string" && assigneeId.length > 0
          )
        )
      );
      const validAssignees = requestedAssigneeIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: requestedAssigneeIds } },
            select: { id: true },
          })
        : [];
      const finalAssigneeIds = validAssignees.map((user) => user.id);
      taskData.assignees = { set: finalAssigneeIds.map((id: string) => ({ id })) };
      await logActivityAndNotify(id, session.user.id, `updated the individual assignees list`);
    } else if (validMentionedUserIds.length > 0) {
      taskData.assignees = { connect: validMentionedUserIds.map((id: string) => ({ id })) };
    }

    if (assigneeGroupIds !== undefined) {
      if (!Array.isArray(assigneeGroupIds)) {
        return NextResponse.json({ error: "Invalid assignee groups" }, { status: 400 });
      }
      const mentionableOrgIds = await getMentionableOrgUnitIds(session.user.id);
      const oldGroupIds = oldTask.assigneeGroups.map(a => a.id);
      const requestedGroupIds = Array.from(new Set(assigneeGroupIds.filter((groupId): groupId is string => typeof groupId === "string")));
      const forbiddenNewGroupIds = requestedGroupIds.filter((groupId: string) =>
        !oldGroupIds.includes(groupId) && !mentionableOrgIds.includes(groupId)
      );
      if (forbiddenNewGroupIds.length > 0) {
        return NextResponse.json({ error: "Forbidden assignee group" }, { status: 403 });
      }
      if (oldTask && oldTask.creatorId !== session.user.id) {
         const newGroupIds = new Set(requestedGroupIds);
         if (!oldGroupIds.every(id => newGroupIds.has(id))) {
            return NextResponse.json({ error: "Only the Creator can remove assignee groups." }, { status: 403 });
         }
      }
      const requestedFinalGroupIds = Array.from(new Set([...requestedGroupIds, ...validMentionedOrgIds]));
      const validGroups = requestedFinalGroupIds.length > 0
        ? await prisma.orgUnit.findMany({
            where: { id: { in: requestedFinalGroupIds } },
            select: { id: true },
          })
        : [];
      const finalGroupIds = validGroups.map((group) => group.id);
      taskData.assigneeGroups = { set: finalGroupIds.map((id: string) => ({ id })) };
      await logActivityAndNotify(id, session.user.id, `updated the assigned groups pool`);
    } else if (validMentionedOrgIds.length > 0) {
      taskData.assigneeGroups = { connect: validMentionedOrgIds.map((id: string) => ({ id })) };
    }

    let task;
    try {
      task = await prisma.task.update({
        where: { id, ...(status !== undefined && oldTask && oldTask.status !== status ? { status: oldTask.status, loggedHours: oldTask.loggedHours, timerStartedAt: oldTask.timerStartedAt, isTimerRunning: oldTask.isTimerRunning, lastStatusChangeAt: oldTask.lastStatusChangeAt } : {}) },
        data: taskData,
        include: {
          assignees: { select: { id: true, name: true } },
          assigneeGroups: { select: { id: true, name: true } },
          creator: { select: { id: true, name: true, orgUnit: { select: { name: true } } } },
          _count: { select: { comments: true } },
          blockedBy: { select: { id: true, title: true, status: true } },
          boards: { where: { userId: session.user.id }, select: { id: true, name: true } }
        }
      });
    } catch (e: any) {
      if (e.code === 'P2025') {
         return NextResponse.json({ error: "Race condition intercepted. Task state was modified by another process." }, { status: 409 });
      }
      throw e;
    }

    const descriptionMentionUserIds = description
      ? await resolveMentionRecipientUserIds(description, session.user.id)
      : [];

    if (description) {
      NotificationEngine.notifyMentions(description, session.user.id, id, task.title, "task description").catch(console.error);
    }

    if (oldTask) {
      const changes: string[] = [];

      if (isArchived === true && !oldTask.isArchived) {
        changes.push(`archived the task`);
        await logActivity(id, session.user.id, `archived the task`, { suppressNotifications: true });

        if (oldTask.creatorId && oldTask.creatorId !== session.user.id) {
          await NotificationEngine.send({
            userId: oldTask.creatorId,
            taskId: id,
            title: "Nhiệm vụ bị lưu trữ 📂",
            body: `📂 Nhiệm vụ "${oldTask.title}" do bạn tạo đã được ${session.user.name || "một thành viên"} đưa vào kho lưu trữ (Vault).`
          });
        }
      }
      if (isArchived === false && oldTask.isArchived) {
        changes.push(`restored the task`);
        await logActivity(id, session.user.id, `restored the task from the archive`);
      }

      if (status !== undefined && oldTask.status !== status) {
        changes.push(`status changed to ${status}`);
        await logActivityAndNotify(id, session.user.id, `changed status to ${status}`);

        if (status === "Done") {
          const target = oldTask.originalDueDate || oldTask.dueDate;
          let isOnTime = true;
          let entropyDecayMultiplier = 1.0;

          if (target) {
             const targetDate = new Date(target);
             targetDate.setHours(23,59,59,999);
             if (new Date() > targetDate) {
                 isOnTime = false;
             }
          } else {
             // Phase 7: Default Entropy Rule (14-day SLA for deadlineless tasks)
             const baselineTarget = new Date(oldTask.createdAt);
             baselineTarget.setDate(baselineTarget.getDate() + 14);
             const now = new Date();
             if (now > baselineTarget) {
                 const diffDays = Math.floor((now.getTime() - baselineTarget.getTime()) / (1000 * 60 * 60 * 24));
                 const weeksLate = Math.floor(diffDays / 7) + 1;
                 entropyDecayMultiplier = Math.max(0.0, 1.0 - (0.05 * weeksLate)); // 5% decay per week late
             }
          }

          if (isOnTime) {
             // Phase 7: Gamification TaskType Multiplier
             const typeStr = taskData.taskType || oldTask.taskType || "KPI";
             let typeMultiplier = 1.0;
             if (typeStr === "Administrative") typeMultiplier = 0.25;
             else if (typeStr === "Personal") typeMultiplier = 0.0;

             if (typeMultiplier > 0 && entropyDecayMultiplier > 0) {
                 // Gamification Reward: Role-Based Advanced Matrix
                 const estHrs = oldTask.estimatedHours || 1; // minimum 1 hr
                 
                 // Expand assignedIds to include all members of assigned groups
                 const assignedIds = new Set(oldTask.assignees.map((a: any) => a.id));
                 
                 if (oldTask.assigneeGroups && oldTask.assigneeGroups.length > 0) {
                     for (const grp of oldTask.assigneeGroups) {
                         const teamUsers = await prisma.user.findMany({
                             where: { orgUnitId: grp.id },
                             select: { id: true }
                         });
                         teamUsers.forEach((u: any) => assignedIds.add(u.id));
                     }
                 }

                 // Auto-include the session user if they aren't the creator (they literally finalized it)
                 if (session.user.id !== oldTask.creatorId) {
                     assignedIds.add(session.user.id);
                 }

                 const headCount = assignedIds.size > 0 ? assignedIds.size : 1;
                 
                 // Apply Multiplies
                 const rawPoolExePoints = Math.round(estHrs * 10);
                 const finalPoolExePoints = Math.round(rawPoolExePoints * typeMultiplier * entropyDecayMultiplier);
                 const exePointsPerPerson = Math.round(finalPoolExePoints / headCount);
                 
                 if (exePointsPerPerson > 0) {
                     for (const uId of Array.from(assignedIds)) {
                        await prisma.user.update({
                           where: { id: uId },
                           data: { velocityPoints: { increment: exePointsPerPerson } }
                        });
                     }
                 }
                 
                 // Leader Points (15x base), weighted by review speed
                 const reviewSeconds = taskData.reviewDurationMs?.increment || oldTask.reviewDurationMs || 0;
                 const reviewHours = reviewSeconds / 3600; // Đổi từ giây sang giờ
                 let leaderMultiplier = 15;
                 if (reviewHours > 24) leaderMultiplier = 5; // Penalty for slow review
                 else if (reviewHours < 4) leaderMultiplier = 20; // Fast review bonus
                 
                 const rawLeaderPoints = Math.round(estHrs * leaderMultiplier);
                 const finalLeaderPoints = Math.round(rawLeaderPoints * typeMultiplier * entropyDecayMultiplier);
                 
                 if (finalLeaderPoints > 0 && oldTask.creatorId) {
                    await prisma.user.update({
                        where: { id: oldTask.creatorId },
                        data: { velocityPoints: { increment: finalLeaderPoints } }
                    });
                 }

                 await logActivityAndNotify(id, session.user.id, `completed task! Executors (+${exePointsPerPerson}pts ea) | Leader +${finalLeaderPoints}pts ${typeMultiplier < 1 ? `| Type Penalty (${typeMultiplier}x)` : ''} ${entropyDecayMultiplier < 1 ? `| Entropy Decay (${100 - entropyDecayMultiplier*100}% lost)` : ''}`.trim());
             } else {
                 await logActivityAndNotify(id, session.user.id, `completed task! (Zero points yielded due to Task Type or Penalty Decay)`);
             }
          }

          // Unblock dependencies
          const blockedTasks = await prisma.task.findMany({
             where: { blockedBy: { some: { id } } },
             select: { id: true, title: true, assignees: { select: { id: true } } }
          });
          
          for (const blocked of blockedTasks) {
             await prisma.task.update({
                where: { id: blocked.id },
                data: { blockedBy: { disconnect: { id } } }
             });
             
             await logActivityAndNotify(blocked.id, session.user.id, `auto-unblocked because dependency "${oldTask.title}" was completed`);
          }
        } else if (oldTask.status === "Done" && status !== "Done") {
          // Claw back points if they were previously awarded
          const rewardActivity = await prisma.activity.findFirst({
             where: {
               taskId: id,
               OR: [
                 { actionText: { contains: "(+50 Velocity Points awarded)" } },
                 { actionText: { contains: "completed task! Executors (" } }
               ]
             },
             orderBy: { createdAt: "desc" }
          });
          if (rewardActivity) {
             const exeMatch = rewardActivity.actionText.match(/Executors \(\+(\d+)pts ea\)/);
             const leaderMatch = rewardActivity.actionText.match(/Leader \+(\d+)pts/);
             if (exeMatch || leaderMatch) {
                const exePts = exeMatch ? Number(exeMatch[1]) : 0;
                const leaderPts = leaderMatch ? Number(leaderMatch[1]) : 0;
                const assignedIds = new Set(oldTask.assignees.map((a: any) => a.id));
                if (exePts > 0) {
                   for (const uId of Array.from(assignedIds)) {
                      await prisma.user.update({
                         where: { id: uId },
                         data: { velocityPoints: { decrement: exePts } }
                      });
                   }
                }
                if (leaderPts > 0 && oldTask.creatorId) {
                   await prisma.user.update({
                      where: { id: oldTask.creatorId },
                      data: { velocityPoints: { decrement: leaderPts } }
                   });
                }
                await logActivityAndNotify(id, session.user.id, `reverted task from Done. (Velocity Points docked)`);
             } else {
                const penaltyIds = new Set(oldTask.assignees.map((a: any) => a.id));
                if (oldTask.creatorId) penaltyIds.add(oldTask.creatorId);

                for (const uId of Array.from(penaltyIds)) {
                   await prisma.user.update({
                      where: { id: uId },
                      data: { velocityPoints: { decrement: 50 } }
                   });
                }
                await logActivityAndNotify(id, session.user.id, `reverted task from Done. (-50 Velocity Points docked)`);
             }
             await prisma.activity.delete({ where: { id: rewardActivity.id } });
          }
        }
      }
      
      if (priority !== undefined && oldTask.priority !== priority) {
        changes.push(`priority changed to ${priority}`);
        await logActivity(id, session.user.id, `changed priority to ${priority}`, {
          deliveryMode: "digest",
        });
      }
      if (dueDate !== undefined && oldTask.dueDate?.getTime() !== new Date(dueDate).getTime()) {
        const d = new Date(dueDate).toLocaleDateString();
        changes.push(`due date shifted to ${d}`);
      }
      if (description !== undefined && oldTask.description !== description) {
        changes.push(`description was updated`);
        await logActivity(id, session.user.id, `updated the task description`, {
          excludeUserIds: descriptionMentionUserIds,
          deliveryMode: "digest",
        });
      }

      // Notifications are handled per-change by logActivityAndNotify calls above.
    }

    emitter.emit('global_update');

    return NextResponse.json(task);
  } catch (error) {
    console.error("PATCH task error:", error);
    return NextResponse.json({ error: "Failed to update task" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    
    // Check if the task exists and if user is authorized to delete it
    const task = await prisma.task.findUnique({ where: { id }, include: { assignees: true } });
    if (!task) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const userIsAdmin = session.user.role === "Admin" || (await isCurrentAdmin(session.user.id));
    if (task.creatorId !== session.user.id && !userIsAdmin) {
       return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Notification for moving to trash
    for (const a of task.assignees) {
      if (a.id !== session.user.id && a.id !== task.creatorId) {
        await NotificationEngine.send({
          userId: a.id,
          taskId: id,
          title: "Thùng rác 🗑️",
          body: `🗑️ Nhiệm vụ "${task.title}" đã được chuyển vào Thùng rác.`
        });
      }
    }

    if (task.creatorId && task.creatorId !== session.user.id) {
      await NotificationEngine.send({
        userId: task.creatorId,
        taskId: id,
        title: "Nhiệm vụ bị lưu trữ 🗑️",
        body: `🗑️ Nhiệm vụ "${task.title}" do bạn tạo đã được ${session.user.name || "thành viên khác"} chuyển vào Thùng rác.`
      });
    }

    // Soft delete: update deletedAt
    await prisma.task.update({ 
      where: { id },
      data: { deletedAt: new Date() }
    });

    await logActivity(id, session.user.id, `moved the task to the Recycle Bin`, {
      suppressNotifications: true,
    });

    emitter.emit('global_update');

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE task error:", error);
    return NextResponse.json({ error: "Failed to delete task" }, { status: 500 });
  }
}

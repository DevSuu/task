import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logActivity } from "@/lib/activityLogger";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { canMutateTask, canMutateTaskInBoard, canMutateTaskInCalendar } from "@/lib/authz";
import emitter from "@/lib/eventEmitter";
import { NotificationEngine } from "@/lib/NotificationEngine";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ subtaskId: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { subtaskId } = await params;
    const { isCompleted, title, assigneeId, dueDate } = await request.json();
    const context = new URL(request.url).searchParams.get("context");
    const existingSubtask = await prisma.subtask.findUnique({
      where: { id: subtaskId },
      select: { taskId: true, assigneeId: true, dueDate: true, title: true, isCompleted: true },
    });
    if (!existingSubtask) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const access = context === "board"
      ? await canMutateTaskInBoard(session.user, existingSubtask.taskId)
      : context === "calendar"
        ? await canMutateTaskInCalendar(session.user, existingSubtask.taskId)
        : await canMutateTask(session.user, existingSubtask.taskId);
    if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const subtask = await prisma.subtask.update({
      where: { id: subtaskId },
      data: { 
        ...(isCompleted !== undefined && { isCompleted }), 
        ...(title !== undefined && { title }),
        ...(assigneeId !== undefined && { assigneeId: assigneeId || null }),
        ...(dueDate !== undefined && { dueDate: dueDate ? new Date(dueDate) : null })
      },
      include: {
        assignee: { select: { id: true, name: true } }
      }
    });

    const task = await prisma.task.findUnique({ where: { id: subtask.taskId }, select: { title: true } });

    const cleanSubtaskTitle = subtask.title
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]*>/g, "")
      .trim();

    // 1. Notify if assignee changes
    if (assigneeId !== undefined && assigneeId !== existingSubtask.assigneeId) {
      if (assigneeId && assigneeId !== session.user.id) {
        NotificationEngine.send({
          userId: assigneeId,
          taskId: subtask.taskId,
          title: "📋 Giao việc con",
          body: `Bạn được gán nhiệm vụ con "${cleanSubtaskTitle}" trong thẻ "${task?.title || 'a task'}"`,
          type: "SUBTASK_ASSIGNED"
        }).catch(console.error);
      }
    }

    // 2. Notify if dueDate changes
    if (dueDate !== undefined && subtask.assigneeId && subtask.assigneeId !== session.user.id) {
      const formattedDate = subtask.dueDate ? new Date(subtask.dueDate).toLocaleDateString("vi-VN") : "vô thời hạn";
      NotificationEngine.send({
        userId: subtask.assigneeId,
        taskId: subtask.taskId,
        title: "⏰ Cập nhật hạn chót",
        body: `Hạn chót của nhiệm vụ con "${cleanSubtaskTitle}" đã được thay đổi thành [${formattedDate}]`,
        type: "SUBTASK_DUE_DATE_CHANGED"
      }).catch(console.error);
    }

    // 3. Reward velocity points if newly completed on time (prevent repeat farming)
    if (isCompleted === true && !existingSubtask.isCompleted && subtask.assigneeId) {
      let isLate = false;
      if (existingSubtask.dueDate) {
        const now = new Date();
        if (now > new Date(existingSubtask.dueDate)) {
          isLate = true;
        }
      }
      if (!isLate) {
        await prisma.user.update({
          where: { id: subtask.assigneeId },
          data: { velocityPoints: { increment: 10 } }
        }).catch(console.error);
      }
    }

    if (isCompleted !== undefined) {
      await logActivity(subtask.taskId, session.user.id, `${isCompleted ? 'completed' : 'unchecked'} checklist item: "${subtask.title}"`, {
        deliveryMode: "digest",
      });
    }

    emitter.emit('global_update');

    return NextResponse.json(subtask);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to update subtask" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ subtaskId: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { subtaskId } = await params;
    const context = new URL(request.url).searchParams.get("context");

    const oldSubtask = await prisma.subtask.findUnique({ where: { id: subtaskId } });
    if (oldSubtask) {
      const access = context === "board"
        ? await canMutateTaskInBoard(session.user, oldSubtask.taskId)
        : context === "calendar"
          ? await canMutateTaskInCalendar(session.user, oldSubtask.taskId)
          : await canMutateTask(session.user, oldSubtask.taskId);
      if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

      await prisma.subtask.delete({ where: { id: subtaskId } });
      await logActivity(oldSubtask.taskId, session.user.id, `removed checklist item: "${oldSubtask.title}"`, {
        deliveryMode: "digest",
      });
    }

    emitter.emit('global_update');

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to delete subtask" }, { status: 500 });
  }
}

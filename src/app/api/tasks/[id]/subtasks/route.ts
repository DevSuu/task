import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logActivity } from "@/lib/activityLogger";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NotificationEngine, resolveMentionRecipientUserIds } from "@/lib/NotificationEngine";
import emitter from "@/lib/eventEmitter";
import {
  canMutateTask,
  canMutateTaskInBoard,
  canMutateTaskInCalendar,
  canReadTask,
  canReadTaskInBoard,
  canReadTaskInCalendar,
} from "@/lib/authz";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;
    const context = new URL(request.url).searchParams.get("context");
    const access = context === "board"
      ? await canReadTaskInBoard(session.user, id)
      : context === "calendar"
        ? await canReadTaskInCalendar(session.user, id)
        : await canReadTask(session.user, id);
    if (!access.found) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const subtasks = await prisma.subtask.findMany({
      where: { taskId: id },
      include: {
        assignee: { select: { id: true, name: true, email: true } }
      },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json(subtasks);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to fetch subtasks" }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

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

    const { title, assigneeId, dueDate } = await request.json();

    const mentionedUserIds = await resolveMentionRecipientUserIds(title, session.user.id);
    const finalAssigneeId = assigneeId || (mentionedUserIds.length > 0 ? mentionedUserIds[0] : null);

    const subtask = await prisma.subtask.create({
      data: {
        title,
        taskId: id,
        assigneeId: finalAssigneeId || null,
        dueDate: dueDate ? new Date(dueDate) : null,
      },
      include: {
        assignee: { select: { id: true, name: true } }
      }
    });

    const cleanTitle = title.replace(/<[^>]*>/g, '').trim();

    await logActivity(id, session.user.id, `added checklist item: "${cleanTitle}"`, {
      excludeUserIds: mentionedUserIds,
      deliveryMode: "digest",
    });

    const task = await prisma.task.findUnique({ where: { id } });
    NotificationEngine.notifyMentions(title, session.user.id, id, task?.title || 'a task', 'checklist item').catch(console.error);

    if (finalAssigneeId && finalAssigneeId !== session.user.id) {
      NotificationEngine.send({
        userId: finalAssigneeId,
        taskId: id,
        title: "📋 Nhiệm vụ con mới",
        body: `Bạn được gán nhiệm vụ con "${cleanTitle}" trong thẻ "${task?.title || 'a task'}"`,
        type: "SUBTASK_ASSIGNED"
      }).catch(console.error);
    }

    emitter.emit('global_update');

    return NextResponse.json(subtask);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to create subtask" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logActivityAndNotify } from "@/lib/activityLogger";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { canMutateTask, canMutateTaskInBoard, canMutateTaskInCalendar } from "@/lib/authz";
import emitter from "@/lib/eventEmitter";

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

    const task = await prisma.task.findUnique({ 
        where: { id },
        include: { assignees: true, creator: true }
    });
    
    if (!task) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const newBlockedState = !task.isBlocked;

    const updatedTask = await prisma.task.update({
        where: { id },
        data: { isBlocked: newBlockedState },
        include: {
          assignees: { select: { id: true, name: true, email: true, role: true, orgUnitId: true } },
          assigneeGroups: { select: { id: true, name: true, parent: { select: { name: true } } } },
          creator: { select: { id: true, name: true, email: true, orgUnit: { select: { name: true } } } },
          blockedBy: { select: { id: true, title: true, status: true } },
          boards: { where: { userId: session.user.id }, select: { id: true, name: true } }
        }
    });

    if (newBlockedState) {
        await logActivityAndNotify(id, session.user.id, `flagged this task as BLOCKED 🛑`);
    } else {
        await logActivityAndNotify(id, session.user.id, `removed the blocker flag 🟢`);
    }

    emitter.emit('global_update');

    return NextResponse.json(updatedTask);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to toggle blocker" }, { status: 500 });
  }
}

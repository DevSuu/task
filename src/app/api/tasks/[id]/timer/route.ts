import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logActivity } from "@/lib/activityLogger";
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

    const task = await prisma.task.findUnique({ where: { id } });
    
    if (!task) return NextResponse.json({ error: "Not found" }, { status: 404 });

    if (task.isTimerRunning) {
        // Stop the timer
        let additionalHours = 0;
        if (task.timerStartedAt) {
            const diffMs = (new Date()).getTime() - task.timerStartedAt.getTime();
            additionalHours = diffMs / (1000 * 60 * 60);
        }

        const newLoggedHours = (task.loggedHours || 0) + additionalHours;

        const updatedTask = await prisma.task.update({
            where: { id },
            data: { 
                isTimerRunning: false, 
                timerStartedAt: null,
                loggedHours: newLoggedHours
            },
            include: {
                assignees: { select: { id: true, name: true, email: true, role: true, orgUnitId: true } },
                assigneeGroups: { select: { id: true, name: true, parent: { select: { name: true } } } },
                creator: { select: { id: true, name: true, email: true, orgUnit: { select: { name: true } } } },
                blockedBy: { select: { id: true, title: true, status: true } },
                subtasks: true
            }
        });

        await logActivity(id, session.user.id, `paused execution (Logged +${additionalHours.toFixed(2)} hrs)`, {
            deliveryMode: "digest",
        });

        emitter.emit('global_update');

        return NextResponse.json(updatedTask);
    } else {
        // Start the timer
        const updatedTask = await prisma.task.update({
            where: { id },
            data: { 
                isTimerRunning: true, 
                timerStartedAt: new Date()
            },
            include: {
                assignees: { select: { id: true, name: true, email: true, role: true, orgUnitId: true } },
                assigneeGroups: { select: { id: true, name: true, parent: { select: { name: true } } } },
                creator: { select: { id: true, name: true, email: true, orgUnit: { select: { name: true } } } },
                blockedBy: { select: { id: true, title: true, status: true } },
                subtasks: true
            }
        });

        await logActivity(id, session.user.id, `started actual execution timer`, {
            deliveryMode: "digest",
        });

        emitter.emit('global_update');

        return NextResponse.json(updatedTask);
    }

  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to toggle timer" }, { status: 500 });
  }
}

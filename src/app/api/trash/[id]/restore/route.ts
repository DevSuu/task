import { NextResponse } from "next/server";
import { isCurrentAdmin } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { logActivity } from "@/lib/activityLogger";
import { NotificationEngine } from "@/lib/NotificationEngine";
import emitter from "@/lib/eventEmitter";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const task = await prisma.task.findUnique({
      where: { id },
      include: { assignees: true }
    });

    if (!task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }

    // Only creator or admin can restore
    if (task.creatorId !== session.user.id && !(await isCurrentAdmin(session.user.id))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await prisma.task.update({
      where: { id },
      data: { deletedAt: null }
    });

    await logActivity(id, session.user.id, `restored the task from the Recycle Bin`, {
      suppressNotifications: true,
    });

    await NotificationEngine.notifyRestoration(id, session.user.id);

    emitter.emit('global_update');

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Restore task error:", error);
    return NextResponse.json({ error: "Failed to restore task" }, { status: 500 });
  }
}

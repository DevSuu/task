import { NextResponse } from "next/server";
import { isCurrentAdmin } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import emitter from "@/lib/eventEmitter";
import { NotificationEngine } from "@/lib/NotificationEngine";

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
    const task = await prisma.task.findUnique({
      where: { id },
      include: { assignees: { select: { id: true } } }
    });

    if (!task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }

    // Only creator or admin can hard delete
    if (task.creatorId !== session.user.id && !(await isCurrentAdmin(session.user.id))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Send hard-delete alert to all assignees (except the deleting actor themselves)
    try {
      for (const assignee of task.assignees) {
        if (assignee.id !== session.user.id) {
          NotificationEngine.send({
            userId: assignee.id,
            title: "Nhiệm vụ bị xóa vĩnh viễn 🗑️",
            body: `Nhiệm vụ dở dang "${task.title}" đã bị xóa vĩnh viễn khỏi hệ thống bởi ${session.user.name}.`,
            type: "TASK_HARD_DELETED"
          }).catch((err) => console.error("Hard delete notification skipped:", err));
        }
      }
    } catch (notifErr) {
      console.error("Non-fatal: Failed to send hard-delete warnings.", notifErr);
    }

    await prisma.task.delete({ where: { id } });

    emitter.emit('global_update');

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Hard delete task error:", error);
    return NextResponse.json({ error: "Failed to permanently delete task" }, { status: 500 });
  }
}

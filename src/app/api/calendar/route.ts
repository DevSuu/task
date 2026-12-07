import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getManagedOrgUnitIds } from "@/lib/authz";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    // Resolve the role from the DB so a freshly-promoted user (Employee -> Leader) immediately
    // gets the Leader-scoped calendar view instead of waiting for their JWT to refresh on next login.
    const currentUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { orgUnitId: true, role: true }
    });
    const userRole = currentUser?.role || session.user.role || "Employee";
    if (userRole === "Admin") {
      return NextResponse.json([]);
    }

    const isCalendarLeaderScope = userRole === "Leader";

    const myGroupId = currentUser?.orgUnitId;
    const managedGroupIds = isCalendarLeaderScope ? [] : await getManagedOrgUnitIds(session.user.id);

    const accessCondition: any[] = [
      { creatorId: session.user.id },
      { assignees: { some: { id: session.user.id } } }
    ];
    const publicGroupConditions: any[] = [];

    if (!isCalendarLeaderScope && myGroupId) {
      publicGroupConditions.push({ assigneeGroups: { some: { id: myGroupId } } });
    }
    if (managedGroupIds.length > 0) {
      publicGroupConditions.push({ assigneeGroups: { some: { id: { in: managedGroupIds } } } });
      publicGroupConditions.push({ assignees: { some: { orgUnitId: { in: managedGroupIds } } } });
    }

    if (publicGroupConditions.length > 0) {
      accessCondition.push({
        AND: [
          { isPrivate: false },
          { OR: publicGroupConditions }
        ]
      });
    }

    const rawTasks = await prisma.task.findMany({
      where: {
        deletedAt: null,
        OR: accessCondition
      },
      include: {
        assignees: { select: { id: true, name: true, role: true } },
        assigneeGroups: { select: { id: true, name: true } },
        creator: { select: { id: true, name: true, orgUnit: { select: { name: true } } } },
        _count: { select: { comments: true } },
        blockedBy: { select: { id: true, title: true, status: true } }
      }
    });

    const tasks = rawTasks.map(t => {
      if (t.isPrivate && userRole !== "Admin" && t.creatorId !== session.user.id && !t.assignees.some(a => a.id === session.user.id)) {
        return { ...t, title: "🔒 Private Task", description: null };
      }
      return t;
    });

    const rawSubtasks = await prisma.subtask.findMany({
      where: {
        assigneeId: session.user.id,
        isCompleted: false,
        dueDate: { not: null },
        task: { deletedAt: null }
      },
      include: {
        task: { select: { title: true, isPrivate: true, creatorId: true } }
      }
    });

    const subtaskEvents = rawSubtasks.map(s => {
      return {
        id: `subtask-${s.id}`,
        taskId: s.taskId,
        title: `📋 [Checklist] ${s.title.replace(/<[^>]*>/g, '').trim()} (${s.task.title})`,
        dueDate: s.dueDate,
        status: "Subtask",
        priority: "Medium",
        isPrivate: false,
        assignees: [{ id: session.user.id, name: session.user.name || "Me", role: "Employee" }],
        creator: { id: s.task.creatorId, name: "System" }
      };
    });

    return NextResponse.json([...tasks, ...subtaskEvents]);
  } catch (error) {
    console.error("GET calendar error:", error);
    return NextResponse.json({ error: "Failed to fetch calendar tasks" }, { status: 500 });
  }
}

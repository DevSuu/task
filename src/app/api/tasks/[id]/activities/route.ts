import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { canReadTaskInBoard, canReadTaskInCalendar } from "@/lib/authz";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;
    const context = new URL(request.url).searchParams.get("context");

    if (context === "board") {
      const access = await canReadTaskInBoard(session.user, id);
      if (!access.found) return NextResponse.json({ error: "Not found" }, { status: 404 });
      if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    } else if (context === "calendar") {
      const access = await canReadTaskInCalendar(session.user, id);
      if (!access.found) return NextResponse.json({ error: "Not found" }, { status: 404 });
      if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    } else {
    
      // Absolute Perimeter Security check
      // DB role so role changes take effect without re-login.
      const { getEffectiveRole: _getEffectiveRole } = await import("@/lib/authz");
      const userRole = (await _getEffectiveRole(session.user.id, session.user.role)) || "Employee";
      if (userRole !== "Admin") {
         const { getRecursiveManagedGroupIds } = await import("@/lib/permissions");
         const managedGroupIds = await getRecursiveManagedGroupIds(session.user.id);
         const currentUser = await prisma.user.findUnique({ where: { id: session.user.id } });
         
         const targetTask = await prisma.task.findUnique({
            where: { id },
            include: { 
               assignees: { select: { id: true, orgUnitId: true } }, 
               assigneeGroups: { select: { id: true } } 
            }
         });
         
         if (!targetTask) return NextResponse.json({ error: "Not found" }, { status: 404 });
         
         const isCreator = targetTask.creatorId === session.user.id;
         const isDirectAssignee = targetTask.assignees.some(a => a.id === session.user.id);
         const isGroupAssignee = currentUser?.orgUnitId && targetTask.assigneeGroups.some(g => g.id === currentUser.orgUnitId);
         const isManagerAssignee = targetTask.assigneeGroups.some(g => managedGroupIds.includes(g.id)) || targetTask.assignees.some(a => a.orgUnitId && managedGroupIds.includes(a.orgUnitId));
         
         if (!isCreator && !isDirectAssignee && !isGroupAssignee && !isManagerAssignee) {
            return NextResponse.json({ error: "Forbidden. Data silo boundary breached." }, { status: 403 });
         }
         if (targetTask.isPrivate && !isCreator && !isDirectAssignee) {
            return NextResponse.json({ error: "Forbidden. Task is classified private." }, { status: 403 });
         }
      }
    }
    
    const activities = await prisma.activity.findMany({
      where: { taskId: id },
      include: {
        user: { select: { name: true } }
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(activities);
  } catch (error) {
    console.error("GET activities error:", error);
    return NextResponse.json({ error: "Failed to fetch activities" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getEffectiveRole, getVisibleUserIdsForOrgPanels, isAdmin } from "@/lib/authz";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    // Use DB role so the "Private Task" masking reflects role changes immediately.
    const userRole = await getEffectiveRole(session.user.id, session.user.role);
    const visibleUserIds = await getVisibleUserIdsForOrgPanels(session.user);
    const userFilter = isAdmin(session.user) ? {} : { id: { in: visibleUserIds } };
    
    const members = await prisma.user.findMany({
       where: userFilter,
       select: { id: true, name: true, orgUnit: { select: { id: true, name: true, parent: { select: { id: true, name: true } } } } },
       orderBy: { name: 'asc' }
    });

    const memberIds = members.map(m => m.id);

    const activeTasks = await prisma.task.findMany({
       where: {
          status: { not: "Done" },
          deletedAt: null,
          isArchived: false,
          assignees: { some: { id: { in: memberIds } } }
       },
       select: {
          id: true, 
          title: true, 
          estimatedHours: true, 
          dueDate: true, 
          createdAt: true, 
          status: true,
          isPrivate: true,
          creatorId: true,
          assignees: { select: { id: true } },
          assigneeGroups: { select: { id: true } },
          subtasks: {
             select: {
                id: true,
                title: true,
                isCompleted: true,
                assigneeId: true,
                assignee: { select: { name: true } },
                dueDate: true
             }
          }
       }
    });

    const roadmapData = members.map(m => {
       const userTasks = activeTasks.filter(t => {
          const directMatch = t.assignees.some(a => a.id === m.id);
          const groupMatch = t.assigneeGroups?.some(g => g.id === m.orgUnit?.id || g.id === m.orgUnit?.parent?.id);
          return directMatch || groupMatch;
       });

       const activeHours = userTasks.reduce((sum, t) => {
          if (t.status === "Pending" || t.status === "Review") return sum; // Ignore from current capacity
          
          // Calculate true physical headcount for this task across the entire active roster
          const trueHeadCount = members.filter(allM => 
             t.assignees.some(a => a.id === allM.id) || 
             t.assigneeGroups?.some(g => g.id === allM.orgUnit?.id || g.id === allM.orgUnit?.parent?.id)
          ).length || 1;
          
          return sum + ((t.estimatedHours || 0) / trueHeadCount);
       }, 0);
       
       return {
          id: m.id,
          name: m.name,
          org: m.orgUnit?.name ? `${m.orgUnit.name}${m.orgUnit.parent?.name ? `\n${m.orgUnit.parent.name}` : ''}` : "Independent",
          activeHours,
          isOverbooked: activeHours > 40,
          tasks: userTasks.map(t => {
             const isOwnedBySession = t.creatorId === session.user.id || t.assignees.some(a => a.id === session.user.id);
             const isRedacted = Boolean(t.isPrivate && userRole !== "Admin" && !isOwnedBySession);
             
             const subtaskList = t.subtasks || [];
             const totalSub = subtaskList.length;
             const doneSub = subtaskList.filter(s => s.isCompleted).length;
             const progress = totalSub > 0 ? Math.round((doneSub / totalSub) * 100) : null;

             const stuckSubtasks = isRedacted
                ? []
                : subtaskList
                    .filter(s => !s.isCompleted && s.dueDate && new Date(s.dueDate) < new Date())
                    .map(s => {
                       const overdueMs = new Date().getTime() - new Date(s.dueDate!).getTime();
                       const overdueDays = Math.ceil(overdueMs / (1000 * 60 * 60 * 24));
                       return {
                          title: s.title.replace(/<[^>]*>/g, '').trim(),
                          assigneeName: s.assignee?.name || "Chưa gán",
                          overdueDays
                       };
                    });

             return {
                id: t.id, 
                title: isRedacted ? "🔒 Private Task" : t.title, 
                hours: t.estimatedHours || 0, 
                dueDate: t.dueDate, 
                createdAt: t.createdAt, 
                status: t.status,
                progress,
                totalSub,
                doneSub,
                stuckSubtasks
             };
          })
       };
    });

    // Optionally sort so overbooked members are at the top
    roadmapData.sort((a, b) => b.activeHours - a.activeHours);

    return NextResponse.json(roadmapData);
  } catch (error) {
    console.error("Roadmap API Error:", error);
    return NextResponse.json({ error: "Failed to generate roadmap" }, { status: 500 });
  }
}

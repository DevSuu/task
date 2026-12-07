import { prisma } from "@/lib/prisma";
import { getManagedOrgUnitIds, getMentionableOrgUnitIds } from "@/lib/authz";

type TaskAccessContext = "general" | "board" | "calendar";

export class TaskService {
  static async getTasksForUser(
    userId: string,
    userRole: string,
    showArchived: boolean,
    page: number = 1,
    limit: number = 50,
    context: TaskAccessContext = "general"
  ) {
    const skip = (page - 1) * limit;
    const isRestrictedLeaderScope =
      (context === "board" || context === "calendar") && userRole === "Leader";
    
    const currentUser = await prisma.user.findUnique({
      where: { id: userId }
    });

    const myGroupId = currentUser?.orgUnitId;
    const managedGroupIds = isRestrictedLeaderScope ? [] : await getManagedOrgUnitIds(userId);

    const accessCondition: any[] = [
      { creatorId: userId },
      { assignees: { some: { id: userId } } }
    ];

    const publicGroupConditions: any[] = [];
    if (!isRestrictedLeaderScope && myGroupId) {
      publicGroupConditions.push({ assigneeGroups: { some: { id: myGroupId } } });
    }
    if (managedGroupIds.length > 0) {
      publicGroupConditions.push({ assigneeGroups: { some: { id: { in: managedGroupIds } } } });
    }

    if (userRole === "Admin" && context === "general") {
      accessCondition.push({ isPrivate: false });
    } else if (publicGroupConditions.length > 0) {
      accessCondition.push({
        AND: [
           { isPrivate: false },
           { OR: publicGroupConditions }
        ]
      });
    }

    const whereClause: any = { isArchived: showArchived, deletedAt: null };
    whereClause.OR = accessCondition;

    const rawTasks = await prisma.task.findMany({
      where: whereClause,
      take: limit,
      skip: skip,
      include: {
        assignees: {
          select: { id: true, name: true, email: true, role: true, orgUnitId: true },
        },
        assigneeGroups: {
          select: { id: true, name: true, parent: { select: { name: true } } }
        },
        creator: {
          select: { id: true, name: true, email: true, orgUnit: { select: { name: true } } },
        },
        boards: {
          where: { userId: userId },
          select: { id: true, name: true }
        },
        _count: {
          select: { comments: true },
        },
        blockedBy: {
          select: { id: true, title: true, status: true }
        },
        subtasks: {
          select: { id: true, isCompleted: true }
        }
      },
      orderBy: { createdAt: "desc" },
    });

    return rawTasks.map(t => {
      if (t.isPrivate && t.creatorId !== userId && !t.assignees?.some((a: any) => a.id === userId)) {
        return { ...t, title: "🔒 Private Task", description: "Contents are protected.", comments: [], _count: { comments: 0 } };
      }
      return t;
    });
  }

  static async createTask(data: any, creatorId: string) {
    const { title, description, status, taskType, assigneeIds, assigneeGroupIds, dueDate, estimatedHours, priority, isPrivate, boardIds } = data;

    const mentionedIds = new Set<string>();
    if (description) {
      const regex = /data-id="([^"]+)"/g;
      let match;
      while ((match = regex.exec(description)) !== null) {
        mentionedIds.add(match[1]);
      }
    }
    
    const allMentionedIds = Array.from(mentionedIds);
    let validUserIds: string[] = [];
    let validOrgIds: string[] = [];

    if (allMentionedIds.length > 0) {
      const foundUsers = await prisma.user.findMany({ where: { id: { in: allMentionedIds } }, select: { id: true } });
      validUserIds = foundUsers.map(u => u.id);
      
      const mentionableOrgIds = await getMentionableOrgUnitIds(creatorId);
      const foundOrgs = await prisma.orgUnit.findMany({ where: { id: { in: allMentionedIds.filter(id => mentionableOrgIds.includes(id)) } }, select: { id: true } });
      validOrgIds = foundOrgs.map(o => o.id);
    }
    
    const requestedAssigneeIds = Array.from(new Set([creatorId, ...(assigneeIds || []), ...validUserIds]))
      .filter((id): id is string => typeof id === "string" && id.length > 0);
    const validAssignees = requestedAssigneeIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: requestedAssigneeIds } },
          select: { id: true },
        })
      : [];
    const finalAssigneeIds = validAssignees.map((user) => user.id);
    const mentionableOrgIds = await getMentionableOrgUnitIds(creatorId);
    const finalGroupIds = Array.from(new Set([...(assigneeGroupIds || []), ...validOrgIds]))
      .filter((id) => mentionableOrgIds.includes(id));
    const requestedBoardIds = Array.isArray(boardIds) ? boardIds.filter((id: unknown): id is string => typeof id === "string" && id.length > 0) : [];
    const validBoards = requestedBoardIds.length > 0
      ? await prisma.board.findMany({
          where: {
            id: { in: requestedBoardIds },
            userId: creatorId,
          },
          select: { id: true },
        })
      : [];
    const finalBoardIds = validBoards.map((board) => board.id);

    return await prisma.task.create({
      data: {
        title,
        description,
        status: status || "Pending",
        taskType: taskType || "KPI",
        priority: priority || "Medium",
        dueDate: dueDate ? new Date(dueDate) : null,
        originalDueDate: dueDate ? new Date(dueDate) : null,
        estimatedHours: estimatedHours || null,
        isPrivate: isPrivate || false,
        creatorId: creatorId,
        assignees: {
           connect: finalAssigneeIds.map(id => ({ id }))
        },
        assigneeGroups: {
           connect: finalGroupIds.map((id: string) => ({ id }))
        },
        boards: {
           connect: finalBoardIds.map((id: string) => ({ id }))
        }
      },
      include: {
        assignees: {
          select: { id: true, name: true, email: true },
        },
        creator: {
          select: { id: true, name: true, email: true },
        },
      },
    });
  }
}

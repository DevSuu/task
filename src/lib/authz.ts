import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type SessionUser = {
  id: string;
  role?: string | null;
  pvcRole?: string | null;
};

type TaskAccessShape = {
  creatorId: string | null;
  isPrivate: boolean;
  assignees: { id: string; orgUnitId?: string | null }[];
  assigneeGroups: { id: string }[];
};


// Read role directly from the DB. Prefer this for any decision that scopes data based on role,
// so that a freshly-promoted/demoted user gets the correct view immediately instead of waiting
// for their JWT to refresh on next login.
export async function getEffectiveRole(userId: string, fallback?: string | null): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  return user?.role ?? fallback ?? null;
}

export async function isCurrentAdmin(userId: string): Promise<boolean> {
  return (await getEffectiveRole(userId)) === "Admin";
}
export function isAdmin(user: SessionUser | null | undefined) {
  return user?.role === "Admin";
}

export function isLeader(user: SessionUser | null | undefined) {
  return user?.role === "Leader";
}

function collectOrgUnitTreeIds(
  allUnits: { id: string; parentId: string | null }[],
  rootId: string
) {
  const collected = new Set<string>([rootId]);
  let currentLevelIds = [rootId];

  while (currentLevelIds.length > 0) {
    const childIds = allUnits
      .filter((unit) => unit.parentId && currentLevelIds.includes(unit.parentId) && !collected.has(unit.id))
      .map((unit) => unit.id);
    childIds.forEach((id) => collected.add(id));
    currentLevelIds = childIds;
  }

  return Array.from(collected);
}

export async function getManagedOrgUnitIds(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, orgUnitId: true, orgUnit: { select: { level: true } } },
  });

  if (user?.role !== "Leader") return [];

  const allUnits = await prisma.orgUnit.findMany({ select: { id: true, parentId: true } });
  const rootIds = new Set<string>();
  if (user.orgUnitId) rootIds.add(user.orgUnitId);

  const managedUnits = await prisma.orgUnit.findMany({
    where: { managerId: userId },
    select: { id: true },
  });
  managedUnits.forEach((unit) => rootIds.add(unit.id));

  const leadershipUnits = await prisma.orgUnitLeader.findMany({
    where: { userId },
    select: { orgUnitId: true },
  });
  leadershipUnits.forEach((unit) => rootIds.add(unit.orgUnitId));

  return Array.from(
    new Set(Array.from(rootIds).flatMap((rootId) => collectOrgUnitTreeIds(allUnits, rootId)))
  );
}

export async function getApprovableManagedOrgUnitIds(userId: string) {
  const allUnits = await prisma.orgUnit.findMany({ select: { id: true, parentId: true } });
  const rootIds = new Set<string>();

  const legacyManagedUnits = await prisma.orgUnit.findMany({
    where: { managerId: userId },
    select: { id: true },
  });
  legacyManagedUnits.forEach((unit) => rootIds.add(unit.id));

  const leadershipUnits = await prisma.orgUnitLeader.findMany({
    where: { userId, canApprove: true },
    select: { orgUnitId: true },
  });
  leadershipUnits.forEach((unit) => rootIds.add(unit.orgUnitId));

  return Array.from(
    new Set(Array.from(rootIds).flatMap((rootId) => collectOrgUnitTreeIds(allUnits, rootId)))
  );
}

export async function getMentionableOrgUnitIds(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, orgUnitId: true, orgUnit: { select: { level: true } } },
  });

  if (!user || user.role === "Student") return [];

  if (user.role === "Admin") {
    const allUnits = await prisma.orgUnit.findMany({ select: { id: true } });
    return allUnits.map((u) => u.id);
  }

  const managedIds = await getManagedOrgUnitIds(userId);
  if (managedIds.length > 0) return managedIds;

  if (!user.orgUnitId) return [];

  // Non-Leader users (Employee, etc.) only ever see their own unit, never the subtree.
  // Leaders get subtree visibility through `getManagedOrgUnitIds` above.
  // This guard prevents a freshly-allowed Employee at L2 (e.g. Phong/Ban without children)
  // from accidentally inheriting subtree visibility if such children are added later.
  if (user.role !== "Leader") return [user.orgUnitId];

  const allUnits = await prisma.orgUnit.findMany({ select: { id: true, parentId: true } });
  return collectOrgUnitTreeIds(allUnits, user.orgUnitId);
}

export async function getVisibleUserIdsForOrgPanels(user: SessionUser) {
  const current = await prisma.user.findUnique({
    where: { id: user.id },
    select: { role: true, orgUnitId: true, orgUnit: { select: { level: true } } },
  });

  if (!current?.orgUnitId) return [];

  if (isAdmin(user)) return [];

  if (current.role === "Employee") {
    const users = await prisma.user.findMany({
      where: { orgUnitId: current.orgUnitId, role: "Employee" },
      select: { id: true },
    });
    return users.map((visibleUser) => visibleUser.id);
  }

  if (current.role === "Leader") {
    const unitIds = await getManagedOrgUnitIds(user.id);
    const users = await prisma.user.findMany({
      where: { orgUnitId: { in: unitIds }, role: { in: ["Employee", "Leader"] } },
      select: { id: true },
    });
    return users.map((visibleUser) => visibleUser.id);
  }

  return [user.id];
}

export async function getVisibleOrgUnitIdsForOrgPanels(user: SessionUser) {
  if (isAdmin(user)) return [];

  const current = await prisma.user.findUnique({
    where: { id: user.id },
    select: { role: true, orgUnitId: true },
  });

  if (!current?.orgUnitId) return [];
  if (current.role === "Leader") return getManagedOrgUnitIds(user.id);
  return [current.orgUnitId];
}

async function getCurrentUserOrgUnitId(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { orgUnitId: true },
  });
  return user?.orgUnitId ?? null;
}

function canAccessLoadedTask(
  user: SessionUser,
  task: TaskAccessShape,
  managedOrgUnitIds: string[],
  currentOrgUnitId: string | null,
  allowManagedAssigneeOrgVisibility: boolean = false
) {
  if (task.creatorId === user.id) return true;
  if (task.assignees.some((assignee) => assignee.id === user.id)) return true;

  if (task.isPrivate) return false;

  if (isAdmin(user)) return true;

  if (
    currentOrgUnitId &&
    task.assigneeGroups.some((group) => group.id === currentOrgUnitId)
  ) {
    return true;
  }

  if (
    managedOrgUnitIds.length > 0 &&
    task.assigneeGroups.some((group) => managedOrgUnitIds.includes(group.id))
  ) {
    return true;
  }

  if (!allowManagedAssigneeOrgVisibility) {
    return false;
  }

  return task.assignees.some(
    (assignee) =>
      assignee.orgUnitId !== null &&
      assignee.orgUnitId !== undefined &&
      managedOrgUnitIds.includes(assignee.orgUnitId)
  );
}

export async function canReadTask(user: SessionUser, taskId: string) {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: {
      creatorId: true,
      isPrivate: true,
      assignees: { select: { id: true, orgUnitId: true } },
      assigneeGroups: { select: { id: true } },
    },
  });

  if (!task) return { allowed: false, found: false };

  const [managedOrgUnitIds, currentOrgUnitId] = await Promise.all([
    getManagedOrgUnitIds(user.id),
    getCurrentUserOrgUnitId(user.id),
  ]);

  return {
    allowed: canAccessLoadedTask(user, task, managedOrgUnitIds, currentOrgUnitId, false),
    found: true,
  };
}

export async function canReadTaskInBoard(user: SessionUser, taskId: string) {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: {
      creatorId: true,
      isPrivate: true,
      assignees: { select: { id: true, orgUnitId: true } },
      assigneeGroups: { select: { id: true } },
    },
  });

  if (!task) return { allowed: false, found: false };

  const [managedOrgUnitIds, currentOrgUnitId] = await Promise.all([
    getManagedOrgUnitIds(user.id),
    getCurrentUserOrgUnitId(user.id),
  ]);

  return {
    allowed: canAccessLoadedTask(user, task, managedOrgUnitIds, currentOrgUnitId, false),
    found: true,
  };
}

export async function canReadTaskInCalendar(user: SessionUser, taskId: string) {
  return canReadTaskInBoard(user, taskId);
}

export async function canMutateTask(user: SessionUser, taskId: string) {
  return canReadTask(user, taskId);
}

export async function canMutateTaskInBoard(user: SessionUser, taskId: string) {
  return canReadTaskInBoard(user, taskId);
}

export async function canMutateTaskInCalendar(user: SessionUser, taskId: string) {
  return canReadTaskInCalendar(user, taskId);
}

export async function canManageUser(
  actor: SessionUser,
  targetUserId: string,
  targetOrgUnitId?: string | null
) {
  if (isAdmin(actor)) return true;
  if (actor.role !== "Leader") return false;

  const managedOrgUnitIds = await getManagedOrgUnitIds(actor.id);
  if (managedOrgUnitIds.length === 0) return false;

  if (targetOrgUnitId !== undefined) {
    return targetOrgUnitId !== null && managedOrgUnitIds.includes(targetOrgUnitId);
  }

  const target = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { orgUnitId: true },
  });

  return Boolean(target?.orgUnitId && managedOrgUnitIds.includes(target.orgUnitId));
}

export async function canReadPvcActivity(user: SessionUser, activityId: string) {
  const activity = await prisma.pvcActivity.findUnique({
    where: { id: activityId },
    select: { submittedById: true, approvalUnitCode: true, senderUnitCode: true },
  });

  if (!activity) return { allowed: false, found: false };
  if (
    isAdmin(user) ||
    user.pvcRole === "admin" ||
    user.pvcRole === "board" ||
    user.pvcRole === "approver"
  ) {
    return { allowed: true, found: true };
  }
  if (activity.submittedById === user.id) return { allowed: true, found: true };

  const [managedOrgUnitIds, customApprovalUnits] = await Promise.all([
    getApprovableManagedOrgUnitIds(user.id),
    prisma.pvcUserApprovalUnit.findMany({
      where: { userId: user.id },
      select: { orgUnitCode: true },
    }),
  ]);
  const allowedUnitCodes = new Set([
    ...managedOrgUnitIds,
    ...customApprovalUnits.map((u) => u.orgUnitCode),
  ]);

  if (activity.approvalUnitCode && allowedUnitCodes.has(activity.approvalUnitCode)) {
    return { allowed: true, found: true };
  }
  if (activity.senderUnitCode && allowedUnitCodes.has(activity.senderUnitCode)) {
    return { allowed: true, found: true };
  }

  const { getPvcApprovalWhereForUser } = await import("@/lib/pvc/server");
  const approvalWhere = await getPvcApprovalWhereForUser(user.id, user.role);
  if (approvalWhere) {
    const matched = await prisma.pvcActivity.findFirst({
      where: { id: activityId, ...approvalWhere },
      select: { id: true },
    });
    if (matched) return { allowed: true, found: true };
  }

  return { allowed: false, found: true };
}

export async function canApprovePvcActivity(user: SessionUser, activityId: string) {
  const activity = await prisma.pvcActivity.findUnique({
    where: { id: activityId },
    select: { approvalUnitCode: true },
  });

  if (!activity) return { allowed: false, found: false };
  if (isAdmin(user) || user.pvcRole === "admin" || user.pvcRole === "approver") return { allowed: true, found: true };
  if (!activity.approvalUnitCode) return { allowed: false, found: true };

  const managedOrgUnitIds = await getManagedOrgUnitIds(user.id);
  return { allowed: managedOrgUnitIds.includes(activity.approvalUnitCode), found: true };
}

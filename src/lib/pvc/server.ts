import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { getApprovableManagedOrgUnitIds, getManagedOrgUnitIds, isAdmin } from "@/lib/authz";

type SessionUser = {
  id: string;
  role?: string | null;
  pvcRole?: string | null;
};

export function isPvcAdmin(user: SessionUser) {
  return isAdmin(user) || user.pvcRole === "admin" || user.pvcRole === "board";
}

export async function getPvcUserContext(user: SessionUser) {
  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { role: true, orgUnitId: true, orgUnit: { select: { level: true } }, pvcRole: true },
  });
  const [
    managedOrgUnitIds,
    approvableOrgUnitIds,
    approvalWhere,
    secondaryUnits,
    customApprovalUnits,
  ] = await Promise.all([
    getManagedOrgUnitIds(user.id),
    getApprovableManagedOrgUnitIds(user.id),
    getPvcApprovalWhereForUser(user.id, user.role || dbUser?.role || null),
    // D2.a — user's secondary org units (they may attribute submissions to any of these).
    prisma.pvcUserSecondaryOrgUnit.findMany({
      where: { userId: user.id },
      select: { orgUnitCode: true },
    }),
    // D2.b — user's custom approval grants (independent of Leader role).
    prisma.pvcUserApprovalUnit.findMany({
      where: { userId: user.id },
      select: { orgUnitCode: true },
    }),
  ]);

  const secondaryOrgUnitCodes = secondaryUnits.map((row) => row.orgUnitCode);
  const customApprovalOrgUnitCodes = customApprovalUnits.map((row) => row.orgUnitCode);

  return {
    role: user.role || dbUser?.role || null,
    pvcRole: user.pvcRole || dbUser?.pvcRole || null,
    orgUnitId: dbUser?.orgUnitId || null,
    orgUnitLevel: dbUser?.orgUnit?.level ?? null,
    managedOrgUnitIds,
    approvalOrgUnitIds: user.role === "Leader" ? approvableOrgUnitIds : [],
    approvalWhere,
    // D2.a / D2.b — surfaced so callers can validate "may submit to this unit" / "may approve here".
    secondaryOrgUnitCodes,
    customApprovalOrgUnitCodes,
    // Convenience: every unit the user may attribute a submission to (primary + secondary).
    submitableOrgUnitCodes: [
      ...(dbUser?.orgUnitId ? [dbUser.orgUnitId] : []),
      ...secondaryOrgUnitCodes,
    ],
  };
}

export async function getPvcApprovalWhereForUser(userId: string, role?: string | null) {
  // Approval grants come from THREE sources:
  //   1. OrgUnitLeader.canApprove (existing — only when role === "Leader")
  //   2. Legacy OrgUnit.managerId (existing — only when role === "Leader")
  //   3. PvcUserApprovalUnit (D2.b — admin-granted, applies to any role)
  // We always check #3, regardless of role, so a non-Leader can still approve when explicitly granted.
  const customApprovalRows = await prisma.pvcUserApprovalUnit.findMany({
    where: { userId },
    select: { orgUnitCode: true, specialty: true },
  });

  let leaderUnits: { id: string; level: number }[] = [];
  let legacyUnits: { id: string; level: number }[] = [];
  if (role === "Leader") {
    const lr = await prisma.orgUnitLeader.findMany({
      where: { userId, canApprove: true },
      select: { orgUnit: { select: { id: true, level: true } } },
    });
    leaderUnits = lr.map((u) => u.orgUnit);
    legacyUnits = await prisma.orgUnit.findMany({
      where: { managerId: userId },
      select: { id: true, level: true },
    });
  }

  const unitsWithSpecialties = new Map<string, Set<string>>();
  const addGrant = (unitId: string, specialty: string) => {
    if (!unitsWithSpecialties.has(unitId)) {
      unitsWithSpecialties.set(unitId, new Set());
    }
    unitsWithSpecialties.get(unitId)!.add(specialty);
  };

  customApprovalRows.forEach((row) => {
    addGrant(row.orgUnitCode, row.specialty);
  });
  leaderUnits.forEach((unit) => {
    addGrant(unit.id, "GENERAL");
  });
  legacyUnits.forEach((unit) => {
    addGrant(unit.id, "GENERAL");
  });

  const uniqueUnitIds = Array.from(unitsWithSpecialties.keys());
  const units = uniqueUnitIds.length > 0
    ? await prisma.orgUnit.findMany({
        where: { id: { in: uniqueUnitIds } },
        select: { id: true, level: true },
      })
    : [];

  const unitsById = new Map<string, { id: string; level: number }>();
  units.forEach((unit) => unitsById.set(unit.id, unit));

  const getSpecialtyFilter = (specs: Set<string>): Prisma.PvcActivityWhereInput => {
    if (specs.has("GENERAL")) {
      return {};
    }
    return {
      activityDef: {
        requiredSpecialty: { in: Array.from(specs) }
      }
    };
  };

  const whereParts: Prisma.PvcActivityWhereInput[] = [];
  for (const unitId of uniqueUnitIds) {
    const unit = unitsById.get(unitId);
    if (!unit) continue;
    const specs = unitsWithSpecialties.get(unitId);
    if (!specs || specs.size === 0) continue;

    const specialtyFilter = getSpecialtyFilter(specs);

    if (unit.level === 3) {
      whereParts.push({
        submittedBy: {
          role: "Employee",
          orgUnitId: unit.id,
        },
        ...specialtyFilter,
      });
    }

    if (unit.level === 1 || unit.level === 2) {
      const children = await prisma.orgUnit.findMany({
        where: { parentId: unit.id },
        select: { id: true },
      });
      const childIds = children.map((childUnit) => childUnit.id);
      whereParts.push({
        submittedBy: {
          role: "Leader",
          orgUnitId: { in: childIds },
        },
        ...specialtyFilter,
      });
    }

    if (unit.level === 1) {
      whereParts.push({
        submittedBy: {
          role: "Employee",
          orgUnitId: { in: await getManagedOrgUnitIds(userId) },
        },
        ...specialtyFilter,
      });
    }

    // Explicit routing (D2.a / D2.c) applied per-unit with its specific specialties
    whereParts.push({
      senderUnitCode: unitId,
      ...specialtyFilter,
    });
    whereParts.push({
      approvalUnitCode: unitId,
      ...specialtyFilter,
    });
  }

  if (whereParts.length === 0) return null;
  return {
    submittedById: { not: userId },
    OR: whereParts,
  };
}

export async function ensurePvcOrgUnitsFromMainOrg() {
  const units = await prisma.orgUnit.findMany({
    select: { id: true, name: true, parentId: true, level: true },
    orderBy: [{ level: "asc" }, { name: "asc" }],
  });

  for (const unit of units) {
    await prisma.pvcOrgUnit.upsert({
      where: { code: unit.id },
      update: {
        name: unit.name,
        parentCode: unit.parentId,
        sortOrder: unit.level,
      },
      create: {
        code: unit.id,
        name: unit.name,
        parentCode: unit.parentId,
        sortOrder: unit.level,
      },
    });
  }

  return units;
}

export async function getPvcReadableWhere(user: SessionUser) {
  if (isPvcAdmin(user)) return {};

  const context = await getPvcUserContext(user);

  return {
    OR: [
      { submittedById: user.id },
      ...(context.approvalWhere ? [context.approvalWhere] : []),
    ],
  };
}

export async function canApprovePvcUnit(user: SessionUser, approvalUnitCode: string | null) {
  if (!approvalUnitCode) return false;
  if (isAdmin(user) || user.pvcRole === "admin" || user.pvcRole === "approver") return true;
  const context = await getPvcUserContext(user);
  if (!context.approvalWhere) return false;
  return (
    context.approvalOrgUnitIds.includes(approvalUnitCode) ||
    context.customApprovalOrgUnitCodes.includes(approvalUnitCode)
  );
}

export async function canApprovePvcActivityByRule(user: SessionUser, activityId: string) {
  const activity = await prisma.pvcActivity.findUnique({
    where: { id: activityId },
    select: { id: true, submittedById: true },
  });
  if (!activity) return { allowed: false, found: false };

  // Anti-self-approval: a user cannot approve their own activity under any role.
  if (activity.submittedById === user.id) {
    return { allowed: false, found: true };
  }

  if (isAdmin(user) || user.pvcRole === "admin" || user.pvcRole === "approver") {
    return { allowed: true, found: true };
  }

  const context = await getPvcUserContext(user);
  if (!context.approvalWhere) return { allowed: false, found: true };

  const matchingActivity = await prisma.pvcActivity.findFirst({
    where: {
      id: activityId,
      ...context.approvalWhere,
    },
    select: { id: true },
  });

  return { allowed: Boolean(matchingActivity), found: true };
}


/**
 * Find user IDs who can approve a given PVC activity. Used by submit/resubmit handlers to
 * notify the right people that something is now waiting for their decision.
 *
 * Approvers are:
 *  - Leaders whose `orgUnitLeader.canApprove = true` on the submitter's org unit OR any ancestor
 *  - Legacy `OrgUnit.managerId` of the submitter's unit OR any ancestor
 *  - Users with `pvcRole` in ["admin", "approver", "board"]
 *
 * The submitter is excluded so they don't ping themselves.
 */
export async function findPvcApproverIdsForActivity(activityId: string): Promise<string[]> {
  const activity = await prisma.pvcActivity.findUnique({
    where: { id: activityId },
    select: {
      submittedBy: { select: { id: true, orgUnitId: true } },
      approvalUnitCode: true,
    },
  });

  const submitterId = activity?.submittedBy?.id || null;
  const submitterUnitId = activity?.submittedBy?.orgUnitId || null;
  const approvalUnitId = activity?.approvalUnitCode || null;

  // Always notify pvc-role approvers in addition to org leaders.
  const pvcRolePromise = prisma.user.findMany({
    where: { pvcRole: { in: ["admin", "approver", "board"] }, disabled: false },
    select: { id: true },
  });

  // If neither anchor is known, fall back to pvc-role only.
  if (!submitterUnitId && !approvalUnitId) {
    const pvcRoleUsers = await pvcRolePromise;
    const out = new Set<string>();
    pvcRoleUsers.forEach((u) => out.add(u.id));
    if (submitterId) out.delete(submitterId);
    return Array.from(out);
  }

  // Walk the org chain from BOTH anchors (submitter's unit + activity's approval unit) up to
  // root, then union. This makes forwarded activities (where approvalUnitCode points at a unit
  // outside the submitter's chain) still notify the new target unit's approvers.
  const allUnits = await prisma.orgUnit.findMany({ select: { id: true, parentId: true, managerId: true } });
  const unitById = new Map(allUnits.map((u) => [u.id, u]));
  const chain = new Set<string>();
  const walk = (startId: string | null) => {
    let cursorId: string | null = startId;
    while (cursorId) {
      if (chain.has(cursorId)) break;
      chain.add(cursorId);
      cursorId = unitById.get(cursorId)?.parentId || null;
    }
  };
  walk(submitterUnitId);
  walk(approvalUnitId);
  const chainIds = Array.from(chain);

  const [leaderRows, customApproverRows, pvcRoleUsers] = await Promise.all([
    prisma.orgUnitLeader.findMany({
      where: { orgUnitId: { in: chainIds }, canApprove: true },
      select: { userId: true },
    }),
    // D2.b — users with explicit PvcUserApprovalUnit grants on any unit in the submitter's chain
    // get notified too, regardless of their app role.
    prisma.pvcUserApprovalUnit.findMany({
      where: { orgUnitCode: { in: chainIds } },
      select: { userId: true },
    }),
    pvcRolePromise,
  ]);

  const out = new Set<string>();
  leaderRows.forEach((r) => out.add(r.userId));
  customApproverRows.forEach((r) => out.add(r.userId));
  for (const id of chainIds) {
    const managerId = unitById.get(id)?.managerId;
    if (managerId) out.add(managerId);
  }
  pvcRoleUsers.forEach((u) => out.add(u.id));
  if (submitterId) out.delete(submitterId);

  return Array.from(out);
}
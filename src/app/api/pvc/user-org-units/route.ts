import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ensurePvcOrgUnitsFromMainOrg, isPvcAdmin } from "@/lib/pvc/server";

/**
 * Admin-only management of D2 user-unit assignments.
 *
 * Two kinds, one resource:
 *   - "secondary" -> PvcUserSecondaryOrgUnit (D2.a)
 *   - "approval"  -> PvcUserApprovalUnit (D2.b)
 *
 * GET    ?userId=X                                    — list both kinds for a user
 * POST   { userId, orgUnitCode, kind }                — add an assignment
 * DELETE ?userId=X&orgUnitCode=Y&kind=secondary|approval — remove an assignment
 */

type Kind = "secondary" | "approval";
function isKind(value: unknown): value is Kind {
  return value === "secondary" || value === "approval";
}

async function requireAdmin() {
  const session = await getServerSession(authOptions);
  if (!session) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  if (!isPvcAdmin(session.user)) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { session };
}

export async function GET(request: Request) {
  const { error } = await requireAdmin();
  if (error) return error;

  const userId = new URL(request.url).searchParams.get("userId");
  if (!userId) return NextResponse.json({ error: "userId is required" }, { status: 400 });

  const [secondary, approval] = await Promise.all([
    prisma.pvcUserSecondaryOrgUnit.findMany({
      where: { userId },
      select: { orgUnitCode: true, orgUnit: { select: { name: true } } },
    }),
    prisma.pvcUserApprovalUnit.findMany({
      where: { userId },
      select: { orgUnitCode: true, specialty: true, orgUnit: { select: { name: true } } },
    }),
  ]);

  const shapeSecondary = (rows: { orgUnitCode: string; orgUnit: { name: string } | null }[]) =>
    rows.map((row) => ({ orgUnitCode: row.orgUnitCode, name: row.orgUnit?.name || row.orgUnitCode }));

  const shapeApproval = (rows: { orgUnitCode: string; specialty: string; orgUnit: { name: string } | null }[]) =>
    rows.map((row) => ({ orgUnitCode: row.orgUnitCode, specialty: row.specialty, name: row.orgUnit?.name || row.orgUnitCode }));

  return NextResponse.json({
    secondary: shapeSecondary(secondary),
    approval: shapeApproval(approval),
  });
}

export async function POST(request: Request) {
  const { error } = await requireAdmin();
  if (error) return error;

  const body = await request.json().catch(() => null);
  const userId = typeof body?.userId === "string" ? body.userId : "";
  const orgUnitCode = typeof body?.orgUnitCode === "string" ? body.orgUnitCode : "";
  const kind = body?.kind;
  const specialty = typeof body?.specialty === "string" ? body.specialty : "GENERAL";
  if (!userId || !orgUnitCode || !isKind(kind)) {
    return NextResponse.json({ error: "userId, orgUnitCode, kind required" }, { status: 400 });
  }

  // Mirror OrgUnit -> PvcOrgUnit so the FK exists if the unit was just created.
  await ensurePvcOrgUnitsFromMainOrg();

  const [user, orgUnit] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true } }),
    prisma.pvcOrgUnit.findUnique({ where: { code: orgUnitCode }, select: { code: true } }),
  ]);
  if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
  if (!orgUnit) return NextResponse.json({ error: "Org unit not found" }, { status: 404 });

  try {
    if (kind === "secondary") {
      await prisma.pvcUserSecondaryOrgUnit.create({ data: { userId, orgUnitCode } });
    } else {
      await prisma.pvcUserApprovalUnit.create({ data: { userId, orgUnitCode, specialty } });
    }
    return NextResponse.json({ success: true });
  } catch (e: any) {
    if (e?.code === "P2002") {
      // Already assigned -> treat as idempotent success so the UI doesn't surface a noisy error.
      return NextResponse.json({ success: true, alreadyAssigned: true });
    }
    console.error("PVC user-org-units POST error:", e);
    return NextResponse.json({ error: "Failed to assign" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const { error } = await requireAdmin();
  if (error) return error;

  const url = new URL(request.url);
  const userId = url.searchParams.get("userId");
  const orgUnitCode = url.searchParams.get("orgUnitCode");
  const kind = url.searchParams.get("kind");
  const specialty = url.searchParams.get("specialty") || "GENERAL";
  if (!userId || !orgUnitCode || !isKind(kind)) {
    return NextResponse.json({ error: "userId, orgUnitCode, kind required" }, { status: 400 });
  }

  try {
    if (kind === "secondary") {
      await prisma.pvcUserSecondaryOrgUnit.delete({
        where: { userId_orgUnitCode: { userId, orgUnitCode } },
      });
    } else {
      await prisma.pvcUserApprovalUnit.delete({
        where: { userId_orgUnitCode_specialty: { userId, orgUnitCode, specialty } },
      });
    }
    return NextResponse.json({ success: true });
  } catch (e: any) {
    if (e?.code === "P2025") {
      // Not found -> treat as success (idempotent unassign).
      return NextResponse.json({ success: true, notFound: true });
    }
    console.error("PVC user-org-units DELETE error:", e);
    return NextResponse.json({ error: "Failed to remove" }, { status: 500 });
  }
}
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { canReadPvcActivity, isAdmin } from "@/lib/authz";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  try {
    const access = await canReadPvcActivity(session.user, id);
    if (!access.found) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const activity = await prisma.pvcActivity.findUnique({
      where: { id },
      include: {
        submittedBy: { select: { id: true, name: true, pvcOrgUnitCode: true } },
        approvalUnit: { select: { code: true, name: true } },
        senderUnit: { select: { code: true, name: true } },
        activityDef: { select: { approvalFlow: true, requiredSpecialty: true } },
        files: true,
        forwards: {
          include: {
            fromUnit: { select: { name: true } },
            toUnit: { select: { name: true } },
            byUser: { select: { name: true } }
          },
          orderBy: { createdAt: "asc" }
        }
      }
    });

    if (!activity) return NextResponse.json({ error: "Not found" }, { status: 404 });

    return NextResponse.json({
      activity: {
        id: activity.id,
        activityName: activity.activityName,
        academicYear: activity.academicYear,
        status: activity.status,
        activityDefId: activity.activityDefId,
        approvalFlow: activity.activityDef?.approvalFlow || "DIRECT",
        requiredSpecialty: activity.activityDef?.requiredSpecialty || "GENERAL",
        description: activity.description,
        creditHours: activity.creditHours,
        rejectionReason: activity.rejectionReason,
        submittedBy: activity.submittedById,
        submitterName: activity.submittedBy?.name || "Unknown",
        submitterPvcOrgUnitCode: activity.submittedBy?.pvcOrgUnitCode || null,
        approvalUnitCode: activity.approvalUnitCode,
        approvalUnitName: activity.approvalUnit?.name || null,
        senderUnitCode: activity.senderUnitCode,
        senderUnitName: activity.senderUnit?.name || null,
        evidence: {
          files: activity.files.map(f => ({ id: f.id, originalName: f.originalName }))
        },
        forwards: activity.forwards.map(fw => ({
          id: fw.id,
          fromUnitName: fw.fromUnit?.name || fw.fromUnitCode || "N/A",
          toUnitName: fw.toUnit?.name || fw.toUnitCode,
          byUserName: fw.byUser?.name || fw.byUserId,
          note: fw.note,
          createdAt: fw.createdAt
        }))
      }
    });
  } catch {
    return NextResponse.json({ error: "Failed to fetch activity" }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  try {
    const activity = await prisma.pvcActivity.findUnique({
      where: { id },
      select: { submittedById: true, status: true },
    });
    if (!activity) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const canDelete =
      isAdmin(session.user) ||
      session.user.pvcRole === "admin" ||
      (activity.submittedById === session.user.id &&
        (activity.status === "pending" || activity.status === "pending_final"));


    if (!canDelete) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Use a dedicated "withdrawn" status so approver rejections (status="rejected") stay clean
    // and reports built off rejectionReason are not poisoned by owner-initiated deletions.
    // We only allow withdrawing from the "pending" state (or for admins/board, any state),
    // so legitimate decisions cannot be reverse-engineered through this endpoint.
    await prisma.pvcActivity.update({
      where: { id },
      data: {
        status: "withdrawn",
        rejectionReason: null,
      },
    });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Failed to delete" }, { status: 500 });
  }
}

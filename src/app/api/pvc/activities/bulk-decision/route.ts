import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getPvcUserContext, isPvcAdmin } from "@/lib/pvc/server";
import { NotificationEngine } from "@/lib/NotificationEngine";

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { status, activityDefId } = await request.json().catch(() => ({}));
  if (status !== "approved") {
    return NextResponse.json({ error: "Only bulk approval is supported" }, { status: 400 });
  }

  const context = await getPvcUserContext(session.user);
  const canBulkApprove = isPvcAdmin(session.user) || Boolean(context.approvalWhere);
  if (!canBulkApprove) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Capture which activities will be approved BEFORE the update so we can fan out notifications
  // afterwards. updateMany does not return rows, and re-querying after the change loses the
  // boundary between "I just approved" and "already approved".
  const whereClause = {
    status: { in: ["pending", "pending_final"] },
    ...(activityDefId ? { activityDefId } : {}),
    ...(isPvcAdmin(session.user) ? {} : context.approvalWhere || { id: "__none__" }),
  };

  const targets = await prisma.pvcActivity.findMany({
    where: whereClause,
    select: {
      id: true,
      status: true,
      activityName: true,
      submittedById: true,
      approvalUnitCode: true,
      approvalUnit: { select: { name: true } },
      activityDef: {
        select: {
          approvalFlow: true,
          defaultApprovalUnitCode: true,
        },
      },
    },
  });

  if (targets.length === 0) {
    return NextResponse.json({ success: true, count: 0 });
  }

  const approverUnit = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { orgUnit: { select: { id: true, name: true } } },
  });

  let updatedCount = 0;
  for (const t of targets) {
    const isTwoStageFirstStep =
      t.status === "pending" &&
      t.activityDef?.approvalFlow === "TWO_STAGE" &&
      Boolean(t.activityDef.defaultApprovalUnitCode);

    const nextStatus = isTwoStageFirstStep ? "pending_final" : "approved";
    const nextApprovalUnitCode = isTwoStageFirstStep
      ? t.activityDef!.defaultApprovalUnitCode!
      : t.approvalUnitCode;
    const approvedByCode = approverUnit?.orgUnit?.id || t.approvalUnitCode || null;
    const approvedByName = approverUnit?.orgUnit?.name || t.approvalUnit?.name || null;

    const res = await prisma.pvcActivity.updateMany({
      where: { id: t.id, status: t.status },
      data: {
        status: nextStatus,
        approvalUnitCode: nextApprovalUnitCode,
        rejectionReason: null,
        approvedByUnitCode: nextStatus === "approved" ? approvedByCode : null,
        approvedByUnitName: nextStatus === "approved" ? approvedByName : null,
      },
    });

    if (res.count > 0) {
      updatedCount += res.count;
      if (isTwoStageFirstStep) {
        await prisma.pvcActivityApprovalForward.create({
          data: {
            activityId: t.id,
            fromUnitCode: t.approvalUnitCode,
            toUnitCode: t.activityDef!.defaultApprovalUnitCode!,
            byUserId: session.user.id,
            note: "Khoa/Bộ môn đã sơ duyệt hàng loạt và chuyển tiếp hệ thống lên Phòng chuyên môn",
          },
        }).catch((err) => console.error("PVC bulk forward record skipped:", err));
      }

      if (t.submittedById) {
        const bodyText =
          nextStatus === "pending_final"
            ? `Hoạt động "${t.activityName}" của bạn đã được sơ duyệt và chuyển tiếp lên phòng chuyên môn.`
            : `Hoạt động "${t.activityName}" của bạn đã được DUYỆT ✅.`;
        NotificationEngine.send({
          userId: t.submittedById,
          title: "Cập nhật PVCĐ 📝",
          body: bodyText,
          type: "PVC_DECISION",
        }).catch((err) => console.error("PVC bulk-decision notification skipped:", err));
      }
    }
  }

  return NextResponse.json({ success: true, count: updatedCount });
}

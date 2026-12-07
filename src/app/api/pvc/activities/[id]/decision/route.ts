import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NotificationEngine } from "@/lib/NotificationEngine";
import { canApprovePvcActivityByRule, findPvcApproverIdsForActivity } from "@/lib/pvc/server";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  try {
    const { status, rejectionReason } = await req.json();
    if (status !== "approved" && status !== "rejected") {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }

    const access = await canApprovePvcActivityByRule(session.user, id);
    if (!access.found) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    
    const current = await prisma.pvcActivity.findUnique({
      where: { id },
      select: {
        status: true,
        approvalUnitCode: true,
        approvalUnit: { select: { name: true } },
        activityDefId: true,
        activityDef: {
          select: {
            approvalFlow: true,
            defaultApprovalUnitCode: true,
          }
        },
        activityName: true,
        submittedById: true,
      },
    });
    if (!current) return NextResponse.json({ error: "Not found" }, { status: 404 });

    let nextStatus = status;
    let nextApprovalUnitCode = current.approvalUnitCode;
    let shouldForward = false;

    if (status === "approved") {
      if (current.status === "pending") {
        if (current.activityDef?.approvalFlow === "TWO_STAGE" && current.activityDef.defaultApprovalUnitCode) {
          nextStatus = "pending_final";
          nextApprovalUnitCode = current.activityDef.defaultApprovalUnitCode;
          shouldForward = true;
        } else {
          nextStatus = "approved";
        }
      } else if (current.status === "pending_final") {
        nextStatus = "approved";
      } else {
        return NextResponse.json({ error: "Activity is not pending approval" }, { status: 409 });
      }
    } else {
      // Rejection
      if (current.status !== "pending" && current.status !== "pending_final") {
        return NextResponse.json({ error: "Activity is not pending approval" }, { status: 409 });
      }
      nextStatus = "rejected";
    }

    // Record the approver's own org unit (not the target approval unit). Falls back to the
    // approval unit when the actor is system-level (admin without a unit) so the column is
    // never empty for an approved row.
    const approverUnit = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { orgUnit: { select: { id: true, name: true } } },
    });
    const approvedByCode = approverUnit?.orgUnit?.id || current.approvalUnitCode || null;
    const approvedByName = approverUnit?.orgUnit?.name || current.approvalUnit?.name || null;

    const updated = await prisma.pvcActivity.update({
      where: { id },
      data: {
        status: nextStatus,
        approvalUnitCode: nextApprovalUnitCode,
        rejectionReason: nextStatus === "rejected" ? rejectionReason : null,
        approvedByUnitCode: nextStatus === "approved" ? approvedByCode : null,
        approvedByUnitName: nextStatus === "approved" ? approvedByName : null,
      }
    });

    if (shouldForward) {
      await prisma.pvcActivityApprovalForward.create({
        data: {
          activityId: id,
          fromUnitCode: current.approvalUnitCode,
          toUnitCode: current.activityDef.defaultApprovalUnitCode!,
          byUserId: session.user.id,
          note: "Khoa/Bộ môn đã sơ duyệt và chuyển tiếp hệ thống lên Phòng chuyên môn",
        }
      });

      // Notify final approvers of the stage 2 unit
      findPvcApproverIdsForActivity(id)
        .then((approverIds) => {
          for (const userId of approverIds) {
            NotificationEngine.send({
              userId,
              title: "PVCĐ: hoạt động chờ duyệt cấp tiếp theo",
              body: `Hoạt động "${current.activityName}" đã được sơ duyệt và đang chờ đơn vị của bạn duyệt tiếp.`,
              type: "PVC_PENDING",
            }).catch((err) => console.error("PVC forward notification skipped:", err));
          }
        })
        .catch((err) => console.error("PVC forward approver lookup failed:", err));
    }

    // Notify Submitter
    if (updated.submittedById) {
      let bodyText = "";
      if (nextStatus === "approved") {
        bodyText = `Hoạt động "${updated.activityName}" của bạn đã được DUYỆT hoàn toàn ✅.`;
      } else if (nextStatus === "pending_final") {
        bodyText = `Hoạt động "${updated.activityName}" của bạn đã được sơ duyệt và chuyển tiếp lên phòng chuyên môn.`;
      } else {
        bodyText = `Hoạt động "${updated.activityName}" của bạn đã bị TỪ CHỐI ❌.`;
      }

      await NotificationEngine.send({
        userId: updated.submittedById,
        title: "Cập nhật PVCĐ 📁",
        body: bodyText
      });
    }

    return NextResponse.json({ success: true });
  } catch (e: any) {
    console.error("PVC Decision Error:", e);
    return NextResponse.json({ error: "Failed to update decision" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NotificationEngine } from "@/lib/NotificationEngine";
import {
  canApprovePvcActivityByRule,
  canApprovePvcUnit,
  findPvcApproverIdsForActivity,
} from "@/lib/pvc/server";

/**
 * D2.c — Forward a pending PVC activity to a different approval unit.
 *
 * Authorization:
 *   1. Caller must already be allowed to approve THIS activity (i.e. they were a valid
 *      approver on the activity's current approvalUnitCode chain).
 *   2. The target unit must be one the caller is also allowed to approve, OR an admin/board
 *      user is making the call (admins can route anywhere).
 *
 * Effects (single transaction):
 *   - Create a PvcActivityApprovalForward audit row (`fromUnitCode` -> `toUnitCode`).
 *   - Update the activity's approvalUnitCode to the new target.
 *   - Activity stays "pending" — no decision is implied by forwarding.
 *
 * Loop / abuse guards:
 *   - Activity must be `pending`.
 *   - Hard cap on forwards-per-activity (default 5) so a forward loop cannot run away.
 *   - Cannot forward to the unit the activity is already routed to.
 *
 * Notifications fire AFTER the transaction commits, so a notification engine outage cannot
 * roll back a successful forward.
 */

const MAX_FORWARDS_PER_ACTIVITY = 5;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const toUnitCode = typeof body?.toUnitCode === "string" ? body.toUnitCode.trim() : "";
  const note = typeof body?.note === "string" ? body.note.trim().slice(0, 500) : null;
  if (!toUnitCode) {
    return NextResponse.json({ error: "toUnitCode is required" }, { status: 400 });
  }

  // 1. Caller must be an approver of the activity in its current state.
  const access = await canApprovePvcActivityByRule(session.user, id);
  if (!access.found) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  // 2. Caller must be allowed to approve at the destination too. canApprovePvcUnit short-circuits
  //    true for app admin / pvc admin / pvc approver, otherwise checks Leader scope + custom grants.
  const allowedAtTarget = await canApprovePvcUnit(session.user, toUnitCode);
  if (!allowedAtTarget) {
    return NextResponse.json(
      { error: "Bạn không có quyền duyệt cho đơn vị đích." },
      { status: 403 },
    );
  }

  // 3. Snapshot the activity & validate state.
  const current = await prisma.pvcActivity.findUnique({
    where: { id },
    select: {
      status: true,
      approvalUnitCode: true,
      activityName: true,
      submittedById: true,
      _count: { select: { forwards: true } },
    },
  });
  if (!current) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (current.status !== "pending") {
    return NextResponse.json({ error: "Chỉ có thể chuyển tiếp hoạt động đang chờ duyệt." }, { status: 409 });
  }
  if (current.approvalUnitCode === toUnitCode) {
    return NextResponse.json({ error: "Hoạt động đã thuộc đơn vị đích." }, { status: 409 });
  }
  if (current._count.forwards >= MAX_FORWARDS_PER_ACTIVITY) {
    return NextResponse.json(
      { error: `Hoạt động đã chuyển tiếp tối đa ${MAX_FORWARDS_PER_ACTIVITY} lần.` },
      { status: 409 },
    );
  }

  const targetUnit = await prisma.pvcOrgUnit.findUnique({
    where: { code: toUnitCode },
    select: { code: true, name: true },
  });
  if (!targetUnit) {
    return NextResponse.json({ error: "Đơn vị đích không tồn tại." }, { status: 404 });
  }

  // 4. Apply the change atomically: write the audit row + update the activity, gated on
  //    `status === "pending"` so a concurrent decision can't be silently overwritten.
  let forwarded;
  try {
    forwarded = await prisma.$transaction(async (tx) => {
      const updated = await tx.pvcActivity.update({
        where: { id, status: "pending" },
        data: { approvalUnitCode: toUnitCode },
        select: { id: true, activityName: true, submittedById: true },
      });
      await tx.pvcActivityApprovalForward.create({
        data: {
          activityId: id,
          fromUnitCode: current.approvalUnitCode,
          toUnitCode,
          byUserId: session.user.id,
          note,
        },
      });
      return updated;
    });
  } catch (e: any) {
    if (e?.code === "P2025") {
      return NextResponse.json(
        { error: "Hoạt động đã thay đổi trạng thái. Vui lòng tải lại và thử lại." },
        { status: 409 },
      );
    }
    console.error("PVC forward transaction failed:", e);
    return NextResponse.json({ error: "Chuyển tiếp thất bại." }, { status: 500 });
  }

  // 5. Notifications — fire-and-forget. Both the new unit's approvers and the original
  //    submitter are kept in the loop so nobody is surprised by where the activity went.
  findPvcApproverIdsForActivity(forwarded.id)
    .then((approverIds) => {
      for (const userId of approverIds) {
        NotificationEngine.send({
          userId,
          title: "PVCĐ: hoạt động được chuyển tiếp",
          body: `Hoạt động "${forwarded.activityName}" vừa được chuyển tiếp sang ${targetUnit.name} và chờ bạn duyệt.`,
          type: "PVC_FORWARDED",
        }).catch((err) => console.error("PVC forward approver notification skipped:", err));
      }
    })
    .catch((err) => console.error("PVC forward approver lookup failed:", err));

  if (forwarded.submittedById && forwarded.submittedById !== session.user.id) {
    NotificationEngine.send({
      userId: forwarded.submittedById,
      title: "Cập nhật PVCĐ 📨",
      body: `Hoạt động "${forwarded.activityName}" của bạn vừa được chuyển sang ${targetUnit.name} để duyệt.`,
      type: "PVC_FORWARDED",
    }).catch((err) => console.error("PVC forward submitter notification skipped:", err));
  }

  return NextResponse.json({ success: true });
}
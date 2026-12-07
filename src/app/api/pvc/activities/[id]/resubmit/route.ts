import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ensurePvcOrgUnitsFromMainOrg, getPvcUserContext, findPvcApproverIdsForActivity } from "@/lib/pvc/server";
import { NotificationEngine } from "@/lib/NotificationEngine";
import { persistPvcFile, deletePvcFile, PVC_MAX_UPLOAD_BYTES, PVC_MAX_FILES_PER_SUBMISSION, PVC_ALLOWED_TYPES } from "@/lib/pvc/uploads";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const existing = await prisma.pvcActivity.findUnique({
    where: { id },
    select: { submittedById: true, status: true },
  });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (existing.submittedById !== session.user.id || existing.status !== "rejected") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await ensurePvcOrgUnitsFromMainOrg();
  const formData = await request.formData();
  const academicYear = String(formData.get("academicYear") || "");
  const activityDefId = String(formData.get("activityDefId") || "");
  const activityName = String(formData.get("activityName") || "");
  const creditHours = Number.parseFloat(String(formData.get("creditHours") || "0"));
  const approvalUnitCode = String(formData.get("approvalUnitCode") || "");
  const description = String(formData.get("description") || "");

  if (!academicYear || !activityDefId || !activityName || !approvalUnitCode) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }
  if (!Number.isFinite(creditHours) || creditHours < 0 || creditHours > 100) {
    return NextResponse.json({ error: "Invalid credit hours" }, { status: 400 });
  }

  const approvalUnit = await prisma.pvcOrgUnit.findUnique({ where: { code: approvalUnitCode }, select: { code: true } });
  if (!approvalUnit) return NextResponse.json({ error: "Invalid approval unit" }, { status: 400 });

  // Mirror the catalog rule from POST so resubmit can't smuggle a junk activityDefId past validation.
  const definition = await prisma.pvcActivityDefinition.findUnique({
    where: { code: activityDefId },
    select: { isActive: true, maxCredits: true },
  });
  if (!definition || !definition.isActive) {
    const knownLegacy = await prisma.pvcActivity.findFirst({
      where: { activityDefId },
      select: { id: true },
    });
    if (!knownLegacy) {
      return NextResponse.json({ error: "Invalid activity definition" }, { status: 400 });
    }
  } else if (definition.maxCredits > 0 && creditHours > definition.maxCredits) {
    return NextResponse.json(
      { error: `Số giờ tín chỉ tối đa cho hoạt động này là ${definition.maxCredits}.` },
      { status: 400 }
    );
  }

  const replaceEvidence = String(formData.get("replaceEvidence") || "") === "true";
  const rawFiles = formData.getAll("files");
  const incomingFiles: File[] = [];
  for (const item of rawFiles) {
    if (item instanceof File && item.size > 0) incomingFiles.push(item);
  }
  if (incomingFiles.length > PVC_MAX_FILES_PER_SUBMISSION) {
    return NextResponse.json({ error: `Quá nhiều tệp đính kèm (tối đa ${PVC_MAX_FILES_PER_SUBMISSION}).` }, { status: 400 });
  }
  for (const f of incomingFiles) {
    if (f.size > PVC_MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: `Tệp "${f.name}" vượt quá dung lượng cho phép.` }, { status: 413 });
    }
    if (!f.type || !PVC_ALLOWED_TYPES.has(f.type)) {
      return NextResponse.json({ error: `Định dạng tệp "${f.name}" không được hỗ trợ.` }, { status: 415 });
    }
  }

  const context = await getPvcUserContext(session.user);
  // Optimistic guard: only succeed if the row is still in `rejected` state when we write. This
  // protects against an approver flipping the decision between our earlier read and this update.
  let activity;
  try {
    const submittedSenderUnitCode = formData.get("senderUnitCode") as string;
    const senderUnitCode = (submittedSenderUnitCode && context.submitableOrgUnitCodes.includes(submittedSenderUnitCode))
      ? submittedSenderUnitCode
      : context.orgUnitId;

    activity = await prisma.pvcActivity.update({
      where: { id, status: "rejected" },
      data: {
        academicYear,
        activityDefId,
        activityName,
        creditHours,
        approvalUnitCode,
        description,
        senderUnitCode,
        status: "pending",
        rejectionReason: null,
      },
    });
  } catch (e: any) {
    if (e?.code === "P2025") {
      return NextResponse.json(
        { error: "Hoạt động đã thay đổi trạng thái. Vui lòng tải lại và thử lại." },
        { status: 409 }
      );
    }
    throw e;
  }

  // If the user ticked "replace evidence", purge existing files (DB + disk) before persisting new ones.
  if (replaceEvidence) {
    const oldFiles = await prisma.pvcActivityFile.findMany({
      where: { activityId: id },
      select: { id: true, storagePath: true },
    });
    for (const f of oldFiles) {
      await deletePvcFile(f.storagePath).catch(() => undefined);
    }
    await prisma.pvcActivityFile.deleteMany({ where: { activityId: id } });
  }

  // Persist new files. On failure roll back disk-side and report; the activity already moved to
  // pending, but the user can retry attaching files via another resubmit.
  const persistedPaths: string[] = [];
  try {
    for (const f of incomingFiles) {
      const { storagePath } = await persistPvcFile(f);
      persistedPaths.push(storagePath);
      await prisma.pvcActivityFile.create({
        data: {
          activityId: id,
          originalName: f.name,
          storagePath,
          mimeType: f.type || null,
          sizeBytes: BigInt(f.size),
        },
      });
    }
  } catch (uploadErr) {
    for (const p of persistedPaths) {
      await deletePvcFile(p).catch(() => undefined);
    }
    console.error("PVC resubmit upload error:", uploadErr);
    return NextResponse.json({ error: "Đã cập nhật hoạt động nhưng tải tệp đính kèm thất bại. Vui lòng đính kèm lại." }, { status: 500 });
  }

  // Notify approvers that the activity is back in the pending queue.
  findPvcApproverIdsForActivity(activity.id)
    .then((approverIds) => {
      for (const userId of approverIds) {
        NotificationEngine.send({
          userId,
          title: "PVCĐ: hoạt động đã gửi lại",
          body: `Hoạt động "${activity.activityName}" vừa được gửi lại và chờ bạn duyệt.`,
          type: "PVC_PENDING",
        }).catch((err) => console.error("PVC resubmit notification skipped:", err));
      }
    })
    .catch((err) => console.error("PVC approver lookup failed:", err));

  return NextResponse.json({ success: true, activity });
}

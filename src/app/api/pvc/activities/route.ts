import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { isAdmin } from "@/lib/authz";
import { ensurePvcOrgUnitsFromMainOrg, getPvcReadableWhere, getPvcUserContext, findPvcApproverIdsForActivity } from "@/lib/pvc/server";
import { NotificationEngine } from "@/lib/NotificationEngine";
import { canSubmitPvcByLevel, isPvcBoardCatalogView } from "@/lib/pvc/levelPolicy.shared";
import { persistPvcFile, deletePvcFile, PVC_MAX_UPLOAD_BYTES, PVC_MAX_FILES_PER_SUBMISSION, PVC_ALLOWED_TYPES } from "@/lib/pvc/uploads";

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") || "";
  const academicYear = searchParams.get("academicYear") || "";
  const status = searchParams.get("status") || "";
  const activityDefId = searchParams.get("activityDefId") || "";

  try {
    const whereClause: Prisma.PvcActivityWhereInput = await getPvcReadableWhere(session.user);

    if (q) {
      whereClause.activityName = { contains: q, mode: 'insensitive' };
    }
    if (academicYear) {
      whereClause.academicYear = academicYear;
    }
    if (status) {
      if (status === "pending") {
        whereClause.status = { in: ["pending", "pending_final"] };
      } else {
        whereClause.status = status;
      }
    } else {
      // Hide owner-withdrawn rows from the default list. Owners pressed Delete; treating it
      // as soft-deleted matches the user mental model. Reports that need them can pass
      // ?status=withdrawn explicitly.
      whereClause.status = { not: "withdrawn" };
    }
    if (activityDefId) {
      whereClause.activityDefId = activityDefId;
    }

    const activities = await prisma.pvcActivity.findMany({
      where: whereClause,
      include: {
        submittedBy: { select: { id: true, name: true, pvcOrgUnitCode: true } },
        approvalUnit: { select: { code: true, name: true } },
        files: true
      },
      orderBy: { createdAt: "desc" },
      take: Math.min(Number(searchParams.get("limit") || "50"), 500)
    });

    const mappedActivities = activities.map(a => ({
      id: a.id,
      activityName: a.activityName,
      academicYear: a.academicYear,
      status: a.status,
      submittedById: a.submittedById,
      submitterName: a.submittedBy?.name || "Unknown",
      submitterPvcOrgUnitCode: a.submittedBy?.pvcOrgUnitCode || null,
      approvalUnitCode: a.approvalUnitCode,
      approvalUnitName: a.approvalUnit?.name || null,
      creditHours: a.creditHours,
      evidence: {
        hasEvidence: a.files.length > 0,
        files: a.files.map(f => ({ id: f.id, originalName: f.originalName }))
      },
      rejectionReason: a.rejectionReason
    }));

    const summary = {
      total: activities.length,
      pendingCount: activities.filter(a => a.status === 'pending' || a.status === 'pending_final').length,
      approvedCount: activities.filter(a => a.status === 'approved').length,
      rejectedCount: activities.filter(a => a.status === 'rejected').length,
      approvedCreditSum: activities.filter(a => a.status === 'approved').reduce((sum, a) => sum + a.creditHours, 0)
    };

    return NextResponse.json({ activities: mappedActivities, summary });
  } catch (error) {
    console.error("PVC Activities GET Error:", error);
    return NextResponse.json({ error: "Failed to fetch activities" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const formData = await req.formData();
    await ensurePvcOrgUnitsFromMainOrg();
    const academicYear = formData.get("academicYear") as string;
    const activityDefId = formData.get("activityDefId") as string;
    const activityName = formData.get("activityName") as string;
    const creditHours = parseFloat(formData.get("creditHours") as string || "0");
    const approvalUnitCode = formData.get("approvalUnitCode") as string;
    const description = formData.get("description") as string;
    const context = await getPvcUserContext(session.user);
    const boardCatalogView = isPvcBoardCatalogView({
      isAppAdmin: isAdmin(session.user),
      pvcRole: session.user.pvcRole,
      orgUnitLevel: context.orgUnitLevel,
    });
    const canSubmit = canSubmitPvcByLevel({
      isAppAdmin: isAdmin(session.user),
      appRole: session.user.role,
      boardCatalogView,
    });

    if (!canSubmit) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!academicYear || !activityDefId || !activityName || !approvalUnitCode) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }
    if (!Number.isFinite(creditHours) || creditHours < 0 || creditHours > 100) {
      return NextResponse.json({ error: "Invalid credit hours" }, { status: 400 });
    }
    // Validate against the DB-backed catalog. If the code is unknown or inactive, fall back to
    // accepting historical IDs already present in pvcActivity so old data keeps flowing.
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
    const approvalUnit = await prisma.pvcOrgUnit.findUnique({ where: { code: approvalUnitCode }, select: { code: true } });
    if (!approvalUnit) {
      return NextResponse.json({ error: "Invalid approval unit" }, { status: 400 });
    }

    // Collect uploaded files. The form posts them under name="files".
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

    const submittedSenderUnitCode = formData.get("senderUnitCode") as string;
    const senderUnitCode = (submittedSenderUnitCode && context.submitableOrgUnitCodes.includes(submittedSenderUnitCode))
      ? submittedSenderUnitCode
      : context.orgUnitId;

    const newActivity = await prisma.pvcActivity.create({
      data: {
        academicYear,
        activityDefId,
        activityName,
        creditHours,
        approvalUnitCode: approvalUnitCode || null,
        description,
        submittedById: session.user.id,
        senderUnitCode,
        status: "pending"
      }
    });

    // Persist evidence files. If any disk write or DB write fails, roll back the disk side
    // so we never leave orphan files; the activity row stays so the user can retry attaching.
    const persistedPaths: string[] = [];
    try {
      for (const f of incomingFiles) {
        const { storagePath } = await persistPvcFile(f);
        persistedPaths.push(storagePath);
        await prisma.pvcActivityFile.create({
          data: {
            activityId: newActivity.id,
            originalName: f.name,
            storagePath,
            mimeType: f.type || null,
            sizeBytes: BigInt(f.size),
          },
        });
      }
    } catch (uploadErr) {
      // Best-effort cleanup so the disk doesn't accumulate orphans on failure.
      for (const p of persistedPaths) {
        await deletePvcFile(p).catch(() => undefined);
      }
      console.error("PVC Activities POST upload error:", uploadErr);
      return NextResponse.json({ error: "Đã lưu hoạt động nhưng tải tệp đính kèm thất bại. Vui lòng đính kèm lại." }, { status: 500 });
    }

    // Notify approvers that a new activity is awaiting their decision.
    findPvcApproverIdsForActivity(newActivity.id)
      .then((approverIds) => {
        for (const userId of approverIds) {
          NotificationEngine.send({
            userId,
            title: "PVCĐ: hoạt động mới chờ duyệt",
            body: `Một hoạt động "${newActivity.activityName}" vừa được gửi và chờ bạn duyệt.`,
            type: "PVC_PENDING",
          }).catch((err) => console.error("PVC submit notification skipped:", err));
        }
      })
      .catch((err) => console.error("PVC approver lookup failed:", err));

    return NextResponse.json({ activity: newActivity }, { status: 201 });
  } catch (error) {
    console.error("PVC Activities POST Error:", error);
    return NextResponse.json({ error: "Failed to create activity" }, { status: 500 });
  }
}

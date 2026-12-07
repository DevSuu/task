import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { isPvcAdmin } from "@/lib/pvc/server";

/**
 * Default seed used when the catalog table is empty (e.g. fresh deploy). Once any row exists
 * in `PvcActivityDefinition`, this constant is no longer consulted — admins manage the catalog
 * exclusively through the database from then on.
 */
const SEED_DEFINITIONS = Array.from({ length: 21 }, (_, index) => {
  const number = String(index + 1).padStart(2, "0");
  return {
    code: `PVCD-${number}`,
    name: `PVCD activity ${number} - TODO: replace with official definition`,
    maxCredits: 0,
    sortOrder: index,
  };
});

async function ensureCatalogSeeded() {
  const count = await prisma.pvcActivityDefinition.count();
  if (count > 0) return;
  await prisma.pvcActivityDefinition.createMany({
    data: SEED_DEFINITIONS.map((def) => ({
      code: def.code,
      name: def.name,
      maxCredits: def.maxCredits,
      sortOrder: def.sortOrder,
    })),
    skipDuplicates: true,
  });
}

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await ensureCatalogSeeded();

  // Admin/board callers may request the full catalog (including inactive rows) for management UI.
  // Everyone else gets only active rows.
  const includeInactive =
    new URL(request.url).searchParams.get("includeInactive") === "true" && isPvcAdmin(session.user);

  const rows = await prisma.pvcActivityDefinition.findMany({
    where: includeInactive ? {} : { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    select: {
      code: true,
      name: true,
      maxCredits: true,
      sortOrder: true,
      isActive: true,
      requiredSpecialty: true,
      approvalFlow: true,
      defaultApprovalUnitCode: true,
    },
  });

  if (includeInactive) {
    // Admin shape: full row data for management UI.
    return NextResponse.json({
      definitions: rows.map((r) => ({
        code: r.code,
        name: r.name,
        maxCredits: r.maxCredits,
        sortOrder: r.sortOrder,
        isActive: r.isActive,
        requiredSpecialty: r.requiredSpecialty,
        approvalFlow: r.approvalFlow,
        defaultApprovalUnitCode: r.defaultApprovalUnitCode,
      })),
    });
  }

  // Default shape: id + name + creditHours so the existing dashboard form needs no change.
  return NextResponse.json({
    definitions: rows.map((r) => ({
      id: r.code,
      name: r.name,
      creditHours: r.maxCredits,
      requiredSpecialty: r.requiredSpecialty,
      approvalFlow: r.approvalFlow,
      defaultApprovalUnitCode: r.defaultApprovalUnitCode,
    })),
  });
}
/** Validate the body of POST/PATCH against simple shape rules. Returns null when OK or the
 *  problem string. Keeps the handlers below short and uniform. */
function validateDefinitionInput(body: unknown, requireCode: boolean): { code?: string; name?: string; maxCredits?: number; sortOrder?: number; isActive?: boolean; requiredSpecialty?: string; approvalFlow?: string; defaultApprovalUnitCode?: string | null } | string {
  if (!body || typeof body !== "object") return "Invalid body";
  const b = body as Record<string, unknown>;
  const out: { code?: string; name?: string; maxCredits?: number; sortOrder?: number; isActive?: boolean; requiredSpecialty?: string; approvalFlow?: string; defaultApprovalUnitCode?: string | null } = {};

  if (requireCode || b.code !== undefined) {
    if (typeof b.code !== "string" || !b.code.trim()) return "Code is required";
    const trimmed = b.code.trim();
    if (trimmed.length > 50) return "Code is too long";
    out.code = trimmed;
  }
  if (b.name !== undefined) {
    if (typeof b.name !== "string" || !b.name.trim()) return "Name is required";
    if (b.name.length > 200) return "Name is too long";
    out.name = b.name.trim();
  }
  if (b.maxCredits !== undefined) {
    const v = Number(b.maxCredits);
    if (!Number.isFinite(v) || v < 0 || v > 1000) return "Invalid maxCredits";
    out.maxCredits = v;
  }
  if (b.sortOrder !== undefined) {
    const v = Number(b.sortOrder);
    if (!Number.isFinite(v) || !Number.isInteger(v)) return "Invalid sortOrder";
    out.sortOrder = v;
  }
  if (b.isActive !== undefined) {
    out.isActive = Boolean(b.isActive);
  }
  if (b.requiredSpecialty !== undefined) {
    if (typeof b.requiredSpecialty !== "string") return "Invalid requiredSpecialty";
    out.requiredSpecialty = b.requiredSpecialty;
  }
  if (b.approvalFlow !== undefined) {
    if (typeof b.approvalFlow !== "string") return "Invalid approvalFlow";
    out.approvalFlow = b.approvalFlow;
  }
  if (b.defaultApprovalUnitCode !== undefined) {
    if (b.defaultApprovalUnitCode === null || b.defaultApprovalUnitCode === "") {
      out.defaultApprovalUnitCode = null;
    } else if (typeof b.defaultApprovalUnitCode !== "string") {
      return "Invalid defaultApprovalUnitCode";
    } else {
      out.defaultApprovalUnitCode = b.defaultApprovalUnitCode;
    }
  }
  return out;
}

/** Create a new catalog entry. Admin/PVC-board only. */
export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isPvcAdmin(session.user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await request.json().catch(() => null);
  const parsed = validateDefinitionInput(body, true);
  if (typeof parsed === "string") return NextResponse.json({ error: parsed }, { status: 400 });
  if (!parsed.code || !parsed.name) return NextResponse.json({ error: "Code and name are required" }, { status: 400 });

  try {
    const created = await prisma.pvcActivityDefinition.create({
      data: {
        code: parsed.code,
        name: parsed.name,
        maxCredits: parsed.maxCredits ?? 0,
        sortOrder: parsed.sortOrder ?? 0,
        isActive: parsed.isActive ?? true,
        requiredSpecialty: parsed.requiredSpecialty ?? "GENERAL",
        approvalFlow: parsed.approvalFlow ?? "DIRECT",
        defaultApprovalUnitCode: parsed.defaultApprovalUnitCode ?? null,
      },
    });
    return NextResponse.json({ success: true, definition: created }, { status: 201 });
  } catch (e: any) {
    if (e?.code === "P2002") {
      return NextResponse.json({ error: "Definition with this code already exists" }, { status: 409 });
    }
    console.error("PVC catalog POST error:", e);
    return NextResponse.json({ error: "Failed to create definition" }, { status: 500 });
  }
}

/** Update an existing catalog entry by `code` (in body). Admin/PVC-board only. */
export async function PATCH(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isPvcAdmin(session.user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await request.json().catch(() => null);
  const parsed = validateDefinitionInput(body, true);
  if (typeof parsed === "string") return NextResponse.json({ error: parsed }, { status: 400 });
  if (!parsed.code) return NextResponse.json({ error: "Code is required" }, { status: 400 });

  const data: Record<string, unknown> = {};
  if (parsed.name !== undefined) data.name = parsed.name;
  if (parsed.maxCredits !== undefined) data.maxCredits = parsed.maxCredits;
  if (parsed.sortOrder !== undefined) data.sortOrder = parsed.sortOrder;
  if (parsed.isActive !== undefined) data.isActive = parsed.isActive;
  if (parsed.requiredSpecialty !== undefined) data.requiredSpecialty = parsed.requiredSpecialty;
  if (parsed.approvalFlow !== undefined) data.approvalFlow = parsed.approvalFlow;
  if (parsed.defaultApprovalUnitCode !== undefined) data.defaultApprovalUnitCode = parsed.defaultApprovalUnitCode;
  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  try {
    const updated = await prisma.pvcActivityDefinition.update({
      where: { code: parsed.code },
      data,
    });
    return NextResponse.json({ success: true, definition: updated });
  } catch (e: any) {
    if (e?.code === "P2025") return NextResponse.json({ error: "Not found" }, { status: 404 });
    console.error("PVC catalog PATCH error:", e);
    return NextResponse.json({ error: "Failed to update definition" }, { status: 500 });
  }
}

/**
 * "Delete" an entry. Soft-delete by default (isActive=false) so historical activities that
 * reference the code keep rendering. Hard delete only when no rows reference it AND the
 * caller passes `?hard=true`.
 */
export async function DELETE(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isPvcAdmin(session.user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const hard = url.searchParams.get("hard") === "true";
  if (!code) return NextResponse.json({ error: "Code is required" }, { status: 400 });

  if (hard) {
    const inUse = await prisma.pvcActivity.count({ where: { activityDefId: code } });
    if (inUse > 0) {
      return NextResponse.json(
        { error: `Cannot hard-delete: ${inUse} activity rows still reference this code.` },
        { status: 409 }
      );
    }
    try {
      await prisma.pvcActivityDefinition.delete({ where: { code } });
      return NextResponse.json({ success: true, mode: "hard" });
    } catch (e: any) {
      if (e?.code === "P2025") return NextResponse.json({ error: "Not found" }, { status: 404 });
      console.error("PVC catalog DELETE hard error:", e);
      return NextResponse.json({ error: "Failed to delete" }, { status: 500 });
    }
  }

  try {
    await prisma.pvcActivityDefinition.update({
      where: { code },
      data: { isActive: false },
    });
    return NextResponse.json({ success: true, mode: "soft" });
  } catch (e: any) {
    if (e?.code === "P2025") return NextResponse.json({ error: "Not found" }, { status: 404 });
    console.error("PVC catalog DELETE soft error:", e);
    return NextResponse.json({ error: "Failed to delete" }, { status: 500 });
  }
}
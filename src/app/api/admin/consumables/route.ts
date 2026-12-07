import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { AuthError, requireRole } from "@/lib/auth/session";
import { internalError, publicError } from "@/lib/api/response";
import { dbQuery, isPostgresConfigured } from "@/lib/db/postgres";
import { verifyCsrf } from "@/lib/security/csrf";
import { rateLimit } from "@/lib/security/rate-limit";
import { readAppData, writeAppData } from "@/lib/store";

const createSchema = z.object({
  name: z.string().trim().min(2).max(150),
  machineId: z.string().optional().nullable(),
  stockLevel: z.coerce.number().min(0),
  lowStockThreshold: z.coerce.number().min(0),
  requiredPerHour: z.coerce.number().min(0).default(0),
});

const updateSchema = z.object({
  id: z.string().min(1),
  stockLevel: z.coerce.number().min(0),
  lowStockThreshold: z.coerce.number().min(0).optional(),
});

const deleteSchema = z.object({
  id: z.string().min(1),
});

export async function POST(request: Request) {
  const csrf = verifyCsrf(request);
  if (csrf) return csrf;
  const limited = rateLimit(request, "admin-consumables-create", 25);
  if (limited) return limited;

  try {
    const actor = await requireRole(request, ["admin", "lead_technician", "supporting_staff"]);
    const payload = createSchema.parse(await request.json());
    const data = await readAppData();
    const machineId = payload.machineId && data.machines.some((m) => m.id === payload.machineId)
      ? payload.machineId
      : null;
    const id = randomUUID();

    if (isPostgresConfigured()) {
      await dbQuery(
        `insert into consumables (id, machine_id, name, stock_level, low_stock_threshold, required_per_hour, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, now(), now())`,
        [id, machineId, payload.name, payload.stockLevel, payload.lowStockThreshold, payload.requiredPerHour]
      );
      await writeAuditLog({
        actor,
        action: "consumable.create",
        targetType: "consumable",
        targetId: id,
        after: { ...payload, machineId },
      });
      return NextResponse.json({
        consumable: {
          id,
          machineId: machineId ?? undefined,
          name: payload.name,
          unit: "pcs",
          stockLevel: payload.stockLevel,
          lowStockThreshold: payload.lowStockThreshold,
          requiredPerHour: payload.requiredPerHour,
        },
      }, { status: 201 });
    }

    const created = {
      id,
      machineId: machineId ?? undefined,
      name: payload.name,
      unit: "pcs",
      stockLevel: payload.stockLevel,
      lowStockThreshold: payload.lowStockThreshold,
      requiredPerHour: payload.requiredPerHour,
    };
    await writeAppData({ ...data, consumables: [...data.consumables, created] });
    return NextResponse.json({ consumable: created }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return publicError(error.message, error.status);
    }
    console.error(error);
    return internalError();
  }
}

export async function PATCH(request: Request) {
  const csrf = verifyCsrf(request);
  if (csrf) return csrf;
  const limited = rateLimit(request, "admin-consumables-update", 40);
  if (limited) return limited;

  try {
    const actor = await requireRole(request, ["admin", "lead_technician", "supporting_staff"]);
    const payload = updateSchema.parse(await request.json());

    if (isPostgresConfigured()) {
      if (payload.lowStockThreshold !== undefined) {
        await dbQuery(
          "update consumables set stock_level = $2, low_stock_threshold = $3, updated_at = now() where id = $1",
          [payload.id, payload.stockLevel, payload.lowStockThreshold]
        );
      } else {
        await dbQuery(
          "update consumables set stock_level = $2, updated_at = now() where id = $1",
          [payload.id, payload.stockLevel]
        );
      }
      await writeAuditLog({
        actor,
        action: "consumable.update",
        targetType: "consumable",
        targetId: payload.id,
        after: payload,
      });
      return NextResponse.json({ ok: true });
    }

    const data = await readAppData();
    await writeAppData({
      ...data,
      consumables: data.consumables.map((c) =>
        c.id === payload.id
          ? {
              ...c,
              stockLevel: payload.stockLevel,
              lowStockThreshold: payload.lowStockThreshold ?? c.lowStockThreshold,
            }
          : c
      ),
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return publicError(error.message, error.status);
    }
    console.error(error);
    return internalError();
  }
}

export async function DELETE(request: Request) {
  const csrf = verifyCsrf(request);
  if (csrf) return csrf;
  const limited = rateLimit(request, "admin-consumables-delete", 20);
  if (limited) return limited;

  try {
    const actor = await requireRole(request, ["admin", "lead_technician", "supporting_staff"]);
    const payload = deleteSchema.parse(await request.json());

    if (isPostgresConfigured()) {
      await dbQuery("delete from consumables where id = $1", [payload.id]);
      await writeAuditLog({
        actor,
        action: "consumable.delete",
        targetType: "consumable",
        targetId: payload.id,
      });
      return NextResponse.json({ ok: true });
    }

    const data = await readAppData();
    await writeAppData({
      ...data,
      consumables: data.consumables.filter((c) => c.id !== payload.id),
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return publicError(error.message, error.status);
    }
    console.error(error);
    return internalError();
  }
}

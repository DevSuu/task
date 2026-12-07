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

const createTrainingSchema = z.object({
  userId: z.string().min(1),
  machineId: z.string().optional().nullable(),
  machineType: z.string().optional().nullable(),
  expiresAt: z.string().optional().nullable(),
});

const deleteTrainingSchema = z.object({
  id: z.string().min(1),
});

export async function POST(request: Request) {
  const csrf = verifyCsrf(request);
  if (csrf) return csrf;
  const limited = rateLimit(request, "admin-training-create", 30);
  if (limited) return limited;

  try {
    const actor = await requireRole(request, ["admin", "lead_technician", "safety_officer"]);
    const payload = createTrainingSchema.parse(await request.json());
    const data = await readAppData();

    if (!data.profiles.some((p) => p.id === payload.userId)) {
      return publicError("Không tìm thấy người dùng.", 404);
    }

    const machineId = payload.machineId && data.machines.some((m) => m.id === payload.machineId)
      ? payload.machineId
      : null;
    const machineType = payload.machineType?.trim() || null;

    if (!machineId && !machineType) {
      return publicError("Vui lòng chọn thiết bị hoặc phân loại máy.", 400);
    }

    const expiresAtIso = payload.expiresAt ? new Date(payload.expiresAt).toISOString() : null;
    const completedAtIso = new Date().toISOString();
    const id = randomUUID();

    if (isPostgresConfigured()) {
      await dbQuery(
        `insert into training_records (id, user_id, machine_id, machine_type, completed_at, expires_at)
         values ($1, $2, $3, $4, now(), $5)`,
        [id, payload.userId, machineId, machineType, expiresAtIso]
      );
      await writeAuditLog({
        actor,
        action: "training.grant",
        targetType: "training_record",
        targetId: id,
        after: { userId: payload.userId, machineId, machineType, expiresAt: expiresAtIso },
      });
      return NextResponse.json(
        {
          record: {
            id,
            userId: payload.userId,
            machineId: machineId ?? undefined,
            machineType: machineType ?? undefined,
            completedAt: completedAtIso,
            expiresAt: expiresAtIso ?? undefined,
          },
        },
        { status: 201 }
      );
    }

    const record = {
      id,
      userId: payload.userId,
      machineId: machineId ?? undefined,
      machineType: machineType ?? undefined,
      completedAt: completedAtIso,
      expiresAt: expiresAtIso ?? undefined,
    };
    await writeAppData({ ...data, trainingRecords: [record, ...data.trainingRecords] });
    return NextResponse.json({ record }, { status: 201 });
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
  const limited = rateLimit(request, "admin-training-delete", 25);
  if (limited) return limited;

  try {
    const actor = await requireRole(request, ["admin", "lead_technician", "safety_officer"]);
    const payload = deleteTrainingSchema.parse(await request.json());

    if (isPostgresConfigured()) {
      await dbQuery("delete from training_records where id = $1", [payload.id]);
      await writeAuditLog({
        actor,
        action: "training.revoke",
        targetType: "training_record",
        targetId: payload.id,
      });
      return NextResponse.json({ ok: true });
    }

    const data = await readAppData();
    await writeAppData({
      ...data,
      trainingRecords: data.trainingRecords.filter((r) => r.id !== payload.id),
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

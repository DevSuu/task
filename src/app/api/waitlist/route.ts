import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { AuthError, requireCurrentUser } from "@/lib/auth/session";
import { internalError, publicError } from "@/lib/api/response";
import { dbQuery, isPostgresConfigured } from "@/lib/db/postgres";
import { getDashboardData } from "@/lib/repository";
import { verifyCsrf } from "@/lib/security/csrf";
import { rateLimit } from "@/lib/security/rate-limit";
import { readAppData, writeAppData } from "@/lib/store";

const schema = z.object({
  machineId: z.string().min(1),
  desiredStartsAt: z.string().min(1),
  desiredEndsAt: z.string().min(1),
});

export async function POST(request: Request) {
  const csrf = verifyCsrf(request);
  if (csrf) return csrf;

  const limited = rateLimit(request, "waitlist-join", 30);
  if (limited) return limited;

  try {
    const actor = await requireCurrentUser(request);
    const contentType = request.headers.get("content-type") || "";
    let rawPayload: Record<string, unknown> = {};
    if (contentType.includes("application/json")) {
      rawPayload = await request.json().catch(() => ({}));
    } else {
      const form = await request.formData().catch(() => null);
      if (form) rawPayload = Object.fromEntries(form);
    }
    const payload = schema.parse(rawPayload);
    const data = await getDashboardData();

    if (!data.machines.some((machine) => machine.id === payload.machineId)) {
      return publicError("Machine not found", 404);
    }

    const desiredStartsAt = toIsoDate(payload.desiredStartsAt);
    const desiredEndsAt = toIsoDate(payload.desiredEndsAt);

    if (!desiredStartsAt || !desiredEndsAt) {
      return publicError("Waitlist start and end must be valid dates.", 400);
    }

    if (new Date(desiredStartsAt).getTime() >= new Date(desiredEndsAt).getTime()) {
      return publicError("Waitlist end time must be after start time.", 400);
    }

    if (new Date(desiredStartsAt).getTime() < Date.now() - 5 * 60 * 1000) {
      return publicError("Waitlist start time cannot be in the past.", 400);
    }

    if (isPostgresConfigured()) {
      const waitlistId = randomUUID();
      const created = await dbQuery<{ id: string }>(
        `insert into waitlist_entries (id, machine_id, user_id, desired_starts_at, desired_ends_at, status, created_at)
        values ($1, $2, $3, $4, $5, 'waiting', now())
        returning id::text`,
        [waitlistId, payload.machineId, actor.id, desiredStartsAt, desiredEndsAt],
      );
      await writeAuditLog({
        actor,
        action: "waitlist.join",
        targetType: "waitlist_entry",
        targetId: created.rows[0].id,
        after: { machineId: payload.machineId, desiredStartsAt, desiredEndsAt },
      });

      return NextResponse.json({
        id: created.rows[0].id,
        userId: actor.id,
        machineId: payload.machineId,
        desiredStartsAt,
        desiredEndsAt,
        status: "waiting",
      });
    }

    const localData = await readAppData();
    const id = randomUUID();
    await writeAppData({
      ...localData,
      waitlist: [
        ...localData.waitlist,
        {
          id,
          userId: actor.id,
          machineId: payload.machineId,
          desiredStartsAt,
          desiredEndsAt,
        },
      ],
    });

    return NextResponse.json({
      id,
      userId: actor.id,
      machineId: payload.machineId,
      desiredStartsAt,
      desiredEndsAt,
      status: "waiting",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return publicError(error.message, error.status);
    }
    console.error(error);
    return internalError();
  }
}

function toIsoDate(value: string) {
  if (!value) return null;
  const hasTimezone = value.includes("Z") || /[-+]\d{2}:?\d{2}$/.test(value);
  const dateStr = hasTimezone ? value : `${value}+07:00`;
  const date = new Date(dateStr);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

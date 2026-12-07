import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { AuthError, requireRole } from "@/lib/auth/session";
import { internalError, publicError } from "@/lib/api/response";
import { dbQuery, dbTransaction, isPostgresConfigured } from "@/lib/db/postgres";
import { verifyCsrf } from "@/lib/security/csrf";
import { rateLimit } from "@/lib/security/rate-limit";
import { readAppData, writeAppData } from "@/lib/store";

const maintenanceSchema = z.object({
  machineId: z.string().min(1),
  action: z.enum(["complete_reset", "flag_maintenance"]),
  description: z.string().max(500).optional().default(""),
});

export async function POST(request: Request) {
  const csrf = verifyCsrf(request);
  if (csrf) return csrf;
  const limited = rateLimit(request, "admin-maintenance", 25);
  if (limited) return limited;

  try {
    const actor = await requireRole(request, ["admin", "lead_technician", "supporting_staff"]);
    const payload = maintenanceSchema.parse(await request.json());
    const data = await readAppData();
    const machine = data.machines.find((m) => m.id === payload.machineId);

    if (!machine) {
      return publicError("Không tìm thấy thiết bị.", 404);
    }

    const desc =
      payload.description.trim() ||
      (payload.action === "complete_reset"
        ? `Hoàn tất bảo trì định kỳ và đặt lại bộ đếm giờ chạy (trước bảo trì: ${Number(machine.runtimeHours).toFixed(1)}h).`
        : "Chuyển thiết bị sang trạng thái chờ bảo trì kỹ thuật.");

    if (isPostgresConfigured()) {
      await dbTransaction(async (query) => {
        if (payload.action === "complete_reset") {
          await query(
            "update machines set runtime_hours = 0, status = 'available', updated_at = now() where id = $1",
            [machine.id]
          );
          await query(
            "insert into maintenance_events (id, machine_id, description, scheduled_at, completed_at, created_at) values ($1, $2, $3, now(), now(), now())",
            [randomUUID(), machine.id, desc]
          );
        } else {
          await query(
            "update machines set status = 'maintenance_pending', updated_at = now() where id = $1",
            [machine.id]
          );
          await query(
            "insert into maintenance_events (id, machine_id, description, scheduled_at, created_at) values ($1, $2, $3, now(), now())",
            [randomUUID(), machine.id, desc]
          );
        }
      });

      await writeAuditLog({
        actor,
        action: `machine.maintenance.${payload.action}`,
        targetType: "machine",
        targetId: machine.id,
        before: { status: machine.status, runtimeHours: machine.runtimeHours },
        after: {
          status: payload.action === "complete_reset" ? "available" : "maintenance_pending",
          runtimeHours: payload.action === "complete_reset" ? 0 : machine.runtimeHours,
          description: desc,
        },
      });

      return NextResponse.json({
        ok: true,
        machineId: machine.id,
        status: payload.action === "complete_reset" ? "available" : "maintenance_pending",
        runtimeHours: payload.action === "complete_reset" ? 0 : machine.runtimeHours,
      });
    }

    await writeAppData({
      ...data,
      machines: data.machines.map((m) =>
        m.id === machine.id
          ? {
              ...m,
              status: payload.action === "complete_reset" ? "available" : "maintenance_pending",
              runtimeHours: payload.action === "complete_reset" ? 0 : m.runtimeHours,
            }
          : m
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

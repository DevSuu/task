import { NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/audit";
import { requireRole, AuthError } from "@/lib/auth/session";
import { dbQuery, isPostgresConfigured } from "@/lib/db/postgres";
import { internalError, publicError } from "@/lib/api/response";
import { machineAdminSchema, machineFromInput } from "@/lib/machine-admin";
import { getDashboardData } from "@/lib/repository";
import { verifyCsrf } from "@/lib/security/csrf";
import { rateLimit } from "@/lib/security/rate-limit";
import { readAppData, writeAppData } from "@/lib/store";

export async function POST(request: Request) {
  const csrf = verifyCsrf(request);
  if (csrf) return csrf;
  const limited = rateLimit(request, "admin-machines", 20);
  if (limited) return limited;

  try {
    const actor = await requireRole(request, ["admin", "lead_technician"]);
    const payload = machineAdminSchema.parse(await request.json());
    const localData = await readAppData();
    const machine = machineFromInput(payload, localData);

    if (isPostgresConfigured()) {
      const result = await dbQuery<{ id: string }>(
        `insert into machines (
          id, qr_token, name, slug, type, status, location, specifications, supported_experiments,
          safety_protocols, quick_start_url, buffer_minutes, runtime_hours,
          maintenance_threshold_hours, owner_level3_unit_id, lead_technician_id, safety_officer_id,
          updated_at
        ) values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12, $13, $14, $15, $16, $17, now())
        returning id::text`,
        [
          machine.id,
          machine.qrToken,
          machine.name,
          machine.slug,
          machine.type,
          machine.status,
          machine.location,
          JSON.stringify(machine.specifications),
          machine.supportedExperiments,
          machine.safetyProtocols,
          machine.quickStartUrl ?? null,
          machine.bufferMinutes,
          machine.runtimeHours,
          machine.maintenanceThresholdHours,
          machine.ownerLevel3UnitId,
          machine.leadTechnicianId,
          machine.safetyOfficerId,
        ],
      );
      const created = { ...machine, id: result.rows[0].id };
      await writeAuditLog({ actor, action: "machine.create", targetType: "machine", targetId: created.id, after: created });

      return NextResponse.json({ machine: created }, { status: 201 });
    }

    await writeAppData({ ...localData, machines: [...localData.machines, machine] });
    const refreshed = await getDashboardData();

    return NextResponse.json({ machine, machines: refreshed.machines }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return publicError(error.message, error.status);
    }
    console.error(error);
    return internalError();
  }
}

import { NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/audit";
import { AuthError, requireRole } from "@/lib/auth/session";
import { internalError, publicError } from "@/lib/api/response";
import { dbQuery, isPostgresConfigured } from "@/lib/db/postgres";
import { machineAdminSchema, machineFromInput } from "@/lib/machine-admin";
import { verifyCsrf } from "@/lib/security/csrf";
import { rateLimit } from "@/lib/security/rate-limit";
import { readAppData, writeAppData } from "@/lib/store";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = verifyCsrf(request);
  if (csrf) return csrf;
  const limited = rateLimit(request, "admin-machine-update", 30);
  if (limited) return limited;

  try {
    const actor = await requireRole(request, ["admin", "lead_technician"]);
    const { id } = await params;
    const payload = machineAdminSchema.parse(await request.json());
    const localData = await readAppData();
    const existing = localData.machines.find((machine) => machine.id === id);

    if (!existing) {
      return publicError("Machine not found.", 404);
    }

    const machine = machineFromInput(payload, localData, existing);

    if (isPostgresConfigured()) {
      await dbQuery(
        `update machines set
          name = $2, slug = $3, type = $4, status = $5, location = $6, specifications = $7::jsonb,
          supported_experiments = $8, safety_protocols = $9, quick_start_url = $10,
          buffer_minutes = $11, runtime_hours = $12, maintenance_threshold_hours = $13,
          owner_level3_unit_id = $14, lead_technician_id = $15, safety_officer_id = $16,
          updated_at = now()
        where id = $1`,
        [
          id,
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
      await writeAuditLog({ actor, action: "machine.update", targetType: "machine", targetId: id, before: existing, after: machine });
      return NextResponse.json({ machine });
    }

    await writeAppData({
      ...localData,
      machines: localData.machines.map((candidate) => (candidate.id === id ? machine : candidate)),
    });

    return NextResponse.json({ machine });
  } catch (error) {
    if (error instanceof AuthError) {
      return publicError(error.message, error.status);
    }
    console.error(error);
    return internalError();
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = verifyCsrf(_request);
  if (csrf) return csrf;
  const limited = rateLimit(_request, "admin-machine-delete", 10);
  if (limited) return limited;

  try {
    const actor = await requireRole(_request, ["admin", "lead_technician"]);
    const { id } = await params;
    const localData = await readAppData();
    const existing = localData.machines.find((machine) => machine.id === id);

    if (!existing) {
      return publicError("Machine not found.", 404);
    }

    const hasBookings = localData.bookings.some((booking) => booking.machineId === id && booking.status !== "canceled");

    if (hasBookings) {
      return publicError("This machine has active or scheduled bookings. Mark it offline instead, or cancel bookings first.", 409);
    }

    if (isPostgresConfigured()) {
      await dbQuery("delete from machines where id = $1", [id]);
      await writeAuditLog({ actor, action: "machine.delete", targetType: "machine", targetId: id, before: existing });
      return NextResponse.json({ ok: true });
    }

    await writeAppData({
      ...localData,
      machines: localData.machines.filter((machine) => machine.id !== id),
      documents: localData.documents.filter((document) => document.machineId !== id),
      notes: localData.notes.filter((note) => note.machineId !== id),
      consumables: localData.consumables.filter((consumable) => consumable.machineId !== id),
      waitlist: localData.waitlist.filter((entry) => entry.machineId !== id),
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

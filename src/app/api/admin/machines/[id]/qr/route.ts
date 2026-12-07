import { NextResponse } from "next/server";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { AuthError, requireRole } from "@/lib/auth/session";
import { internalError, publicError } from "@/lib/api/response";
import { dbQuery, isPostgresConfigured } from "@/lib/db/postgres";
import { verifyCsrf } from "@/lib/security/csrf";
import { rateLimit } from "@/lib/security/rate-limit";
import { readAppData, writeAppData } from "@/lib/store";

const qrActionSchema = z.object({
  action: z.enum(["regenerate", "retire", "restore"]),
  redirectMachineId: z.string().optional(),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = verifyCsrf(request);
  if (csrf) return csrf;
  const limited = rateLimit(request, "admin-machine-qr", 10);
  if (limited) return limited;

  try {
    const actor = await requireRole(request, ["admin", "lead_technician"]);
    const { id } = await params;
    const payload = qrActionSchema.parse(await request.json());
    const localData = await readAppData();
    const machine = localData.machines.find((candidate) => candidate.id === id);

    if (!machine) {
      return publicError("Machine not found.", 404);
    }

    if (payload.redirectMachineId && payload.redirectMachineId === id) {
      return publicError("A retired QR cannot redirect to the same machine.", 400);
    }

    const updatedMachine =
      payload.action === "regenerate"
        ? { ...machine, qrToken: crypto.randomUUID(), qrRetiredAt: undefined, qrRedirectMachineId: undefined }
        : payload.action === "retire"
          ? { ...machine, qrRetiredAt: new Date().toISOString(), qrRedirectMachineId: payload.redirectMachineId || undefined }
          : { ...machine, qrRetiredAt: undefined, qrRedirectMachineId: undefined };

    if (isPostgresConfigured()) {
      await dbQuery(
        "update machines set qr_token = $2, qr_retired_at = $3, qr_redirect_machine_id = $4, updated_at = now() where id = $1",
        [id, updatedMachine.qrToken, updatedMachine.qrRetiredAt ?? null, updatedMachine.qrRedirectMachineId ?? null],
      );
      await writeAuditLog({ actor, action: `machine.qr.${payload.action}`, targetType: "machine", targetId: id, before: machine, after: updatedMachine });
      return NextResponse.json({ machine: updatedMachine });
    }

    await writeAppData({
      ...localData,
      machines: localData.machines.map((candidate) => (candidate.id === id ? updatedMachine : candidate)),
    });

    return NextResponse.json({ machine: updatedMachine });
  } catch (error) {
    if (error instanceof AuthError) {
      return publicError(error.message, error.status);
    }
    console.error(error);
    return internalError();
  }
}

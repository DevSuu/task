import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { AuthError, requireRole } from "@/lib/auth/session";
import { internalError, publicError } from "@/lib/api/response";
import { parseCsv } from "@/lib/csv";
import { dbQuery, isPostgresConfigured } from "@/lib/db/postgres";
import { machineFromInput, machineInputFromCsvRow } from "@/lib/machine-admin";
import { verifyCsrf } from "@/lib/security/csrf";
import { rateLimit } from "@/lib/security/rate-limit";
import { readAppData, writeAppData } from "@/lib/store";

export async function POST(request: Request) {
  const csrf = verifyCsrf(request);
  if (csrf) return csrf;
  const limited = rateLimit(request, "admin-machine-bulk", 5, 60_000);
  if (limited) return limited;

  try {
    const actor = await requireRole(request, ["admin", "lead_technician"]);
    const body = await request.json();
    const csv = String(body.csv ?? "");
    const rows = parseCsv(csv);

    if (csv.length > 500_000) {
      return publicError("CSV import is too large.", 413);
    }

    if (rows.length === 0) {
      return publicError("No machine rows found. Keep the header row and add at least one machine.", 400);
    }

    if (rows.length > 500) {
      return publicError("Import is limited to 500 machines per batch.", 413);
    }

    const localData = await readAppData();
    const errors: Array<{ row: number; message: string }> = [];
    const machines: any[] = [];
    let workingData = localData;

    for (const [index, row] of rows.entries()) {
      try {
        const input = machineInputFromCsvRow(row, workingData);
        const machine = machineFromInput(input, workingData);
        machines.push(machine);
        workingData = { ...workingData, machines: [...workingData.machines, machine] };
      } catch (error) {
        errors.push({ row: index + 2, message: formatImportError(error) });
      }
    }

    if (errors.length > 0) {
      return NextResponse.json({ error: "Some rows need correction.", errors }, { status: 400 });
    }

    if (isPostgresConfigured()) {
      const created: any[] = [];
      for (const machine of machines) {
        const result = await dbQuery<{ id: string; slug: string }>(
          `insert into machines (
            id, qr_token, name, slug, type, status, location, specifications, supported_experiments,
            safety_protocols, quick_start_url, buffer_minutes, runtime_hours,
            maintenance_threshold_hours, owner_level3_unit_id, lead_technician_id, safety_officer_id,
            updated_at
          ) values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12, $13, $14, $15, $16, $17, now())
          returning id::text, slug`,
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
        created.push(result.rows[0]);
      }
      await writeAuditLog({ actor, action: "machine.bulk_import", targetType: "machine", after: { imported: created.length } });
      return NextResponse.json({ imported: created.length, machines: created });
    }

    await writeAppData(workingData);

    return NextResponse.json({ imported: machines.length, machines });
  } catch (error) {
    if (error instanceof AuthError) {
      return publicError(error.message, error.status);
    }
    console.error(error);
    return internalError();
  }
}

function formatImportError(error: unknown) {
  if (error instanceof ZodError) {
    return error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Invalid row.";
}

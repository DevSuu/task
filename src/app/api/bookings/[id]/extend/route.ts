import { NextResponse } from "next/server";
import { z } from "zod";
import { canActForUser } from "@/lib/access";
import { writeAuditLog } from "@/lib/audit";
import { AuthError, requireCurrentUser } from "@/lib/auth/session";
import { getPublicBaseUrl, internalError, publicError } from "@/lib/api/response";
import { dbQuery, dbTransaction, isPostgresConfigured, toSqlTimestamp } from "@/lib/db/postgres";
import { getBookingDetail } from "@/lib/repository";
import { nearestAlternativeMachines, proposeExtension, generatePostBookingBuffer } from "@/lib/scheduling";
import { verifyCsrf } from "@/lib/security/csrf";
import { rateLimit } from "@/lib/security/rate-limit";
import { readAppData, writeAppData } from "@/lib/store";

const schema = z.object({ minutes: z.coerce.number().int().positive().max(240).default(30) });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = verifyCsrf(request);
  if (csrf) return csrf;

  const limited = rateLimit(request, "booking-extend", 30);
  if (limited) return limited;

  try {
    const actor = await requireCurrentUser(request);
    const { id } = await params;
    const contentType = request.headers.get("content-type") || "";
    let rawPayload: Record<string, unknown> = {};
    if (contentType.includes("application/json")) {
      rawPayload = await request.json().catch(() => ({}));
    } else if (contentType.includes("multipart/form-data") || contentType.includes("application/x-www-form-urlencoded")) {
      const form = await request.formData().catch(() => null);
      if (form) rawPayload = Object.fromEntries(form);
    }
    const payload = schema.parse(rawPayload);
    const detail = await getBookingDetail(id);

    if (!detail || !detail.machine) {
      return publicError("Booking not found", 404);
    }

    const machine = detail.machine;

    if (!canActForUser(actor, detail.booking.userId, detail.profiles)) {
      return publicError("Only the booking owner or staff can extend this session.", 403);
    }

    if (detail.booking.status !== "scheduled" && detail.booking.status !== "active") {
      return publicError("Only active or scheduled bookings can be extended.", 409);
    }

    const extension = proposeExtension(detail.booking, detail.machine, payload.minutes, detail.bookings, detail.buffers);
    const alternatives = extension.canExtend
      ? []
      : nearestAlternativeMachines(
          { startsAt: detail.booking.endsAt, endsAt: extension.proposedEndsAt },
          detail.machine,
          detail.machines,
          detail.bookings,
          detail.buffers,
        );

    if (extension.canExtend) {
      if (isPostgresConfigured()) {
        try {
          await dbTransaction(async (query) => {
            await query("select pg_advisory_xact_lock(hashtext($1))", [machine.id]);
            const live = await query<{
              id: string;
              machine_id: string;
              user_id: string;
              starts_at: Date;
              ends_at: Date;
              status: string;
            }>(
              `select id::text, machine_id::text, user_id::text, starts_at, ends_at, status
              from bookings
              where machine_id = $1 and status in ('scheduled', 'active') and id != $2`,
              [machine.id, id]
            );
            const liveBookings = live.rows.map((row) => ({
              id: row.id,
              machineId: row.machine_id,
              userId: row.user_id,
              startsAt: row.starts_at.toISOString(),
              endsAt: row.ends_at.toISOString(),
              status: row.status as any,
              experimentNotes: "",
            }));
            const liveBuffers = liveBookings.map((booking) => generatePostBookingBuffer(booking, machine));
            
            const checkProps = proposeExtension(detail.booking, machine, payload.minutes, liveBookings, liveBuffers);
            if (!checkProps.canExtend) {
              throw new Error("Gia hạn xung đột với lịch đặt khác đang diễn ra hoặc khoảng đệm.");
            }
            
            await query(
              "update bookings set ends_at = $1, updated_at = now() where id = $2",
              [toSqlTimestamp(extension.proposedEndsAt), id],
            );
          });
        } catch (txError: any) {
          return publicError(txError.message || "Gia hạn xung đột với lịch đặt hoặc khoảng đệm.", 409);
        }
        await writeAuditLog({
          actor,
          action: "booking.extend",
          targetType: "booking",
          targetId: id,
          before: { endsAt: detail.booking.endsAt },
          after: { endsAt: extension.proposedEndsAt, minutes: payload.minutes },
        });
      } else {
        const localData = await readAppData();
        await writeAppData({
          ...localData,
          bookings: localData.bookings.map((booking) =>
            booking.id === id ? { ...booking, endsAt: extension.proposedEndsAt } : booking,
          ),
        });
      }
    }

    const accept = request.headers.get("accept") ?? "";
    if (accept.includes("text/html")) {
      const baseUrl = getPublicBaseUrl(request);
      return NextResponse.redirect(`${baseUrl}/bookings/${id}`, 303);
    }

    return NextResponse.json({ ...extension, alternatives });
  } catch (error) {
    if (error instanceof AuthError) {
      return publicError(error.message, error.status);
    }
    console.error(error);
    return internalError();
  }
}

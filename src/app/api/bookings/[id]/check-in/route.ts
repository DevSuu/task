import { NextResponse } from "next/server";
import { canActForUser, canManageMachines } from "@/lib/access";
import { writeAuditLog } from "@/lib/audit";
import { AuthError, requireCurrentUser } from "@/lib/auth/session";
import { getPublicBaseUrl, internalError, publicError } from "@/lib/api/response";
import { dbQuery, isPostgresConfigured, toSqlTimestamp } from "@/lib/db/postgres";
import { getBookingDetail } from "@/lib/repository";
import { verifyCsrf } from "@/lib/security/csrf";
import { rateLimit } from "@/lib/security/rate-limit";
import { readAppData, writeAppData } from "@/lib/store";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = verifyCsrf(request);
  if (csrf) return csrf;

  const limited = rateLimit(request, "booking-check-in", 40);
  if (limited) return limited;

  try {
    const actor = await requireCurrentUser(request);
    const { id } = await params;
    const detail = await getBookingDetail(id);

    if (!detail) {
      return publicError("Booking not found", 404);
    }

    if (!canActForUser(actor, detail.booking.userId, detail.profiles)) {
      return publicError("Only the booking owner or staff can start this session.", 403);
    }

    if (detail.booking.status !== "scheduled") {
      return publicError("Only scheduled bookings can be started.", 409);
    }

    const now = Date.now();
    const startsAt = new Date(detail.booking.startsAt).getTime();
    const endsAt = new Date(detail.booking.endsAt).getTime();
    const canStartEarlyAt = startsAt - 30 * 60_000;

    if (!canManageMachines(actor) && (now < canStartEarlyAt || now > endsAt)) {
      return publicError("Bookings can only be started during the session window or up to 30 minutes before it.", 409);
    }

    const actualStartedAt = new Date().toISOString();

    if (isPostgresConfigured()) {
      await dbQuery(
        "update bookings set status = 'active', actual_started_at = $1, updated_at = now() where id = $2",
        [toSqlTimestamp(actualStartedAt), id],
      );
      await writeAuditLog({
        actor,
        action: "booking.check_in",
        targetType: "booking",
        targetId: id,
        before: detail.booking,
        after: { status: "active", actualStartedAt },
      });
    } else {
      const localData = await readAppData();
      await writeAppData({
        ...localData,
        bookings: localData.bookings.map((booking) =>
          booking.id === id ? { ...booking, status: "active", actualStartedAt } : booking,
        ),
      });
    }

    const accept = request.headers.get("accept") ?? "";
    if (accept.includes("text/html")) {
      const baseUrl = getPublicBaseUrl(request);
      return NextResponse.redirect(`${baseUrl}/bookings/${id}`, 303);
    }

    return NextResponse.json({
      bookingId: id,
      status: "active",
      actualStartedAt,
      message: "Session check-in accepted.",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return publicError(error.message, error.status);
    }
    console.error(error);
    return internalError();
  }
}

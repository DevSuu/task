import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { canActForUser } from "@/lib/access";
import { writeAuditLog } from "@/lib/audit";
import { AuthError, requireCurrentUser } from "@/lib/auth/session";
import { getPublicBaseUrl, internalError, publicError } from "@/lib/api/response";
import { dbTransaction, isPostgresConfigured } from "@/lib/db/postgres";
import { getBookingDetail } from "@/lib/repository";
import { matchingWaitlistEntries } from "@/lib/scheduling";
import { verifyCsrf } from "@/lib/security/csrf";
import { rateLimit } from "@/lib/security/rate-limit";
import { readAppData, writeAppData } from "@/lib/store";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = verifyCsrf(request);
  if (csrf) return csrf;

  const limited = rateLimit(request, "booking-cancel", 40);
  if (limited) return limited;

  try {
    const actor = await requireCurrentUser(request);
    const { id } = await params;
    const detail = await getBookingDetail(id);

    if (!detail || !detail.booking) {
      return publicError("Booking not found", 404);
    }

    const booking = detail.booking;
    const machine = detail.machine;

    if (!machine) {
      return publicError("Machine not found for this booking", 404);
    }

    if (!canActForUser(actor, booking.userId, detail.profiles)) {
      return publicError("Only the booking owner or staff can cancel this reservation.", 403);
    }

    if (booking.status !== "scheduled") {
      return publicError("Only future scheduled bookings can be canceled.", 409);
    }

    const canceledAt = new Date().toISOString();

    const matches = matchingWaitlistEntries(booking, detail.waitlist)
      .filter((entry) => new Date(entry.desiredStartsAt).getTime() > Date.now() - 5 * 60 * 1000);
    const notifiedEntry = matches[0];

    if (isPostgresConfigured()) {
      await dbTransaction(async (query) => {
        await query(
          "update bookings set status = 'canceled', updated_at = now() where id = $1",
          [id],
        );

        if (notifiedEntry) {
          await query(
            "update waitlist_entries set notified_at = now() where id = $1",
            [notifiedEntry.id],
          );
          await query(
            `insert into notifications (id, purpose, channel, recipient_id, recipient_role, provider_status, detail, created_at)
            values ($1, 'waitlist', 'email', $2, 'to', 'queued', $3, now())`,
            [
              randomUUID(),
              notifiedEntry.userId,
              `The slot for machine ${machine.name} has been released early! You can now reserve it for your desired time: ${notifiedEntry.desiredStartsAt} to ${notifiedEntry.desiredEndsAt}.`,
            ],
          );
        }
      });
      await writeAuditLog({
        actor,
        action: "booking.cancel",
        targetType: "booking",
        targetId: id,
        before: booking,
        after: { status: "canceled" },
      });
    } else {
      const localData = await readAppData();
      let nextWaitlist = localData.waitlist;
      let nextNotifications = localData.notifications;

      if (notifiedEntry) {
        nextWaitlist = localData.waitlist.map((entry) =>
          entry.id === notifiedEntry.id ? { ...entry, notifiedAt: canceledAt } : entry,
        );
        nextNotifications = [
          ...localData.notifications,
          {
            id: randomUUID(),
            userId: notifiedEntry.userId,
            bookingId: id,
            machineId: machine.id,
            purpose: "waitlist" as const,
            channel: "email" as const,
            recipient: detail.profiles.find((p) => p.id === notifiedEntry.userId)?.email ?? "user@utt.edu.vn",
            recipientRole: "to" as const,
            subject: `Slot available: ${machine.name}`,
            body: `The slot for machine ${machine.name} has been released early! You can now reserve it for your desired time: ${notifiedEntry.desiredStartsAt} to ${notifiedEntry.desiredEndsAt}.`,
            providerStatus: "queued_local_fixture",
            createdAt: canceledAt,
          },
        ];
      }

      await writeAppData({
        ...localData,
        bookings: localData.bookings.map((b) =>
          b.id === id ? { ...b, status: "canceled" } : b,
        ),
        waitlist: nextWaitlist,
        notifications: nextNotifications,
      });
    }

    const accept = request.headers.get("accept") ?? "";
    if (accept.includes("text/html")) {
      const baseUrl = getPublicBaseUrl(request);
      return NextResponse.redirect(`${baseUrl}/bookings/${id}?canceled=true`, 303);
    }

    return NextResponse.json({
      bookingId: id,
      status: "canceled",
      message: "Booking canceled successfully.",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return publicError(error.message, error.status);
    }
    console.error(error);
    return internalError();
  }
}

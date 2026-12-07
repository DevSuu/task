import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { canActForUser } from "@/lib/access";
import { writeAuditLog } from "@/lib/audit";
import { AuthError, requireCurrentUser } from "@/lib/auth/session";
import { getPublicBaseUrl, internalError, publicError } from "@/lib/api/response";
import { dbQuery, dbTransaction, isPostgresConfigured, toSqlTimestamp } from "@/lib/db/postgres";
import { getDashboardData } from "@/lib/repository";
import { consumableWarnings, findConflicts, generatePostBookingBuffer, hasValidTraining } from "@/lib/scheduling";
import { bookingNotificationRecipients } from "@/lib/org";
import { verifyCsrf } from "@/lib/security/csrf";
import { rateLimit } from "@/lib/security/rate-limit";
import { readAppData, writeAppData } from "@/lib/store";
import type { Booking } from "@/lib/types";

const bookingSchema = z.object({
  machineId: z.string().min(1),
  startsAt: z.string().min(1),
  endsAt: z.string().min(1),
  experimentNotes: z.string().min(1),
  userId: z.string().optional(),
  consumablesConfirmed: z.string().optional(),
  trainingAcknowledged: z.string().optional(),
  notificationAcknowledged: z.string().optional(),
});

class BookingConflictError extends Error {}

export async function POST(request: Request) {
  const csrf = verifyCsrf(request);
  if (csrf) return csrf;
  const limited = rateLimit(request, "bookings-create", 20);
  if (limited) return limited;

  try {
    const actor = await requireCurrentUser(request);
    const contentType = request.headers.get("content-type") || "";
    let rawPayload: Record<string, unknown> = {};
    if (contentType.includes("application/json")) {
      const jsonBody = await request.json().catch(() => ({}));
      rawPayload = {
        ...jsonBody,
        consumablesConfirmed:
          jsonBody?.consumablesConfirmed === true ? "on" : jsonBody?.consumablesConfirmed,
        trainingAcknowledged:
          jsonBody?.trainingAcknowledged === true ? "on" : jsonBody?.trainingAcknowledged,
        notificationAcknowledged:
          jsonBody?.notificationAcknowledged === true ? "on" : jsonBody?.notificationAcknowledged,
      };
    } else {
      const form = await request.formData();
      rawPayload = Object.fromEntries(form);
    }
    const payload = bookingSchema.parse(rawPayload);
    const data = await getDashboardData();
    const machine = data.machines.find((candidate) => candidate.id === payload.machineId);

    if (!machine) {
      return publicError("Machine not found", 404);
    }

    const requesterId = actor.id;
    const requester = data.profiles.find((profile) => profile.id === requesterId) ?? actor;
    const startsAt = toIsoDate(payload.startsAt);
    const endsAt = toIsoDate(payload.endsAt);

    if (!startsAt || !endsAt) {
      return publicError("Booking start and end must be valid dates.", 400);
    }

    const now = Date.now();
    // Strictly prevent booking on past dates (allow 2-minute margin for clock skew / submission latency)
    if (new Date(startsAt).getTime() < now - 120_000) {
      return publicError("Mốc thời gian bắt đầu không thể ở thời điểm đã qua. Vui lòng chọn thời gian từ hiện tại trở đi.", 400);
    }

    const expectedHours = Math.max(0, (new Date(endsAt).getTime() - new Date(startsAt).getTime()) / 3_600_000);

    if (expectedHours <= 0) {
      return publicError("Booking end time must be after start time.", 400);
    }

    if (expectedHours > 24 * 30) {
      return publicError("Long reservations are limited to 30 days. Split longer access into multiple bookings.", 400);
    }

    const conflicts = findConflicts({ machineId: machine.id, startsAt, endsAt }, data.bookings, data.buffers);

    if (conflicts.hasConflict) {
      return publicError("Requested slot conflicts with an existing booking or buffer.", 409);
    }

    const softWarnings = {
      training: hasValidTraining(requester.id, machine, data.trainingRecords) ? null : "Training is missing or expired.",
      consumables: consumableWarnings(machine.id, data.consumables, expectedHours).map((warning) => warning.message),
      consumablesConfirmed: payload.consumablesConfirmed === "on",
      trainingAcknowledged: payload.trainingAcknowledged === "on",
      notificationAcknowledged: payload.notificationAcknowledged === "on",
      longReservation:
        expectedHours > 8
          ? `This is a long reservation (${expectedHours.toFixed(1)} hours). Please release the machine early from the booking page if you finish before the booked end time.`
          : null,
    };
    const notificationPlan = bookingNotificationRecipients(machine, requester, data);

    if (isPostgresConfigured()) {
      const created = await dbTransaction(async (query) => {
        await query("select pg_advisory_xact_lock(hashtext($1))", [machine.id]);
        const live = await query<{
          id: string;
          machine_id: string;
          user_id: string;
          starts_at: Date;
          ends_at: Date;
          status: Booking["status"];
          experiment_notes: string;
        }>(
          `select id::text, machine_id::text, user_id::text, starts_at, ends_at, status, experiment_notes
          from bookings
          where machine_id = $1 and status in ('scheduled', 'active')
          order by starts_at
          for update`,
          [machine.id],
        );
        const liveBookings: Booking[] = live.rows.map((row) => ({
          id: row.id,
          machineId: row.machine_id,
          userId: row.user_id,
          startsAt: row.starts_at.toISOString(),
          endsAt: row.ends_at.toISOString(),
          status: row.status,
          experimentNotes: row.experiment_notes,
        }));
        const liveBuffers = liveBookings.map((booking) => generatePostBookingBuffer(booking, machine));

        if (findConflicts({ machineId: machine.id, startsAt, endsAt }, liveBookings, liveBuffers).hasConflict) {
          throw new BookingConflictError("Requested slot conflicts with an existing booking or buffer.");
        }

        const bookingId = randomUUID();
        const result = await query<{ id: string }>(
          `insert into bookings (
            id, machine_id, user_id, starts_at, ends_at, status, experiment_notes, created_at, updated_at
          ) values ($1, $2, $3, $4, $5, 'scheduled', $6, now(), now())
          returning id::text`,
          [
            bookingId,
            machine.id,
            requester.id,
            toSqlTimestamp(startsAt),
            toSqlTimestamp(endsAt),
            payload.experimentNotes,
          ],
        );
        return result.rows[0];
      });
      await writeAuditLog({ actor, action: "booking.create", targetType: "booking", targetId: created.id, after: { machineId: machine.id, requesterId: requester.id, startsAt, endsAt } });

      for (const profile of [...notificationPlan.to, ...notificationPlan.cc]) {
        await dbQuery(
          `insert into notifications (id, purpose, channel, recipient_id, recipient_role, provider_status, detail, created_at)
          values ($1, 'booking_created', 'email', $2, $3, 'queued', $4, now())`,
          [
            randomUUID(),
            profile.id,
            notificationPlan.to.some((recipient) => recipient.id === profile.id) ? "to" : "cc",
            `${requester.fullName} reserved ${machine.name} from ${startsAt} to ${endsAt}.`,
          ],
        );
      }

      const accept = request.headers.get("accept") ?? "";
      if (accept.includes("text/html")) {
        const baseUrl = getPublicBaseUrl(request);
        return NextResponse.redirect(`${baseUrl}/machines/calendar?machine=${machine.id}&booking_success=true`, 303);
      }

      return NextResponse.json({ id: created.id, status: "scheduled", softWarnings, notificationPlan });
    }

    const localData = await readAppData();
    const booking: Booking = {
      id: randomUUID(),
      machineId: machine.id,
      userId: requester.id,
      startsAt,
      endsAt,
      status: "scheduled",
      experimentNotes: payload.experimentNotes,
    };

    const createdAt = new Date().toISOString();
    const notificationRecords = [
      ...notificationPlan.to.map((profile) => ({
        id: randomUUID(),
        userId: profile.id,
        bookingId: booking.id,
        machineId: machine.id,
        purpose: "booking_created" as const,
        channel: "email" as const,
        recipient: profile.email,
        recipientRole: "to" as const,
        subject: `Machine reservation: ${machine.name}`,
        body: `${requester.fullName} reserved ${machine.name} from ${startsAt} to ${endsAt}.`,
        providerStatus: "queued_local_fixture",
        createdAt,
      })),
      ...notificationPlan.cc.map((profile) => ({
        id: randomUUID(),
        userId: profile.id,
        bookingId: booking.id,
        machineId: machine.id,
        purpose: "booking_created" as const,
        channel: "email" as const,
        recipient: profile.email,
        recipientRole: "cc" as const,
        subject: `Machine reservation CC: ${machine.name}`,
        body: `${requester.fullName} reserved ${machine.name} from ${startsAt} to ${endsAt}.`,
        providerStatus: "queued_local_fixture",
        createdAt,
      })),
    ];

    await writeAppData({
      ...localData,
      bookings: [...localData.bookings, booking],
      notifications: [...localData.notifications, ...notificationRecords],
    });

    const accept = request.headers.get("accept") ?? "";
    if (accept.includes("text/html")) {
      const baseUrl = getPublicBaseUrl(request);
      return NextResponse.redirect(`${baseUrl}/machines/calendar?machine=${machine.id}&booking_success=true`, 303);
    }

    return NextResponse.json({ id: booking.id, status: "scheduled", softWarnings, notificationPlan });
  } catch (error) {
    if (error instanceof AuthError) {
      return publicError(error.message, error.status);
    }
    if (error instanceof BookingConflictError) {
      return publicError(error.message, 409);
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

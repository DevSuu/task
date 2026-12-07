import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { canActForUser } from "@/lib/access";
import { writeAuditLog } from "@/lib/audit";
import { AuthError, requireCurrentUser } from "@/lib/auth/session";
import { getPublicBaseUrl, internalError, publicError } from "@/lib/api/response";
import { dbTransaction, isPostgresConfigured, toSqlTimestamp } from "@/lib/db/postgres";
import { getBookingDetail } from "@/lib/repository";
import { runtimeHours, shouldFlagMaintenance, matchingWaitlistEntries } from "@/lib/scheduling";
import { verifyCsrf } from "@/lib/security/csrf";
import { rateLimit } from "@/lib/security/rate-limit";
import { readAppData, writeAppData } from "@/lib/store";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = verifyCsrf(request);
  if (csrf) return csrf;

  const limited = rateLimit(request, "booking-check-out", 40);
  if (limited) return limited;

  try {
    const actor = await requireCurrentUser(request);
    const { id } = await params;
    const detail = await getBookingDetail(id);

    if (!detail || !detail.machine) {
      return publicError("Booking not found", 404);
    }

    const machine = detail.machine;

    if (!canActForUser(actor, detail.booking.userId, detail.profiles)) {
      return publicError("Only the booking owner or staff can end this session.", 403);
    }

    if (detail.booking.status === "completed" || detail.booking.status === "canceled") {
      return publicError("This booking is already closed.", 409);
    }

    const endedAt = new Date().toISOString();
    const startedAt = detail.booking.actualStartedAt ?? detail.booking.startsAt;
    const rawRuntime = runtimeHours(startedAt, endedAt);
    const runtime = !detail.booking.actualStartedAt && new Date(endedAt).getTime() < new Date(detail.booking.startsAt).getTime()
      ? 0
      : rawRuntime;
    const maintenancePending = shouldFlagMaintenance(machine, runtime);
    const releasedEarly = new Date(endedAt).getTime() < new Date(detail.booking.endsAt).getTime();

    const contentType = request.headers.get("content-type") || "";
    let publicNote = "";
    let consumablesUsed = "";
    let issueReported = false;

    if (contentType.includes("application/json")) {
      const jsonBody = await request.json().catch(() => ({}));
      publicNote = String(jsonBody?.publicNote ?? "").trim();
      consumablesUsed = String(jsonBody?.consumablesUsed ?? "").trim();
      issueReported = jsonBody?.issueReported === true || jsonBody?.issueReported === "true";
    } else if (contentType.includes("multipart/form-data") || contentType.includes("application/x-www-form-urlencoded")) {
      const form = await request.formData().catch(() => null);
      if (form) {
        publicNote = String(form.get("publicNote") ?? "").trim();
        consumablesUsed = String(form.get("consumablesUsed") ?? "").trim();
        issueReported = form.get("issueReported") === "true" || form.get("issueReported") === "on";
      }
    }
    const noteBody = publicNote
      ? `${publicNote}${consumablesUsed ? ` Consumables used: ${consumablesUsed}.` : ""}${issueReported ? " Issue reported during checkout." : ""}`
      : "";
    const technician = detail.profiles.find((profile) => profile.id === machine.leadTechnicianId);

    const matches = matchingWaitlistEntries(detail.booking, detail.waitlist)
      .filter((entry) => new Date(entry.desiredStartsAt).getTime() > Date.now() - 5 * 60 * 1000);
    const notifiedEntry = matches[0];

    if (isPostgresConfigured()) {
      let alreadyClosed = false;
      await dbTransaction(async (query) => {
        const updateBookingRes = await query(
          "update bookings set status = 'completed', actual_ended_at = $1, updated_at = now() where id = $2 and status not in ('completed', 'canceled')",
          [toSqlTimestamp(endedAt), id],
        );
        if (!updateBookingRes.rowCount) {
          alreadyClosed = true;
          return;
        }
        const machineResult = await query<{ runtime_hours: string | number }>(
          `update machines
          set runtime_hours = runtime_hours + $1,
              status = case when runtime_hours + $1 >= maintenance_threshold_hours then 'maintenance_pending' else status end,
              updated_at = now()
          where id = $2
          returning runtime_hours`,
          [runtime, machine.id],
        );
        const nextRuntime = Number(machineResult.rows[0]?.runtime_hours ?? machine.runtimeHours + runtime);

        if (noteBody) {
          await query(
            "insert into machine_notes (id, machine_id, user_id, body, is_hidden, created_at) values ($1, $2, $3, $4, false, now())",
            [randomUUID(), machine.id, actor.id, noteBody],
          );
        }

        if (maintenancePending || nextRuntime >= machine.maintenanceThresholdHours) {
          await query(
            "insert into maintenance_events (id, machine_id, description, scheduled_at, created_at) values ($1, $2, $3, now(), now())",
            [
              randomUUID(),
              machine.id,
              `Automatically flagged after checkout runtime threshold evaluation. Runtime: ${nextRuntime.toFixed(1)} hours. Triggered by booking ID: ${id}.`,
            ],
          );

          if (technician?.email) {
            await query(
              `insert into notifications (id, purpose, channel, recipient_id, recipient_role, provider_status, detail, created_at)
              values ($1, 'maintenance', 'email', $2, 'to', 'queued', $3, now())`,
              [
                randomUUID(),
                technician.id,
                `${machine.name} reached ${nextRuntime.toFixed(1)} runtime hours after checkout. Maintenance pending.`,
              ],
            );
          }
        }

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
      if (alreadyClosed) {
        return publicError("This booking is already closed.", 409);
      }
      await writeAuditLog({
        actor,
        action: "booking.check_out",
        targetType: "booking",
        targetId: id,
        before: detail.booking,
        after: { status: "completed", actualEndedAt: endedAt, runtimeHours: runtime, releasedEarly },
      });
    } else {
      const localData = await readAppData();
      const nextRuntime = machine.runtimeHours + runtime;

      let nextWaitlist = localData.waitlist;
      let nextNotifications = localData.notifications;

      if (notifiedEntry) {
        nextWaitlist = localData.waitlist.map((entry) =>
          entry.id === notifiedEntry.id ? { ...entry, notifiedAt: endedAt } : entry,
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
            createdAt: endedAt,
          },
        ];
      }

      await writeAppData({
        ...localData,
        machines: localData.machines.map((candidate) =>
          candidate.id === machine.id
            ? {
                ...candidate,
                runtimeHours: nextRuntime,
                status: maintenancePending ? "maintenance_pending" : candidate.status,
              }
            : candidate,
        ),
        bookings: localData.bookings.map((booking) =>
          booking.id === id ? { ...booking, status: "completed", actualEndedAt: endedAt } : booking,
        ),
        notes: noteBody
          ? [
              ...localData.notes,
              {
                id: randomUUID(),
                machineId: machine.id,
                userId: actor.id,
                body: noteBody,
                isHidden: false,
                createdAt: endedAt,
              },
            ]
          : localData.notes,
        waitlist: nextWaitlist,
        notifications: nextNotifications,
      });
    }

    const accept = request.headers.get("accept") ?? "";
    if (accept.includes("text/html")) {
      const baseUrl = getPublicBaseUrl(request);
      return NextResponse.redirect(`${baseUrl}/bookings/${id}`, 303);
    }

    return NextResponse.json({
      bookingId: id,
      status: "completed",
      actualEndedAt: endedAt,
      runtimeHours: runtime,
      maintenancePending,
      releasedEarly,
      issueReported,
      consumablesUsed,
      message: releasedEarly
        ? "Machine released early. The remaining reserved time is now available for new bookings."
        : "Session completed.",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return publicError(error.message, error.status);
    }
    console.error(error);
    return internalError();
  }
}

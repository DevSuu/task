import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { canActForUser } from "@/lib/access";
import { writeAuditLog } from "@/lib/audit";
import { AuthError, requireCurrentUser } from "@/lib/auth/session";
import { getPublicBaseUrl, internalError, publicError } from "@/lib/api/response";
import { dbQuery, isPostgresConfigured } from "@/lib/db/postgres";
import { getDashboardData } from "@/lib/repository";
import { sendOperationalAlert } from "@/lib/notifications";
import { verifyCsrf } from "@/lib/security/csrf";
import { rateLimit } from "@/lib/security/rate-limit";
import { readAppData, writeAppData } from "@/lib/store";
import type { NotificationRecord } from "@/lib/types";

const incidentSchema = z.object({
  machineId: z.string().min(1),
  bookingId: z.string().optional(),
  userId: z.string().optional(),
  message: z.string().min(1).max(1000),
});

export async function POST(request: Request) {
  const csrf = verifyCsrf(request);
  if (csrf) return csrf;

  const limited = rateLimit(request, "incident-sos", 8);
  if (limited) return limited;

  try {
    const actor = await requireCurrentUser(request);
    const contentType = request.headers.get("content-type") || "";
    let rawPayload: Record<string, unknown> = {};
    if (contentType.includes("application/json")) {
      rawPayload = await request.json();
    } else {
      const form = await request.formData();
      rawPayload = Object.fromEntries(form);
    }
    const payload = incidentSchema.parse(rawPayload);
    const data = await getDashboardData();
    const machine = data.machines.find((candidate) => candidate.id === payload.machineId);

    if (!machine) {
      return publicError("Machine not found", 404);
    }

    const booking = payload.bookingId ? data.bookings.find((candidate) => candidate.id === payload.bookingId) : undefined;

    if (payload.bookingId && !booking) {
      return publicError("Booking not found", 404);
    }

    if (booking && !canActForUser(actor, booking.userId, data.profiles)) {
      return publicError("Only the booking owner or staff can send SOS for this booking.", 403);
    }

    const technician = data.profiles.find((profile) => profile.id === machine.leadTechnicianId);
    let notificationResults: Array<{ channel: "email" | "sms"; ok: boolean; detail: string }> = [];

    try {
      notificationResults = await sendOperationalAlert({
        toEmail: technician?.email,
        toPhone: technician?.phone,
        subject: `SOS: ${machine.name}`,
        message: payload.message,
      });
    } catch (error) {
      console.error(error);
      notificationResults = [{ channel: "email", ok: false, detail: "notification_provider_error" }];
    }

    const incident = {
      id: `fixture-incident-${Date.now()}`,
      machineId: payload.machineId,
      bookingId: payload.bookingId,
      userId: actor.id,
      message: payload.message,
      createdAt: new Date().toISOString(),
    };

    if (isPostgresConfigured()) {
      const incidentId = randomUUID();
      const created = await dbQuery<{ id: string; created_at: Date }>(
        `insert into incidents (id, machine_id, booking_id, user_id, message, created_at)
        values ($1, $2, $3, $4, $5, now())
        returning id::text, created_at`,
        [incidentId, payload.machineId, payload.bookingId || null, actor.id, payload.message],
      );
      const createdIncident = created.rows[0];

      for (const result of notificationResults) {
        const recipient = result.channel === "email" ? technician?.email : technician?.phone;

        if (!recipient) {
          continue;
        }

        await dbQuery(
          `insert into notifications (id, purpose, channel, recipient_id, recipient_role, provider_status, detail, created_at)
          values ($1, 'sos', $2, $3, 'to', $4, $5, now())`,
          [
            randomUUID(),
            result.channel,
            technician?.id ?? actor.id,
            result.ok ? "sent" : result.detail || "failed",
            `SOS Alert: ${machine.name} - ${payload.message}`,
          ],
        );
      }

      await writeAuditLog({
        actor,
        action: "incident.sos",
        targetType: "incident",
        targetId: createdIncident.id,
        after: { machineId: machine.id, bookingId: payload.bookingId },
      });

      const accept = request.headers.get("accept") ?? "";
      if (accept.includes("text/html") && !contentType.includes("application/json")) {
        const referer = request.headers.get("referer");
        const fallbackUrl = `${getPublicBaseUrl(request)}/scan/${machine.qrToken}?sos_sent=true`;
        return NextResponse.redirect(referer || fallbackUrl, 303);
      }

      return NextResponse.json({
        incident: { ...incident, id: createdIncident.id, createdAt: createdIncident.created_at.toISOString() },
        notificationResults,
      });
    }

    const localData = await readAppData();
    const localNotifications = notificationResults.reduce<NotificationRecord[]>((records, result) => {
      const recipient = result.channel === "email" ? technician?.email : technician?.phone;

      if (!recipient) {
        return records;
      }

      records.push({
        id: randomUUID(),
        userId: technician?.id,
        bookingId: payload.bookingId,
        machineId: machine.id,
        purpose: "sos",
        channel: result.channel,
        recipient,
        recipientRole: "to",
        subject: `SOS: ${machine.name}`,
        body: payload.message,
        providerStatus: result.ok ? "sent" : result.detail,
        createdAt: incident.createdAt,
      });

      return records;
    }, []);

    await writeAppData({
      ...localData,
      notifications: [
        ...localData.notifications,
        ...localNotifications,
      ],
    });

    return NextResponse.json({ incident, notificationResults });
  } catch (error) {
    if (error instanceof AuthError) {
      return publicError(error.message, error.status);
    }
    console.error(error);
    return internalError();
  }
}

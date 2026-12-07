import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { canActForUser } from "@/lib/access";
import { writeAuditLog } from "@/lib/audit";
import { AuthError, requireCurrentUser } from "@/lib/auth/session";
import { internalError, publicError } from "@/lib/api/response";
import { dbQuery, isPostgresConfigured } from "@/lib/db/postgres";
import { verifyCsrf } from "@/lib/security/csrf";
import { rateLimit } from "@/lib/security/rate-limit";
import { readAppData, writeAppData } from "@/lib/store";

const schema = z.object({
  userId: z.string().min(1),
  pushEnabled: z.boolean().default(false),
  emailEnabled: z.boolean().default(true),
  smsUrgentOnly: z.boolean().default(true),
});

export async function POST(request: Request) {
  const csrf = verifyCsrf(request);
  if (csrf) return csrf;

  const limited = rateLimit(request, "notification-preferences", 30);
  if (limited) return limited;

  try {
    const actor = await requireCurrentUser(request);
    const payload = schema.parse(await request.json());

    if (!canActForUser(actor, payload.userId)) {
      return publicError("You cannot change notification preferences for another user.", 403);
    }

    const data = await readAppData();
    const existing = data.notificationPreferences.find((preference) => preference.userId === payload.userId);
    const nextPreference = { ...existing, ...payload };

    if (isPostgresConfigured()) {
      await dbQuery(
        `insert into notification_preferences (user_id, push_enabled, email_enabled, sms_urgent_only)
        values ($1, $2, $3, $4)
        on conflict (user_id) do update set
          push_enabled = excluded.push_enabled,
          email_enabled = excluded.email_enabled,
          sms_urgent_only = excluded.sms_urgent_only`,
        [payload.userId, payload.pushEnabled, payload.emailEnabled, payload.smsUrgentOnly],
      );
      await writeAuditLog({
        actor,
        action: "notification_preferences.update",
        targetType: "user",
        targetId: payload.userId,
        before: existing,
        after: nextPreference,
      });
    } else {
      await writeAppData({
        ...data,
        notificationPreferences: [
          ...data.notificationPreferences.filter((preference) => preference.userId !== payload.userId),
          nextPreference,
        ],
      });
    }

    return NextResponse.json({ preference: nextPreference, id: randomUUID() });
  } catch (error) {
    if (error instanceof AuthError) {
      return publicError(error.message, error.status);
    }
    console.error(error);
    return internalError();
  }
}

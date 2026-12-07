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

const schema = z.object({ userId: z.string().min(1) });

export async function POST(request: Request) {
  const csrf = verifyCsrf(request);
  if (csrf) return csrf;

  const limited = rateLimit(request, "notification-test", 10);
  if (limited) return limited;

  try {
    const actor = await requireCurrentUser(request);
    const { userId } = schema.parse(await request.json());

    if (!canActForUser(actor, userId)) {
      return publicError("You cannot test notifications for another user.", 403);
    }

    const data = await readAppData();
    const user = data.profiles.find((profile) => profile.id === userId);

    if (!user) {
      return publicError("User not found.", 404);
    }

    const createdAt = new Date().toISOString();

    if (isPostgresConfigured()) {
      await dbQuery(
        `insert into notification_preferences (user_id, last_tested_at)
        values ($1, $2)
        on conflict (user_id) do update set last_tested_at = excluded.last_tested_at`,
        [userId, createdAt],
      );
      await dbQuery(
        `insert into notifications (id, purpose, channel, recipient_id, recipient_role, provider_status, detail, created_at)
        values ($1, 'booking_created', 'email', $2, 'to', 'test_recorded', $3, now())`,
        [
          randomUUID(),
          userId,
          "This confirms notification routing is configured for your account.",
        ],
      );
      await writeAuditLog({
        actor,
        action: "notification.test",
        targetType: "user",
        targetId: userId,
      });
    } else {
      await writeAppData({
        ...data,
        notificationPreferences: data.notificationPreferences.map((preference) =>
          preference.userId === userId ? { ...preference, lastTestedAt: createdAt } : preference,
        ),
        notifications: [
          ...data.notifications,
          {
            id: randomUUID(),
            userId,
            purpose: "booking_created",
            channel: "email",
            recipient: user.email,
            recipientRole: "to",
            subject: "EquipHub test notification",
            body: "This confirms notification routing is configured for your account.",
            providerStatus: "test_created_local_fixture",
            createdAt,
          },
        ],
      });
    }

    return NextResponse.json({ ok: true, message: "Test notification recorded." });
  } catch (error) {
    if (error instanceof AuthError) {
      return publicError(error.message, error.status);
    }
    console.error(error);
    return internalError();
  }
}

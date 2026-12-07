import { NextResponse } from "next/server";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { AuthError, requireRole } from "@/lib/auth/session";
import { internalError, publicError } from "@/lib/api/response";
import { verifyCsrf } from "@/lib/security/csrf";
import { rateLimit } from "@/lib/security/rate-limit";
import { writeAppSettings } from "@/lib/store";

const qrSettingsSchema = z.object({
  qrBaseUrl: z.string().trim().url().refine((value) => value.startsWith("https://") || value.startsWith("http://localhost"), {
    message: "Use HTTPS for deployed QR domains. Localhost is allowed for testing.",
  }),
});

export async function PUT(request: Request) {
  const csrf = verifyCsrf(request);
  if (csrf) return csrf;
  const limited = rateLimit(request, "admin-qr-settings", 10);
  if (limited) return limited;

  try {
    const actor = await requireRole(request, ["admin", "lead_technician"]);
    const settings = qrSettingsSchema.parse(await request.json());
    const next = { qrBaseUrl: settings.qrBaseUrl.replace(/\/$/, "") };
    await writeAppSettings(next);
    await writeAuditLog({ actor, action: "settings.qr.update", targetType: "app_settings", targetId: "qr_base_url", after: next });

    return NextResponse.json({ ok: true, settings: next });
  } catch (error) {
    if (error instanceof AuthError) {
      return publicError(error.message, error.status);
    }
    console.error(error);
    return internalError();
  }
}

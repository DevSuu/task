import { NextResponse } from "next/server";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { AuthError, requireRole } from "@/lib/auth/session";
import { internalError, publicError } from "@/lib/api/response";
import { prisma } from "@/lib/prisma";
import { verifyCsrf } from "@/lib/security/csrf";
import { rateLimit } from "@/lib/security/rate-limit";

const updateEquipRoleSchema = z.object({
  userId: z.string().min(1),
  equipHubRole: z
    .enum(["lead_technician", "safety_officer", "supporting_staff", "researcher", "lecturer", "student", ""])
    .optional(),
});

export async function PATCH(request: Request) {
  const csrf = verifyCsrf(request);
  if (csrf) return csrf;
  const limited = rateLimit(request, "admin-equip-users", 30);
  if (limited) return limited;

  try {
    const actor = await requireRole(request, ["admin", "lead_technician"]);
    const payload = updateEquipRoleSchema.parse(await request.json());
    const nextRole = payload.equipHubRole || null;

    await prisma.user.update({
      where: { id: payload.userId },
      data: { equipHubRole: nextRole },
    });

    await writeAuditLog({
      actor,
      action: "user.equip_role.update",
      targetType: "user",
      targetId: payload.userId,
      after: { equipHubRole: nextRole },
    });

    return NextResponse.json({ ok: true, userId: payload.userId, equipHubRole: nextRole });
  } catch (error) {
    if (error instanceof AuthError) {
      return publicError(error.message, error.status);
    }
    console.error(error);
    return internalError();
  }
}

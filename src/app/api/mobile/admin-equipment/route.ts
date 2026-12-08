import { NextResponse } from "next/server";
import { AuthError, requireRole } from "@/lib/auth/session";
import { internalError, publicError } from "@/lib/api/response";
import { getDashboardData } from "@/lib/repository";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireRole(request, [
      "admin",
      "lead_technician",
      "safety_officer",
      "supporting_staff",
      "leader",
    ]);

    const data = await getDashboardData();

    return NextResponse.json({
      machines: data.machines,
      orgUnits: data.orgUnits,
      profiles: data.profiles,
      trainingRecords: data.trainingRecords,
      consumables: data.consumables,
      notifications: data.notifications.slice(0, 200),
      notificationPreferences: data.notificationPreferences,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return publicError(error.message, error.status);
    }
    console.error("GET /api/mobile/admin-equipment error:", error);
    return internalError();
  }
}

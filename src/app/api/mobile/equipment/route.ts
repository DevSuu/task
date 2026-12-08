import { NextResponse } from "next/server";
import { AuthError, requireCurrentUser } from "@/lib/auth/session";
import { internalError, publicError } from "@/lib/api/response";
import { EQUIPMENT_FAST_IMAGE_MAP } from "@/lib/equipment-blur-map";
import { getDynamicStatus } from "@/lib/machine-status";
import { getDashboardData } from "@/lib/repository";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await requireCurrentUser(request);
    const data = await getDashboardData();
    const url = new URL(request.url);
    const qrTokenParam = (url.searchParams.get("qrToken") || "").trim();

    const unitNameById = new Map(data.orgUnits.map((unit) => [unit.id, unit.name]));
    const profileNameById = new Map(data.profiles.map((profile) => [profile.id, profile.fullName]));

    const enrichedMachines = data.machines.map((machine) => {
      const imageUrl =
        machine.specifications?.imageUrl ||
        machine.specifications?.["Ảnh minh họa"] ||
        null;
      const thumbUrl = imageUrl ? (EQUIPMENT_FAST_IMAGE_MAP[imageUrl]?.thumbUrl ?? imageUrl) : null;

      return {
        id: machine.id,
        qrToken: machine.qrToken,
        qrRetiredAt: machine.qrRetiredAt ?? null,
        name: machine.name,
        slug: machine.slug,
        type: machine.type,
        status: machine.status,
        dynamicStatus: getDynamicStatus(machine, data.bookings),
        location: machine.location,
        specifications: machine.specifications || {},
        supportedExperiments: machine.supportedExperiments || [],
        safetyProtocols: machine.safetyProtocols || [],
        quickStartUrl: machine.quickStartUrl ?? null,
        bufferMinutes: machine.bufferMinutes,
        runtimeHours: machine.runtimeHours,
        maintenanceThresholdHours: machine.maintenanceThresholdHours,
        ownerLevel3UnitId: machine.ownerLevel3UnitId,
        ownerUnitName: unitNameById.get(machine.ownerLevel3UnitId) ?? "Chưa phân bổ",
        leadTechnicianId: machine.leadTechnicianId,
        leadTechnicianName: profileNameById.get(machine.leadTechnicianId) ?? "Chưa phân công",
        safetyOfficerId: machine.safetyOfficerId,
        safetyOfficerName: profileNameById.get(machine.safetyOfficerId) ?? "Chưa phân công",
        imageUrl,
        thumbUrl,
      };
    });

    const matchedMachine = qrTokenParam
      ? enrichedMachines.find(
          (machine) =>
            machine.qrToken === qrTokenParam ||
            machine.slug === qrTokenParam ||
            machine.id === qrTokenParam,
        ) ?? null
      : null;

    const myBookings = data.bookings
      .filter((booking) => booking.userId === actor.id)
      .sort((a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime());

    const activeBookings = data.bookings.filter(
      (booking) => booking.status === "scheduled" || booking.status === "active",
    );

    const myTrainingRecords = data.trainingRecords.filter(
      (record) => record.userId === actor.id,
    );

    return NextResponse.json({
      currentUser: actor,
      matchedMachine,
      machines: enrichedMachines,
      myBookings,
      activeBookings,
      orgUnits: data.orgUnits,
      trainingRecords: myTrainingRecords,
      consumables: data.consumables,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return publicError(error.message, error.status);
    }
    console.error("GET /api/mobile/equipment error:", error);
    return internalError();
  }
}

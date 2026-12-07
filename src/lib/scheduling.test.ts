import { describe, expect, it } from "vitest";
import type { Booking, Machine } from "./types";
import {
  consumableWarnings,
  findConflicts,
  generatePostBookingBuffer,
  hasValidTraining,
  matchingWaitlistEntries,
  proposeExtension,
  runtimeHours,
  shouldFlagMaintenance,
} from "./scheduling";

const machine: Machine = {
  id: "m-1",
  qrToken: "018f4bcb-84f1-7b28-b4ec-8ff3f4c00a01",
  name: "Microscope",
  slug: "microscope",
  type: "imaging",
  status: "available",
  location: "Lab",
  specifications: {},
  supportedExperiments: [],
  safetyProtocols: [],
  bufferMinutes: 15,
  runtimeHours: 95,
  maintenanceThresholdHours: 100,
  ownerLevel3UnitId: "ou-l3-1",
  leadTechnicianId: "u-2",
  safetyOfficerId: "u-3",
};

const booking: Booking = {
  id: "b-1",
  machineId: "m-1",
  userId: "u-1",
  startsAt: "2026-05-06T10:00:00.000Z",
  endsAt: "2026-05-06T12:00:00.000Z",
  status: "scheduled",
  experimentNotes: "Test",
};

const refNow = new Date("2026-05-06T09:00:00.000Z");

describe("scheduling domain logic", () => {
  it("blocks overlapping bookings and generated buffers", () => {
    const buffer = generatePostBookingBuffer(booking, machine);

    expect(
      findConflicts(
        { machineId: "m-1", startsAt: "2026-05-06T11:00:00.000Z", endsAt: "2026-05-06T11:30:00.000Z" },
        [booking],
        [buffer],
        refNow,
      ).hasConflict,
    ).toBe(true);

    expect(
      findConflicts(
        { machineId: "m-1", startsAt: "2026-05-06T12:05:00.000Z", endsAt: "2026-05-06T12:10:00.000Z" },
        [booking],
        [buffer],
        refNow,
      ).hasConflict,
    ).toBe(true);
  });

  it("uses soft training verification rules", () => {
    expect(
      hasValidTraining("u-1", machine, [
        {
          id: "t-1",
          userId: "u-1",
          machineType: "imaging",
          completedAt: "2026-01-01T00:00:00.000Z",
          expiresAt: "2027-01-01T00:00:00.000Z",
        },
      ], refNow),
    ).toBe(true);
  });

  it("reports low consumables for expected runtime", () => {
    const warnings = consumableWarnings(
      "m-1",
      [{ id: "c-1", machineId: "m-1", name: "Liquid nitrogen", unit: "L", stockLevel: 20, lowStockThreshold: 10, requiredPerHour: 6 }],
      2,
    );

    expect(warnings[0].projected).toBe(8);
  });

  it("detects maintenance thresholds from checkout runtime", () => {
    const runtime = runtimeHours("2026-05-06T10:00:00.000Z", "2026-05-06T16:00:00.000Z");

    expect(runtime).toBe(6);
    expect(shouldFlagMaintenance(machine, runtime)).toBe(true);
  });

  it("allows extension only when the next interval plus buffer is free", () => {
    expect(proposeExtension(booking, machine, 30, [booking], [], refNow).canExtend).toBe(true);
    expect(
      proposeExtension(booking, machine, 30, [
        booking,
        {
          ...booking,
          id: "b-2",
          startsAt: "2026-05-06T12:20:00.000Z",
          endsAt: "2026-05-06T13:00:00.000Z",
        },
      ], [], refNow).canExtend,
    ).toBe(false);
  });

  it("matches waitlist entries when a booking is canceled", () => {
    const matches = matchingWaitlistEntries(booking, [
      {
        id: "w-1",
        machineId: "m-1",
        userId: "u-3",
        desiredStartsAt: "2026-05-06T11:00:00.000Z",
        desiredEndsAt: "2026-05-06T12:30:00.000Z",
      },
    ]);

    expect(matches).toHaveLength(1);
  });
});

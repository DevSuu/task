import type { Booking, BookingBuffer, Consumable, Machine, TrainingRecord, WaitlistEntry } from "./types";

export type Interval = {
  startsAt: string;
  endsAt: string;
};

const date = (value: string) => new Date(value).getTime();

export function overlaps(a: Interval, b: Interval) {
  return date(a.startsAt) < date(b.endsAt) && date(b.startsAt) < date(a.endsAt);
}

export function bookingIsBlocking(booking: Booking, now = new Date()) {
  // If booking time has expired, it no longer blocks any machine slot
  if (new Date(booking.endsAt).getTime() <= now.getTime()) {
    return false;
  }
  return booking.status === "scheduled" || booking.status === "active";
}

export function findConflicts(
  requested: Interval & { machineId: string },
  bookings: Booking[],
  buffers: BookingBuffer[],
  now = new Date(),
) {
  const bookingConflicts = bookings.filter(
    (booking) =>
      booking.machineId === requested.machineId &&
      bookingIsBlocking(booking, now) &&
      overlaps(requested, booking),
  );
  const bufferConflicts = buffers.filter(
    (buffer) =>
      buffer.machineId === requested.machineId &&
      new Date(buffer.endsAt).getTime() > now.getTime() &&
      overlaps(requested, buffer),
  );

  return { bookingConflicts, bufferConflicts, hasConflict: bookingConflicts.length + bufferConflicts.length > 0 };
}

export function generatePostBookingBuffer(booking: Booking, machine: Machine): BookingBuffer {
  const startsAt = new Date(booking.endsAt);
  const endsAt = new Date(startsAt.getTime() + machine.bufferMinutes * 60_000);

  return {
    id: `buffer-${booking.id}`,
    bookingId: booking.id,
    machineId: booking.machineId,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
  };
}

export function hasValidTraining(
  userId: string,
  machine: Machine,
  records: TrainingRecord[],
  now = new Date(),
) {
  return records.some((record) => {
    const appliesToUser = record.userId === userId;
    const appliesToMachine = record.machineId === machine.id || record.machineType === machine.type;
    const isCurrent = !record.expiresAt || new Date(record.expiresAt) > now;
    return appliesToUser && appliesToMachine && isCurrent;
  });
}

export function consumableWarnings(machineId: string, consumables: Consumable[], expectedHours: number) {
  return consumables
    .filter((consumable) => !consumable.machineId || consumable.machineId === machineId)
    .map((consumable) => {
      const required = consumable.requiredPerHour * expectedHours;
      const projected = consumable.stockLevel - required;
      const isLow = projected < consumable.lowStockThreshold;

      return {
        consumable,
        required,
        projected,
        isLow,
        message: isLow
          ? `${consumable.name} may be low after this run: ${projected.toFixed(1)} ${consumable.unit} projected.`
          : `${consumable.name} stock is sufficient for the expected run.`,
      };
    })
    .filter((warning) => warning.isLow);
}

export function runtimeHours(startedAt: string, endedAt: string) {
  return Math.max(0, (date(endedAt) - date(startedAt)) / 3_600_000);
}

export function shouldFlagMaintenance(machine: Machine, additionalRuntimeHours: number) {
  return machine.runtimeHours + additionalRuntimeHours >= machine.maintenanceThresholdHours;
}

export function proposeExtension(
  booking: Booking,
  machine: Machine,
  minutes: number,
  bookings: Booking[],
  buffers: BookingBuffer[],
  now = new Date(),
) {
  const requested = {
    machineId: booking.machineId,
    startsAt: booking.endsAt,
    endsAt: new Date(date(booking.endsAt) + minutes * 60_000 + machine.bufferMinutes * 60_000).toISOString(),
  };
  const conflicts = findConflicts(
    requested,
    bookings.filter((candidate) => candidate.id !== booking.id),
    buffers.filter((candidate) => candidate.bookingId !== booking.id),
    now,
  );

  return {
    canExtend: !conflicts.hasConflict,
    proposedEndsAt: new Date(date(booking.endsAt) + minutes * 60_000).toISOString(),
    conflicts,
  };
}

export function nearestAlternativeMachines(
  requested: Interval,
  targetMachine: Machine,
  machines: Machine[],
  bookings: Booking[],
  buffers: BookingBuffer[],
) {
  return machines
    .filter((machine) => machine.id !== targetMachine.id && machine.type === targetMachine.type && machine.status === "available")
    .filter((machine) => !findConflicts({ ...requested, machineId: machine.id }, bookings, buffers).hasConflict)
    .slice(0, 3);
}

export function matchingWaitlistEntries(canceledBooking: Booking, waitlist: WaitlistEntry[]) {
  return waitlist.filter(
    (entry) =>
      !entry.notifiedAt &&
      entry.machineId === canceledBooking.machineId &&
      overlaps(
        { startsAt: entry.desiredStartsAt, endsAt: entry.desiredEndsAt },
        { startsAt: canceledBooking.startsAt, endsAt: canceledBooking.endsAt },
      ),
  );
}

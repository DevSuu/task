import { isPostgresConfigured, dbQuery, toSqlTimestamp } from "./db/postgres";

/**
 * Automatically clean up and release expired machine bookings.
 *
 * Rules:
 * 1. If a booking's scheduled endsAt has passed (endsAt <= now):
 *    - If status was 'scheduled' (unconfirmed / no show): mark as 'canceled'.
 *    - If status was 'active' (in use): mark as 'completed' and record actual_ended_at.
 * 2. If a machine's status is 'in_use', but it currently has NO active booking running:
 *    - Reset machine status to 'available'.
 */
export async function cleanupExpiredBookings(now = new Date()): Promise<{
  canceledCount: number;
  completedCount: number;
  releasedMachinesCount: number;
}> {
  if (isPostgresConfigured()) {
    try {
      const sqlNow = toSqlTimestamp(now);

      // 1. Auto-cancel expired unconfirmed / scheduled bookings
      const cancelRes = await dbQuery(
        "UPDATE bookings SET status = 'canceled', updated_at = now() WHERE ends_at <= $1 AND status = 'scheduled'",
        [sqlNow]
      );

      // 2. Auto-complete expired active bookings and accumulate runtime hours on their machines
      const completeRes = await dbQuery<{
        id: string;
        machine_id: string;
        runtime_delta: string | number;
      }>(
        `UPDATE bookings
         SET status = 'completed',
             actual_ended_at = COALESCE(actual_ended_at, ends_at),
             updated_at = now()
         WHERE ends_at <= $1 AND status = 'active'
         RETURNING id, machine_id,
           GREATEST(0, EXTRACT(EPOCH FROM (COALESCE(actual_ended_at, ends_at) - COALESCE(actual_started_at, starts_at))) / 3600.0) AS runtime_delta`,
        [sqlNow]
      );

      for (const row of completeRes.rows) {
        const delta = Number(row.runtime_delta || 0);
        if (delta > 0) {
          await dbQuery(
            `UPDATE machines
             SET runtime_hours = runtime_hours + $1,
                 status = CASE WHEN runtime_hours + $1 >= maintenance_threshold_hours THEN 'maintenance_pending' ELSE status END,
                 updated_at = now()
             WHERE id = $2`,
            [delta, row.machine_id]
          );
        }
      }

      // 3. Reset machine status to 'available' if marked in_use but no currently active/scheduled booking
      const releaseRes = await dbQuery(
        `UPDATE machines
         SET status = 'available', updated_at = now()
         WHERE status = 'in_use'
           AND NOT EXISTS (
             SELECT 1 FROM bookings
             WHERE machine_id = machines.id
               AND status IN ('scheduled', 'active')
               AND starts_at <= $1
               AND ends_at > $1
           )`,
        [sqlNow]
      );

      return {
        canceledCount: cancelRes.rowCount ?? 0,
        completedCount: completeRes.rowCount ?? 0,
        releasedMachinesCount: releaseRes.rowCount ?? 0,
      };
    } catch (err) {
      console.error("[cleanupExpiredBookings] Postgres error:", err);
      return { canceledCount: 0, completedCount: 0, releasedMachinesCount: 0 };
    }
  }

  // Fallback for non-postgres / fixture data store (dynamic import avoids circular dependency)
  try {
    const { readAppData, writeAppData } = await import("./store");
    const data = await readAppData();
    let canceledCount = 0;
    let completedCount = 0;
    let hasChanges = false;
    const runtimeDeltas = new Map<string, number>();

    const updatedBookings = data.bookings.map((booking) => {
      const endsTime = new Date(booking.endsAt).getTime();
      if (endsTime <= now.getTime()) {
        if (booking.status === "scheduled") {
          canceledCount++;
          hasChanges = true;
          return { ...booking, status: "canceled" as const };
        }
        if (booking.status === "active") {
          completedCount++;
          hasChanges = true;
          const endedIso = booking.actualEndedAt || booking.endsAt;
          const startedIso = booking.actualStartedAt || booking.startsAt;
          const deltaHours = Math.max(
            0,
            (new Date(endedIso).getTime() - new Date(startedIso).getTime()) / 3600000
          );
          runtimeDeltas.set(booking.machineId, (runtimeDeltas.get(booking.machineId) ?? 0) + deltaHours);
          return {
            ...booking,
            status: "completed" as const,
            actualEndedAt: endedIso,
          };
        }
      }
      return booking;
    });

    const activeMachineIds = new Set(
      updatedBookings
        .filter(
          (b) =>
            (b.status === "scheduled" || b.status === "active") &&
            new Date(b.startsAt) <= now &&
            new Date(b.endsAt) > now
        )
        .map((b) => b.machineId)
    );

    let releasedMachinesCount = 0;
    const updatedMachines = data.machines.map((machine) => {
      const addedRuntime = runtimeDeltas.get(machine.id) ?? 0;
      const nextRuntime = Number((machine.runtimeHours + addedRuntime).toFixed(2));
      const thresholdReached = addedRuntime > 0 && nextRuntime >= machine.maintenanceThresholdHours;
      let nextStatus = machine.status;
      if (thresholdReached) {
        nextStatus = "maintenance_pending";
        hasChanges = true;
      } else if (machine.status === "in_use" && !activeMachineIds.has(machine.id)) {
        releasedMachinesCount++;
        hasChanges = true;
        nextStatus = "available";
      }
      if (addedRuntime > 0 || nextStatus !== machine.status) {
        hasChanges = true;
        return { ...machine, runtimeHours: nextRuntime, status: nextStatus };
      }
      return machine;
    });

    if (hasChanges) {
      await writeAppData({
        ...data,
        bookings: updatedBookings,
        machines: updatedMachines,
      });
    }

    return { canceledCount, completedCount, releasedMachinesCount };
  } catch (err) {
    console.error("[cleanupExpiredBookings] Local store error:", err);
    return { canceledCount: 0, completedCount: 0, releasedMachinesCount: 0 };
  }
}

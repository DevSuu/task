import { prisma } from "../lib/prisma";
import { NotificationEngine } from "../lib/NotificationEngine";

/**
 * Run every minute. Scans for events whose startTime is between 30 and 31 minutes
 * from now, then dispatches an in-app + push reminder to every attendee, the organizer,
 * and (when applicable) the room key person and catering person.
 *
 * The fixed 1-minute window is the deduplication mechanism: an event falls into exactly
 * one minute's window, so each attendee receives the reminder once.
 */
export async function runMeetingReminders() {
  const now = new Date();
  const thirtyMinFromNow = new Date(now.getTime() + 30 * 60_000);
  const thirtyOneMinFromNow = new Date(now.getTime() + 31 * 60_000);

  const upcomingEvents = await prisma.event.findMany({
    where: {
      approvalStatus: "APPROVED",
      startTime: {
        gte: thirtyMinFromNow,
        lt: thirtyOneMinFromNow,
      },
    },
    include: {
      organizer: { select: { id: true } },
      attendees: { select: { id: true } },
      attendeeGroups: { include: { members: { select: { id: true } } } },
      room: {
        include: {
          keyPerson: { select: { id: true } },
          cateringPerson: { select: { id: true } },
        },
      },
    },
  });

  if (upcomingEvents.length === 0) return;

  for (const event of upcomingEvents) {
    const recipientIds = new Set<string>();

    if (event.organizerId) recipientIds.add(event.organizerId);
    event.attendees.forEach((a) => recipientIds.add(a.id));
    event.attendeeGroups.forEach((g) => g.members.forEach((m) => recipientIds.add(m.id)));

    const baseTitle = "📅 Lịch họp sắp tới";
    const baseBody = `Cuộc họp "${event.title}" sẽ bắt đầu sau 30 phút.${event.room?.name ? ` Phòng: ${event.room.name}.` : ""}`;

    for (const userId of recipientIds) {
      try {
        await NotificationEngine.send({
          userId,
          taskId: undefined,
          title: baseTitle,
          body: baseBody,
          type: "MEETING_REMINDER",
        });
      } catch (err) {
        console.error("[Meeting Reminder] notify attendee failed", err);
      }
    }

    // Specialty alerts for room operations.
    if (event.room?.keyPersonId) {
      try {
        await NotificationEngine.send({
          userId: event.room.keyPersonId,
          title: "🔑 Chuẩn bị chìa khoá phòng",
          body: `Vui lòng chuẩn bị chìa khoá cho phòng ${event.room.name}. Cuộc họp "${event.title}" bắt đầu sau 30 phút.`,
          type: "MEETING_ROOM_PREP",
        });
      } catch (err) {
        console.error("[Meeting Reminder] notify keyPerson failed", err);
      }
    }
    if (event.room?.cateringPersonId) {
      try {
        await NotificationEngine.send({
          userId: event.room.cateringPersonId,
          title: "☕ Chuẩn bị tiệc trà",
          body: `Vui lòng chuẩn bị tiệc trà/cà phê cho phòng ${event.room.name}. Cuộc họp "${event.title}" bắt đầu sau 30 phút.`,
          type: "MEETING_ROOM_PREP",
        });
      } catch (err) {
        console.error("[Meeting Reminder] notify cateringPerson failed", err);
      }
    }
  }
}
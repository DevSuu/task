import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { isCurrentAdmin } from "@/lib/authz";
import { NotificationEngine } from "@/lib/NotificationEngine";

/**
 * Free-text announcement for a meeting.
 * Only the organizer (or an Admin) may post. The message is fanned out as a notification
 * to every attendee + group member. We do not persist the message body anywhere besides the
 * notification record itself, so this stays schema-free.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const body = await request.json().catch(() => null);
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!message) {
    return NextResponse.json({ error: "Message is required" }, { status: 400 });
  }
  if (message.length > 1000) {
    return NextResponse.json({ error: "Message is too long" }, { status: 400 });
  }

  const event = await prisma.event.findUnique({
    where: { id },
    include: {
      organizer: { select: { id: true, name: true } },
      attendees: { select: { id: true } },
      attendeeGroups: { include: { members: { select: { id: true } } } },
    },
  });
  if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });

  const isCreator = event.organizerId === session.user.id;
  const isAdmin = await isCurrentAdmin(session.user.id);
  if (!isCreator && !isAdmin) {
    return NextResponse.json({ error: "Only the organizer can post announcements." }, { status: 403 });
  }

  const recipients = new Set<string>();
  event.attendees.forEach((a) => recipients.add(a.id));
  event.attendeeGroups.forEach((g) => g.members.forEach((m) => recipients.add(m.id)));
  recipients.delete(session.user.id);

  const truncated = message.length > 200 ? `${message.slice(0, 200)}...` : message;
  const notifBody = `${event.organizer?.name || "Người tổ chức"} (cuộc họp "${event.title}"): ${truncated}`;

  for (const userId of recipients) {
    NotificationEngine.send({
      userId,
      title: "Thông báo cuộc họp",
      body: notifBody,
      type: "MEETING_ANNOUNCEMENT",
    }).catch((err) => console.error("Announcement notification skipped:", err));
  }

  return NextResponse.json({ success: true, recipients: recipients.size });
}
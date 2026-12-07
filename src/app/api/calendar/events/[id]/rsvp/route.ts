import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id: eventId } = await params;
    const { status } = await request.json(); // ACCEPTED, DECLINED, TENTATIVE

    if (!["ACCEPTED", "DECLINED", "TENTATIVE"].includes(status)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }

    const event = await prisma.event.findUnique({
      where: { id: eventId },
      include: { attendees: true, attendeeGroups: true }
    });

    if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });
    if (event.approvalStatus === "CANCELLED") {
      return NextResponse.json({ error: "Cancelled events do not accept RSVP updates" }, { status: 409 });
    }

    if (event.organizerId === session.user.id) {
      return NextResponse.json({ error: "Organizer attendance is implicit" }, { status: 403 });
    }

    // Check if user is an attendee
    const isAttendee = event.attendees.some(a => a.id === session.user.id);
    let isGroupAttendee = false;
    if (!isAttendee && event.attendeeGroups.length > 0) {
      const currentUser = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { orgUnitId: true },
      });
      isGroupAttendee = Boolean(
        currentUser?.orgUnitId &&
        event.attendeeGroups.some((group) => group.id === currentUser.orgUnitId)
      );
    }
    if (!isAttendee && !isGroupAttendee) {
       return NextResponse.json({ error: "You are not invited to this meeting" }, { status: 403 });
    }

    const rsvp = await prisma.eventRSVP.upsert({
      where: {
        eventId_userId: {
          eventId,
          userId: session.user.id
        }
      },
      update: { status },
      create: {
        eventId,
        userId: session.user.id,
        status
      }
    });

    return NextResponse.json(rsvp);
  } catch (error) {
    console.error("RSVP error:", error);
    return NextResponse.json({ error: "Failed to update RSVP" }, { status: 500 });
  }
}

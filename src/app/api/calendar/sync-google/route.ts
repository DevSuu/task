import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { getToken } from "next-auth/jwt";
import { authOptions } from "@/lib/auth";
import { toGoogleCalendarInput } from "@/lib/calendarSyncPayload";
import { upsertGoogleCalendarEvent } from "@/lib/googleCalendar";

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const authToken = await getToken({ req: request as any, secret: process.env.NEXTAUTH_SECRET });
  if (!authToken?.googleAccessToken && !authToken?.googleRefreshToken) {
    return NextResponse.json({ error: "Google Calendar is not connected" }, { status: 400 });
  }

  try {
    const events = await prisma.event.findMany({
      where: { organizerId: session.user.id },
      include: {
        attendees: { select: { name: true, email: true } },
        attendeeGroups: { include: { members: { select: { name: true, email: true } } } },
        room: { select: { name: true } },
      },
      orderBy: { startTime: "desc" },
      take: 250,
    });

    let synced = 0;
    let failed = 0;
    for (const event of events) {
      const result = await upsertGoogleCalendarEvent(authToken as any, toGoogleCalendarInput(event, session.user.email));
      if (result.synced) synced++;
      else failed++;
    }

    return NextResponse.json({ synced, failed, total: events.length });
  } catch (error) {
    console.error("Google backfill sync error:", error);
    return NextResponse.json({ error: "Failed to sync Google Calendar" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { buildCalendarFeedUrl } from "@/lib/calendarFeed";

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const feedUrl = buildCalendarFeedUrl(new URL(request.url).origin, session.user.id);
  if (!feedUrl) {
    return NextResponse.json({ error: "Calendar feed secret is not configured" }, { status: 503 });
  }

  const googleSubscribeUrl = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(feedUrl)}`;

  return NextResponse.json({
    ics: {
      enabled: true,
      feedUrl,
      googleSubscribeUrl,
    },
    google: {
      oauthEnabled: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
      connected: Boolean(session.googleCalendarConnected),
      mode: "one-way-create",
      connectUrl: "/api/auth/signin/google?callbackUrl=/dashboard/calendar",
      reason: "New meetings are pushed to Google Calendar after Google sign-in consent. Full two-way sync still needs token storage migration.",
    },
  });
}

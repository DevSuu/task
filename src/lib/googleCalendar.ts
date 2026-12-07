type GoogleCalendarEventInput = {
  appEventId: string;
  title: string;
  description?: string | null;
  startTime: Date;
  endTime: Date;
  meetingLink?: string | null;
  location?: string | null;
  attendeeEmails?: string[];
  isCancelled?: boolean;
};

const VIETNAM_TIME_ZONE = "Asia/Ho_Chi_Minh";

async function refreshGoogleAccessToken(refreshToken: string) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  });

  if (!res.ok) return null;
  const data = await res.json();
  return data.access_token as string | undefined;
}

export async function getGoogleAccessToken(tokenSource: {
  googleAccessToken?: unknown;
  googleRefreshToken?: unknown;
  googleExpiresAt?: unknown;
}) {
  let accessToken = typeof tokenSource.googleAccessToken === "string" ? tokenSource.googleAccessToken : "";
  const refreshToken = typeof tokenSource.googleRefreshToken === "string" ? tokenSource.googleRefreshToken : "";
  const expiresAtSec = typeof tokenSource.googleExpiresAt === "number" ? tokenSource.googleExpiresAt : Number(tokenSource.googleExpiresAt || 0);
  const isExpired = expiresAtSec > 0 && expiresAtSec * 1000 <= Date.now() + 60_000;

  if ((!accessToken || isExpired) && refreshToken) {
    const refreshed = await refreshGoogleAccessToken(refreshToken);
    if (refreshed) {
      accessToken = refreshed;
    }
  }
  return accessToken;
}

function toGoogleEventBody(input: GoogleCalendarEventInput) {
  const descriptionParts = [input.description || ""];
  if (input.meetingLink) descriptionParts.push(`Meeting link: ${input.meetingLink}`);

  return {
    summary: input.title,
    description: descriptionParts.filter(Boolean).join("\n\n"),
    location: input.location || input.meetingLink || undefined,
    start: { dateTime: input.startTime.toISOString(), timeZone: VIETNAM_TIME_ZONE },
    end: { dateTime: input.endTime.toISOString(), timeZone: VIETNAM_TIME_ZONE },
    attendees: (input.attendeeEmails || []).map((email) => ({ email })),
    transparency: input.isCancelled ? "transparent" : undefined,
    source: {
      title: "UTT-Smart",
      url: process.env.NEXTAUTH_URL || undefined,
    },
    extendedProperties: {
      private: {
        taskflowEventId: input.appEventId,
      },
    },
  };
}

async function findGoogleCalendarEventId(accessToken: string, appEventId: string) {
  const url = new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events");
  url.searchParams.set("privateExtendedProperty", `taskflowEventId=${appEventId}`);
  url.searchParams.set("maxResults", "1");
  url.searchParams.set("singleEvents", "true");

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return null;

  const data = await res.json();
  return data.items?.[0]?.id as string | undefined;
}

export async function upsertGoogleCalendarEvent(
  tokenSource: { googleAccessToken?: unknown; googleRefreshToken?: unknown },
  input: GoogleCalendarEventInput
) {
  const accessToken = await getGoogleAccessToken(tokenSource);
  if (!accessToken) return { synced: false, reason: "Google Calendar is not connected" };

  const existingId = await findGoogleCalendarEventId(accessToken, input.appEventId);
  const endpoint = existingId
    ? `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(existingId)}?sendUpdates=all`
    : "https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all";

  const res = await fetch(endpoint, {
    method: existingId ? "PATCH" : "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(toGoogleEventBody(input)),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    console.error("Google Calendar sync failed:", res.status, text);
    return { synced: false, reason: "Google Calendar sync failed" };
  }

  const data = await res.json();
  return { synced: true, googleEventId: data.id as string | undefined, action: existingId ? "updated" : "created" };
}

export async function deleteGoogleCalendarEvent(
  tokenSource: { googleAccessToken?: unknown; googleRefreshToken?: unknown },
  appEventId: string
) {
  const accessToken = await getGoogleAccessToken(tokenSource);
  if (!accessToken) return { synced: false, reason: "Google Calendar is not connected" };

  const existingId = await findGoogleCalendarEventId(accessToken, appEventId);
  if (!existingId) return { synced: true, action: "not_found" };

  const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(existingId)}?sendUpdates=all`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok && res.status !== 410 && res.status !== 404) {
    const text = await res.text().catch(() => "");
    console.error("Google Calendar delete failed:", res.status, text);
    return { synced: false, reason: "Google Calendar delete failed" };
  }

  return { synced: true, action: "deleted" };
}

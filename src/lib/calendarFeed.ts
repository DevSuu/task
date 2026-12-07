import crypto from "crypto";

const FEED_VERSION = "v1";

function getSecret() {
  return process.env.CALENDAR_FEED_SECRET || process.env.NEXTAUTH_SECRET || "";
}

export function signCalendarFeedUser(userId: string) {
  const secret = getSecret();
  if (!secret) return null;

  return crypto
    .createHmac("sha256", secret)
    .update(`${FEED_VERSION}:${userId}`)
    .digest("hex");
}

export function verifyCalendarFeedUser(userId: string, token: string | null) {
  if (!token) return false;

  const expected = signCalendarFeedUser(userId);
  if (!expected) return false;

  const expectedBuffer = Buffer.from(expected, "hex");
  const tokenBuffer = Buffer.from(token, "hex");
  if (expectedBuffer.length !== tokenBuffer.length) return false;

  return crypto.timingSafeEqual(expectedBuffer, tokenBuffer);
}

export function buildCalendarFeedUrl(origin: string, userId: string) {
  const token = signCalendarFeedUser(userId);
  if (!token) return null;

  return `${origin}/api/calendar/ics?userId=${encodeURIComponent(userId)}&token=${encodeURIComponent(token)}`;
}

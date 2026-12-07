import { NextResponse } from "next/server";

export function verifyCsrf(request: Request) {
  if (process.env.NODE_ENV !== "production") {
    return null;
  }

  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  let requestOrigin: string | null = origin;
  if (!requestOrigin && referer) {
    try {
      requestOrigin = new URL(referer).origin;
    } catch {
      requestOrigin = null;
    }
  }

  if (requestOrigin) {
    try {
      const requestOriginUrl = new URL(requestOrigin);
      const forwardedHost = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
      if (forwardedHost && requestOriginUrl.host === forwardedHost) {
        return null;
      }

      if (
        requestOriginUrl.hostname.endsWith(".i4t.pro.vn") ||
        requestOriginUrl.hostname === "i4t.pro.vn"
      ) {
        return null;
      }
    } catch {
      // Ignore URL parsing errors
    }
  }

  const appBaseUrl = process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL;

  if (!appBaseUrl) {
    return NextResponse.json({ error: "APP_BASE_URL is required in production." }, { status: 500 });
  }

  let allowedOrigin: string;
  try {
    allowedOrigin = new URL(appBaseUrl).origin;
  } catch {
    return NextResponse.json({ error: "Invalid APP_BASE_URL configuration." }, { status: 500 });
  }

  if (requestOrigin !== allowedOrigin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  return null;
}

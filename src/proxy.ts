import { decode } from "next-auth/jwt";
import { withAuth } from "next-auth/middleware";
import { NextFetchEvent, NextRequest, NextResponse } from "next/server";

export default async function middleware(req: NextRequest, event: NextFetchEvent) {
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "";
  const isQrDomain = host.startsWith("qr.") || host.includes("qr.i4t.pro.vn");

  if (isQrDomain && (req.nextUrl.pathname === "/" || req.nextUrl.pathname === "" || req.nextUrl.pathname === "/dashboard")) {
    return NextResponse.redirect(new URL("/hub", req.url));
  }

  if (req.nextUrl.pathname.startsWith("/uploads/")) {
    return new NextResponse(null, { status: 404 });
  }

  const bearerHeader = req.headers.get("authorization") || "";
  const bearerToken = bearerHeader.startsWith("Bearer ") ? bearerHeader.slice(7).trim() : "";

  // Native/mobile API clients authenticate with a Bearer JWT. When that token is missing,
  // expired or invalid, answer with a JSON 401 instead of redirecting to the HTML /login page,
  // so the iOS app can show "session expired" rather than a JSON decoding error.
  if (bearerHeader.startsWith("Bearer ") && req.nextUrl.pathname.startsWith("/api/")) {
    let bearerValid = false;
    if (bearerToken && process.env.NEXTAUTH_SECRET) {
      try {
        const decoded = await decode({ token: bearerToken, secret: process.env.NEXTAUTH_SECRET });
        bearerValid = Boolean(decoded);
      } catch {
        bearerValid = false;
      }
    }
    if (!bearerValid) {
      return NextResponse.json(
        { error: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." },
        { status: 401 },
      );
    }
  }

  const hasSecureToken = req.cookies.has("__Secure-next-auth.session-token");
  const cookieName = hasSecureToken ? "__Secure-next-auth.session-token" : "next-auth.session-token";

  const authMiddleware = withAuth(
    function middleware(authedReq) {
      if (bearerToken) {
        const requestHeaders = new Headers(authedReq.headers);
        const rawCookie = requestHeaders.get("cookie") || "";
        const filteredCookie = rawCookie
          .split(";")
          .map((part) => part.trim())
          .filter(
            (part) =>
              part.length > 0 &&
              !part.startsWith("next-auth.session-token=") &&
              !part.startsWith("__Secure-next-auth.session-token="),
          )
          .join("; ");
        const authCookies = `__Secure-next-auth.session-token=${bearerToken}; next-auth.session-token=${bearerToken}`;
        requestHeaders.set("cookie", filteredCookie ? `${filteredCookie}; ${authCookies}` : authCookies);
        return NextResponse.next({
          request: {
            headers: requestHeaders,
          },
        });
      }
      return NextResponse.next();
    },
    {
      callbacks: {
        authorized: async ({ req: authReq, token }) => {
          const path = authReq.nextUrl.pathname;
          if (
            path.startsWith("/api/orgs") ||
            path.startsWith("/utt-logo") ||
            path.startsWith("/logo-") ||
            path.startsWith("/icon-") ||
            path.endsWith(".png") ||
            path.endsWith(".svg") ||
            path.endsWith(".ico") ||
            path.endsWith(".jpg") ||
            path.endsWith(".jpeg") ||
            path.endsWith(".webp")
          ) {
            return true;
          }
          if (token) return true;
          if (bearerToken && process.env.NEXTAUTH_SECRET) {
            try {
              const decoded = await decode({
                token: bearerToken,
                secret: process.env.NEXTAUTH_SECRET,
              });
              return Boolean(decoded);
            } catch {
              return false;
            }
          }
          return false;
        },
      },
      cookies: {
        sessionToken: {
          name: cookieName,
        },
      },
      pages: {
        signIn: "/login",
      },
    }
  );

  return authMiddleware(req as any, event);
}

export const config = {
  matcher: [
    "/((?!login|register|forgot-password|reset-password|mobile-preview|_next/static|_next/image|favicon.ico|api/auth|api/mobile/auth|api/calendar/ics|manifest.json|sw.js|apple-touch-icon.png|equipment-images/.*|utt-logo.*|logo-.*|icon-.*|.*\\.svg|.*\\.ico|.*\\.png|.*\\.jpg|.*\\.jpeg|.*\\.webp).*)",
  ],
};
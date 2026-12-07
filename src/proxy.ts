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

  const hasSecureToken = req.cookies.has("__Secure-next-auth.session-token");
  const cookieName = hasSecureToken ? "__Secure-next-auth.session-token" : "next-auth.session-token";

  const authMiddleware = withAuth(
    function middleware() {
      return NextResponse.next();
    },
    {
      callbacks: {
        authorized: ({ req, token }) => {
          const path = req.nextUrl.pathname;
          if (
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
          return !!token;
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
    "/((?!login|register|forgot-password|reset-password|_next/static|_next/image|favicon.ico|api/auth|api/orgs|api/calendar/ics|manifest.json|sw.js|apple-touch-icon.png|equipment-images/.*|utt-logo.*|logo-.*|icon-.*|.*\\.svg|.*\\.ico|.*\\.png|.*\\.jpg|.*\\.jpeg|.*\\.webp).*)",
  ],
};
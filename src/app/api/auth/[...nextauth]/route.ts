import NextAuth, { NextAuthOptions } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest } from "next/server";

function getDynamicAuthOptions(req: NextRequest): NextAuthOptions {
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "";
  const isI4tDomain = host.endsWith("i4t.pro.vn") || host === "i4t.pro.vn";

  if (isI4tDomain) {
    return {
      ...authOptions,
      useSecureCookies: true,
      cookies: {
        sessionToken: {
          name: "__Secure-next-auth.session-token",
          options: {
            httpOnly: true,
            sameSite: "lax",
            path: "/",
            secure: true,
            domain: ".i4t.pro.vn",
          },
        },
      },
    };
  }

  return authOptions;
}

const handler = async (req: NextRequest, ctx: any) => {
  return NextAuth(req, ctx, getDynamicAuthOptions(req));
};

export { handler as GET, handler as POST };

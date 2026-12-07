import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import { prisma } from "./prisma";
import bcrypt from "bcryptjs";

export const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET,
  providers: [
    ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? [
          GoogleProvider({
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            authorization: {
              params: {
                scope: "openid email profile https://www.googleapis.com/auth/calendar.events",
                access_type: "offline",
                prompt: "consent",
              },
            },
          }),
        ]
      : []),
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email", placeholder: "m@example.com" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null;
        }
        
        const cleanEmail = credentials.email.trim().toLowerCase();

         const user = await prisma.user.findUnique({
          where: {
            email: cleanEmail,
          },
        });

        if (!user || user.disabled) {
          console.log("[Auth] User not found or disabled:", cleanEmail);
          return null;
        }
        if (!user.password) {
          console.log("[Auth] User has no password set (OAuth only?).", cleanEmail);
          return null;
        }

        const isPasswordValid = await bcrypt.compare(
          credentials.password,
          user.password
        );

        if (!isPasswordValid) {
          return null;
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          pvcRole: user.pvcRole,
        };
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider === "google") {
        if (!user.email) return false;
        const dbUser = await prisma.user.findUnique({
          where: { email: user.email.toLowerCase() },
          select: { id: true, disabled: true },
        });
        if (!dbUser || dbUser.disabled) {
          return false;
        }
      }
      return true;
    },
    async jwt({ token, user, account }) {
      if (user) {
        if (account?.provider === "google" && user.email) {
          const dbUser = await prisma.user.findUnique({
            where: { email: user.email.toLowerCase() },
            select: {
              id: true,
              role: true,
              pvcRole: true,
              disabled: true,
              orgUnit: { select: { level: true } },
              managedUnits: { select: { id: true } },
              leaderships: { where: { canApprove: true }, select: { id: true } },
            },
          });
          if (dbUser && !dbUser.disabled) {
            token.role = dbUser.role;
            token.id = dbUser.id;
            token.pvcRole = dbUser.pvcRole;
            token.orgUnitLevel = dbUser.orgUnit?.level ?? null;
            token.managesPvcApprovalUnit = dbUser.managedUnits.length > 0 || dbUser.leaderships.length > 0 || dbUser.role === "Leader";
          }
        } else {
          const dbUser = await prisma.user.findUnique({
            where: { id: user.id },
            select: {
              role: true,
              pvcRole: true,
              orgUnit: { select: { level: true } },
              managedUnits: { select: { id: true } },
              leaderships: { where: { canApprove: true }, select: { id: true } },
            },
          });
          token.role = dbUser?.role || user.role;
          token.id = user.id;
          token.pvcRole = dbUser?.pvcRole ?? user.pvcRole;
          token.orgUnitLevel = dbUser?.orgUnit?.level ?? null;
          token.managesPvcApprovalUnit = Boolean(dbUser?.managedUnits.length || dbUser?.leaderships.length) || dbUser?.role === "Leader";
        }
      }
      if (account?.provider === "google") {
        token.googleAccessToken = account.access_token;
        token.googleRefreshToken = account.refresh_token || token.googleRefreshToken;
        token.googleExpiresAt = account.expires_at;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.role = token.role as string;
        session.user.id = token.id as string;
        session.user.pvcRole = token.pvcRole as string | null | undefined;
        session.user.orgUnitLevel = token.orgUnitLevel as number | null | undefined;
        session.user.managesPvcApprovalUnit = Boolean(token.managesPvcApprovalUnit);
      }
      session.googleCalendarConnected = Boolean(token.googleAccessToken || token.googleRefreshToken);
      return session;
    },
    async redirect({ url, baseUrl }) {
      if (url.startsWith("/")) return url;
      try {
        const parsed = new URL(url);
        if (parsed.origin === new URL(baseUrl).origin) {
          return url;
        }
        if (parsed.hostname.endsWith(".i4t.pro.vn") || parsed.hostname === "i4t.pro.vn") {
          return url;
        }
      } catch {}
      return baseUrl;
    },
  },
  session: {
    strategy: "jwt",
  },
  pages: {
    signIn: "/login",
  },
};

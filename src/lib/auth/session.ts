import { getServerSession } from "next-auth/next";
import { decode } from "next-auth/jwt";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { Profile, UserRole } from "@/lib/types";

export async function getCurrentUser(request?: Request): Promise<Profile | null> {
  const session = await getServerSession(authOptions);
  let resolvedEmail = session?.user?.email?.toLowerCase() ?? null;

  if (!resolvedEmail && request) {
    const authHeader = request.headers.get("authorization") || "";
    if (authHeader.startsWith("Bearer ") && process.env.NEXTAUTH_SECRET) {
      const bearerToken = authHeader.slice(7).trim();
      if (bearerToken) {
        try {
          const decoded = await decode({
            token: bearerToken,
            secret: process.env.NEXTAUTH_SECRET,
          });
          if (typeof decoded?.email === "string" && decoded.email) {
            resolvedEmail = decoded.email.toLowerCase();
          }
        } catch {
          resolvedEmail = null;
        }
      }
    }
  }

  if (!resolvedEmail) {
    // Local dev fixture fallback (only when explicitly enabled via ALLOW_FIXTURE_AUTH="true")
    if (process.env.NODE_ENV !== "production" && process.env.ALLOW_FIXTURE_AUTH === "true") {
      const firstUser = await prisma.user.findFirst({
        where: { role: "Admin", disabled: false },
        include: { orgUnit: true }
      }) || await prisma.user.findFirst({
        where: { disabled: false },
        include: { orgUnit: true }
      });

      if (firstUser) {
        let firstResolvedRole: UserRole = "admin";
        const firstMainRole = firstUser.role?.toLowerCase();
        if (firstMainRole === "admin") {
          firstResolvedRole = "admin";
        } else if (firstMainRole === "leader") {
          firstResolvedRole = "leader";
        } else if (firstMainRole === "student") {
          firstResolvedRole = "student";
        } else if (firstMainRole === "employee") {
          const isTech = await prisma.machine.findFirst({ where: { leadTechnicianId: firstUser.id } });
          const isSafety = await prisma.machine.findFirst({ where: { safetyOfficerId: firstUser.id } });
          if (isTech) {
            firstResolvedRole = "lead_technician";
          } else if (isSafety) {
            firstResolvedRole = "safety_officer";
          } else if (firstUser.equipHubRole) {
            firstResolvedRole = firstUser.equipHubRole as UserRole;
          } else {
            firstResolvedRole = "lecturer";
          }
        } else {
          firstResolvedRole = (firstUser.equipHubRole as UserRole) || "student";
        }

        return {
          id: firstUser.id,
          fullName: firstUser.name || "Admin Fixture",
          email: firstUser.email || "admin@fixture.local",
          phone: firstUser.phone || undefined,
          role: firstResolvedRole,
          department: firstUser.orgUnit?.name || "General Department",
          orgUnitId: firstUser.orgUnitId || undefined,
          advisorId: firstUser.advisorId || undefined
        };
      }
    }
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { email: resolvedEmail },
    include: { orgUnit: true }
  });

  if (!user || user.disabled) {
    return null;
  }

  let resolvedRole: UserRole = "student";
  const mainRole = user.role?.toLowerCase();

  if (mainRole === "admin") {
    resolvedRole = "admin";
  } else if (mainRole === "leader") {
    resolvedRole = "leader";
  } else if (mainRole === "student") {
    resolvedRole = "student";
  } else if (mainRole === "employee") {
    const isTech = await prisma.machine.findFirst({ where: { leadTechnicianId: user.id } });
    const isSafety = await prisma.machine.findFirst({ where: { safetyOfficerId: user.id } });
    if (isTech) {
      resolvedRole = "lead_technician";
    } else if (isSafety) {
      resolvedRole = "safety_officer";
    } else if (user.equipHubRole) {
      resolvedRole = user.equipHubRole as UserRole;
    } else {
      resolvedRole = "lecturer";
    }
  } else {
    resolvedRole = (user.equipHubRole as UserRole) || "student";
  }

  return {
    id: user.id,
    fullName: user.name || "Default User",
    email: user.email || "",
    phone: user.phone || undefined,
    role: resolvedRole,
    department: user.orgUnit?.name || "General Department",
    orgUnitId: user.orgUnitId || undefined,
    advisorId: user.advisorId || undefined
  };
}

export async function requireCurrentUser(request?: Request) {
  const user = await getCurrentUser(request);

  if (!user) {
    throw new AuthError("Authentication required.", 401);
  }

  return user;
}

export async function requireRole(request: Request, roles: UserRole[]) {
  const user = await requireCurrentUser(request);

  if (!roles.includes(user.role)) {
    throw new AuthError("Insufficient permissions.", 403);
  }

  return user;
}

export class AuthError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}


import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getEffectiveRole, getMentionableOrgUnitIds, isAdmin } from "@/lib/authz";

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const scope = new URL(request.url).searchParams.get("scope");

    // Build a visibility filter so mention/assignee directories no longer expose every user in the org.
    // Admins see everyone; non-admins see members of org units they may mention into, plus themselves.
    const visibilityWhere = isAdmin(session.user)
      ? {}
      : await (async () => {
          const visibleOrgIds = await getMentionableOrgUnitIds(session.user.id);
          if (visibleOrgIds.length === 0) {
            return { id: session.user.id };
          }
          return {
            OR: [
              { id: session.user.id },
              { orgUnitId: { in: visibleOrgIds } },
            ],
          };
        })();

    if (scope === "mention") {
      const users = await prisma.user.findMany({
        where: visibilityWhere,
        select: {
          id: true,
          name: true,
        },
        orderBy: { name: "asc" },
      });
      return NextResponse.json(users);
    }

    if (scope === "assignee") {
      const users = await prisma.user.findMany({
        where: visibilityWhere,
        select: {
          id: true,
          name: true,
          orgUnit: {
            select: {
              id: true,
              name: true,
              level: true,
              parent: { select: { name: true } },
            },
          },
        },
        orderBy: { name: "asc" },
      });
      return NextResponse.json(users);
    }

    const usersRaw = await prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        orgUnitId: true,
        orgUnit: { select: { id: true, name: true, level: true, managerId: true, parent: { select: { name: true } } } },
        tasksAssigned: {
          where: { status: { not: "Done" } },
          select: { estimatedHours: true }
        }
      },
    });

    const __isAdminEffective = isAdmin(session.user) || (await getEffectiveRole(session.user.id, session.user.role)) === "Admin";
    const users = usersRaw.map(u => ({
         ...u,
         email: __isAdminEffective ? u.email : "HIDDEN_FOR_SECURITY"
    }));

    return NextResponse.json(users);
  } catch (error) {
    console.error("GET users error:", error);
    return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 });
  }
}

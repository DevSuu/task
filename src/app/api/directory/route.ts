import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getMentionableOrgUnitIds } from "@/lib/authz";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const members = await prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        orgUnit: { select: { id: true, name: true, parent: { select: { id: true, name: true } } } }
      },
      orderBy: { name: 'asc' }
    });

    const visibleOrgIds = await getMentionableOrgUnitIds(session.user.id);
    const orgs = visibleOrgIds.length > 0
      ? await prisma.orgUnit.findMany({
          where: { id: { in: visibleOrgIds } },
          select: { id: true, name: true, level: true, parentId: true, parent: { select: { id: true, name: true } } }
        })
      : [];

    return NextResponse.json({ members, orgs });
  } catch (error) {
    console.error("Directory API Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

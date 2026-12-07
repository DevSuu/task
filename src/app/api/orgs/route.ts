import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getMentionableOrgUnitIds , isCurrentAdmin } from "@/lib/authz";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const scope = url.searchParams.get("scope");
    const session = await getServerSession(authOptions);

    if (scope === "mention") {
      if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const visibleIds = await getMentionableOrgUnitIds(session.user.id);
      const orgUnits = visibleIds.length > 0
        ? await prisma.orgUnit.findMany({
            where: { id: { in: visibleIds } },
            orderBy: [
              { level: 'asc' },
              { name: 'asc' }
            ],
            select: {
              id: true,
              name: true,
              level: true,
              parent: { select: { id: true, name: true } },
            }
          })
        : [];
      return NextResponse.json(orgUnits);
    }

    if (!session) {
      const publicOrgUnits = await prisma.orgUnit.findMany({
        where: { level: { in: [2, 3] } },
        orderBy: [
          { level: 'asc' },
          { name: 'asc' }
        ],
        select: {
          id: true,
          name: true,
          level: true,
          parentId: true,
          parent: { select: { name: true } },
        }
      });
      return NextResponse.json(publicOrgUnits);
    }

    const orgUnits = await prisma.orgUnit.findMany({
      orderBy: [
        { level: 'asc' },
        { name: 'asc' }
      ],
      include: {
        children: true,
        parent: { select: { name: true } },
        members: { select: { id: true, name: true } }
      }
    });
    return NextResponse.json(orgUnits);
  } catch (error) {
    console.error("OrgUnit GET Error:", error);
    return NextResponse.json({ error: "Failed to fetch organizational layout" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const session = await getServerSession(authOptions);
  
  // Hard Firewall
  if (!session || !(await isCurrentAdmin(session.user.id))) {
    return NextResponse.json({ error: "Forbidden. Structural modifications require Administrator privileges." }, { status: 403 });
  }

  try {
    const { id, newName } = await request.json();

    if (!id || !newName || newName.trim().length === 0) {
      return NextResponse.json({ error: "Invalid structural unit ID or name format." }, { status: 400 });
    }

    // Direct Database Overwrite
    const updatedUnit = await prisma.orgUnit.update({
      where: { id },
      data: { name: newName.trim() }
    });

    return NextResponse.json({ success: true, updatedUnit });
  } catch (error: any) {
    console.error("OrgUnit PATCH Error:", error);
    if (error.code === 'P2002') {
       return NextResponse.json({ error: "Another unit already possesses this exact designation." }, { status: 409 });
    }
    return NextResponse.json({ error: "Failed to recalculate structural hierarchy." }, { status: 500 });
  }
}
export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session || !(await isCurrentAdmin(session.user.id))) {
    return NextResponse.json({ error: "Forbidden. Only Admins can modify typography." }, { status: 403 });
  }

  try {
    const { name, level, parentId } = await request.json();
    if (!name || !level) return NextResponse.json({ error: "Invalid Unit details" }, { status: 400 });

    const newUnit = await prisma.orgUnit.create({
      data: {
        name: name.trim(),
        level: Number(level),
        parentId: parentId || null
      }
    });

    return NextResponse.json({ success: true, unit: newUnit });
  } catch (err: any) {
    if (err.code === 'P2002') return NextResponse.json({ error: "Name exists" }, { status: 409 });
    return NextResponse.json({ error: "Creation failed" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session || !(await isCurrentAdmin(session.user.id))) {
    return NextResponse.json({ error: "Forbidden. Only Admins can destroy elements." }, { status: 403 });
  }

  try {
    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    if (!id) return NextResponse.json({ error: "Missing ID" }, { status: 400 });

    await prisma.orgUnit.delete({
      where: { id }
    });

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("OrgUnit DELETE Error:", err);
    return NextResponse.json({ error: "Destruction failed. Check cascading dependencies." }, { status: 500 });
  }
}

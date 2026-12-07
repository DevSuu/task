import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/authz";

function cleanText(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session || !isAdmin(session.user)) {
    return NextResponse.json({ error: "Admin only" }, { status: 403 });
  }

  try {
    const { id: orgUnitId } = await params;
    const body = await request.json();
    const userId = typeof body.userId === "string" ? body.userId : "";
    if (!userId) return NextResponse.json({ error: "Missing user" }, { status: 400 });

    const [orgUnit, user] = await Promise.all([
      prisma.orgUnit.findUnique({ where: { id: orgUnitId }, select: { id: true } }),
      prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true } }),
    ]);
    if (!orgUnit || !user) return NextResponse.json({ error: "Unit or user not found" }, { status: 404 });
    if (user.role !== "Leader") {
      return NextResponse.json({ error: "Only Leader users can be assigned to unit leadership" }, { status: 400 });
    }

    const leader = await prisma.orgUnitLeader.upsert({
      where: { userId_orgUnitId: { userId, orgUnitId } },
      update: {
        title: cleanText(body.title),
        scope: cleanText(body.scope),
        isPrimary: Boolean(body.isPrimary),
        canApprove: body.canApprove !== false,
      },
      create: {
        userId,
        orgUnitId,
        title: cleanText(body.title),
        scope: cleanText(body.scope),
        isPrimary: Boolean(body.isPrimary),
        canApprove: body.canApprove !== false,
      },
      select: { id: true },
    });

    return NextResponse.json({ success: true, leader });
  } catch (error) {
    console.error("Org leader POST error:", error);
    return NextResponse.json({ error: "Failed to save leadership" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session || !isAdmin(session.user)) {
    return NextResponse.json({ error: "Admin only" }, { status: 403 });
  }

  try {
    await params;
    const url = new URL(request.url);
    const leaderId = url.searchParams.get("leaderId");
    if (!leaderId) return NextResponse.json({ error: "Missing leaderId" }, { status: 400 });

    await prisma.orgUnitLeader.delete({ where: { id: leaderId } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Org leader DELETE error:", error);
    return NextResponse.json({ error: "Failed to remove leadership" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { isAdmin } from "@/lib/authz";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  
  if (!session || !isAdmin(session.user)) {
    return NextResponse.json({ error: "Unauthorized. Admin only." }, { status: 403 });
  }

  try {
    const { id } = await params;
    const body = await request.json();
    const { name, role, orgUnitId } = body;
    const normalizedOrgUnitId = orgUnitId === "" ? null : orgUnitId;
    const normalizedName = typeof name === "string" ? name.trim() : undefined;
    const existingUser = await prisma.user.findUnique({
      where: { id },
      select: { role: true, orgUnitId: true },
    });
    if (!existingUser) return NextResponse.json({ error: "Not found" }, { status: 404 });

    if (name !== undefined && !normalizedName) {
      return NextResponse.json({ error: "Name cannot be empty" }, { status: 400 });
    }

    const normalizedRole = role === "Admin" && isAdmin(session.user)
      ? "Admin"
      : role === "Leader"
        ? "Leader"
        : role === "Student"
          ? "Student"
          : role === undefined
            ? undefined
            : "Employee";

    const targetRole = normalizedRole ?? existingUser.role;
    const targetOrgUnitId = orgUnitId !== undefined ? normalizedOrgUnitId : existingUser.orgUnitId;

    if (targetRole === "Student" && targetOrgUnitId) {
      return NextResponse.json({ error: "Student users should not be assigned to an organization unit" }, { status: 400 });
    }
    if ((targetRole === "Employee" || targetRole === "Leader") && targetOrgUnitId === null) {
      return NextResponse.json({ error: "Organization unit is required for Employee/Leader users" }, { status: 400 });
    }
    if (targetOrgUnitId) {
      const targetOrgUnit = await prisma.orgUnit.findUnique({
        where: { id: targetOrgUnitId },
        select: { level: true },
      });
      if (!targetOrgUnit) return NextResponse.json({ error: "Organization unit not found" }, { status: 400 });
      if (targetRole === "Employee" && targetOrgUnit.level !== 2 && targetOrgUnit.level !== 3) {
        return NextResponse.json({ error: "Employee users must be assigned to a Level 2 or Level 3 unit" }, { status: 400 });
      }
    }

    const taskData: Prisma.UserUpdateInput = {
      ...(name !== undefined && {
        name: normalizedName,
      }),
      ...(role !== undefined && {
        role: normalizedRole,
      }),
      ...(orgUnitId !== undefined && { orgUnitId: normalizedOrgUnitId }),
    };

    const updatedUser = await prisma.user.update({
      where: { id },
      data: taskData,
    });

    return NextResponse.json({ success: true, user: { id: updatedUser.id, role: updatedUser.role, orgUnitId: updatedUser.orgUnitId } });
  } catch (error) {
    console.error("User PATCH API Error:", error);
    return NextResponse.json({ error: "Failed to update member" }, { status: 500 });
  }
}

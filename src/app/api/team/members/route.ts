import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import bcrypt from "bcryptjs";
import { isAdmin } from "@/lib/authz";

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  
  if (!session || !isAdmin(session.user)) {
    return NextResponse.json({ error: "Unauthorized. Admin only." }, { status: 403 });
  }

  try {
    const { name, email, password, orgUnitId, role } = await request.json();

    if (!name || !email || !password) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const normalizedRole = role === "Admin" && isAdmin(session.user)
      ? "Admin"
      : role === "Leader"
        ? "Leader"
        : role === "Student"
          ? "Student"
          : "Employee";

    if (!["Admin", "Student"].includes(normalizedRole) && !orgUnitId) {
      return NextResponse.json({ error: "Organization unit is required for Employee/Leader users" }, { status: 400 });
    }
    if (normalizedRole === "Student" && orgUnitId) {
      return NextResponse.json({ error: "Student users should not be assigned to an organization unit" }, { status: 400 });
    }
    if (orgUnitId) {
      const orgUnit = await prisma.orgUnit.findUnique({
        where: { id: orgUnitId },
        select: { level: true },
      });
      if (!orgUnit) return NextResponse.json({ error: "Organization unit not found" }, { status: 400 });
      if (normalizedRole === "Employee" && orgUnit.level !== 2 && orgUnit.level !== 3) {
        return NextResponse.json({ error: "Employee users must be assigned to a Level 2 or Level 3 unit" }, { status: 400 });
      }
    }

    const existingUser = await prisma.user.findUnique({
      where: { email }
    });

    if (existingUser) {
      return NextResponse.json({ error: "Email already exists" }, { status: 409 });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = await prisma.user.create({
      data: {
        name,
        email,
        password: hashedPassword,
        role: normalizedRole,
        orgUnitId: orgUnitId || null
      }
    });

    return NextResponse.json({ success: true, user: { id: newUser.id, name: newUser.name } });
  } catch (error) {
    console.error("Team API Error:", error);
    return NextResponse.json({ error: "Failed to add member" }, { status: 500 });
  }
}

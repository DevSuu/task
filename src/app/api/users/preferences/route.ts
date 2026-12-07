import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        pvcRole: true,
        emailEnabled: true,
        pushEnabled: true,
        dailyBriefingEnabled: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json({
      ...user,
      weeklyBriefingEnabled: user.dailyBriefingEnabled,
    });
  } catch (error) {
    console.error("GET /api/users/preferences Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { emailEnabled, pushEnabled, weeklyBriefingEnabled, dailyBriefingEnabled } = await req.json();

    const data: Record<string, boolean> = {};
    if (typeof emailEnabled === "boolean") {
      data.emailEnabled = emailEnabled;
    }
    if (typeof pushEnabled === "boolean") {
      data.pushEnabled = pushEnabled;
    }
    if (typeof weeklyBriefingEnabled === "boolean") {
      data.dailyBriefingEnabled = weeklyBriefingEnabled;
    } else if (typeof dailyBriefingEnabled === "boolean") {
      data.dailyBriefingEnabled = dailyBriefingEnabled;
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "No fields provided to update" }, { status: 400 });
    }

    const updatedUser = await prisma.user.update({
      where: { id: session.user.id },
      data,
      select: {
        id: true,
        emailEnabled: true,
        pushEnabled: true,
        dailyBriefingEnabled: true,
      },
    });

    return NextResponse.json({
      ...updatedUser,
      weeklyBriefingEnabled: updatedUser.dailyBriefingEnabled,
    });
  } catch (error) {
    console.error("PATCH /api/users/preferences Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const userId = session.user.id;

    // For simplicity, we show tasks created by the user or assigned to them that are trashed
    // In a more complex setup, we'd use similar logic to TaskService
    const tasks = await prisma.task.findMany({
      where: {
        deletedAt: { not: null },
        OR: [
          { creatorId: userId },
          { assignees: { some: { id: userId } } }
        ]
      },
      include: {
        creator: { select: { name: true } },
        assignees: { select: { id: true, name: true } }
      },
      orderBy: { deletedAt: "desc" }
    });

    return NextResponse.json(tasks);
  } catch (error) {
    console.error("GET trash tasks error:", error);
    return NextResponse.json({ error: "Failed to fetch trashed tasks" }, { status: 500 });
  }
}

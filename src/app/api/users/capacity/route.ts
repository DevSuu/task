import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { userIds } = await request.json();
    if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
        return NextResponse.json({ overload: false, message: [] });
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const users = await prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, name: true }
    });

    const overloadedUsers: any[] = [];

    // Calculate Capacity Matrix
    // Target threshold: 40 hours standard weekly, throw warning over 35 Active Hours
    const CAPACITY_THRESHOLD_HOURS = 35;

    for (const u of users) {
        // Find all active Kanban assignments
        const activeTasks = await prisma.task.findMany({
            where: {
                status: { not: "Done" },
                assignees: { some: { id: u.id } }
            },
            select: { estimatedHours: true }
        });

        const sumTaskHours = activeTasks.reduce((acc, t) => acc + (t.estimatedHours || 5), 0); // fallback 5 hours if null

        // Find strictly upcoming 7 day reservation events
        const weekOut = new Date(today);
        weekOut.setDate(weekOut.getDate() + 7);

        const events = await prisma.event.findMany({
            where: {
                startTime: { gte: today, lte: weekOut },
                OR: [
                    { organizerId: u.id },
                    { attendees: { some: { id: u.id } } }
                ]
            },
            select: { startTime: true, endTime: true }
        });

        let sumEventTimeHours = 0;
        for (const e of events) {
            const ms = new Date(e.endTime).getTime() - new Date(e.startTime).getTime();
            sumEventTimeHours += (ms / (1000 * 60 * 60));
        }

        const totalLoad = sumTaskHours + sumEventTimeHours;

        if (totalLoad >= CAPACITY_THRESHOLD_HOURS) {
            overloadedUsers.push({
                id: u.id,
                name: u.name,
                currentLoad: totalLoad.toFixed(1)
            });
        }
    }

    return NextResponse.json({
        overload: overloadedUsers.length > 0,
        warnings: overloadedUsers
    });
  } catch (error) {
    console.error("POST Capacity Error:", error);
    return NextResponse.json({ error: "Failed to process structural capacity matrix" }, { status: 500 });
  }
}

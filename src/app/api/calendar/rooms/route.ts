import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { isCurrentAdmin } from "@/lib/authz";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const rooms = await prisma.room.findMany({
      orderBy: { name: 'asc' },
      include: {
        keyPerson: { select: { id: true, name: true, email: true } },
        cateringPerson: { select: { id: true, name: true, email: true } },
        itPerson: { select: { id: true, name: true, email: true } },
        approver: { select: { id: true, name: true, email: true } }
      }
    });
    return NextResponse.json(rooms);
  } catch (error) {
    console.error("GET /api/calendar/rooms Error:", error);
    return NextResponse.json({ error: "Failed to fetch rooms" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { startTime, endTime, participantCount, selectedRoomId } = body;

    // If startTime is missing, treat as Admin Room Creation
    if (!startTime) {
      if (!(await isCurrentAdmin(session.user.id))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }

      const { name, capacity, keyPersonId, cateringPersonId, itPersonId, approverId } = body;
      if (!name || capacity === undefined) {
        return NextResponse.json({ error: "Name and capacity are required" }, { status: 400 });
      }

      const newRoom = await prisma.room.create({
        data: {
          name,
          capacity: parseInt(capacity, 10),
          keyPersonId: keyPersonId || null,
          cateringPersonId: cateringPersonId || null,
          itPersonId: itPersonId || null,
          approverId: approverId || null
        },
        include: {
          keyPerson: { select: { id: true, name: true, email: true } },
          cateringPerson: { select: { id: true, name: true, email: true } },
          itPerson: { select: { id: true, name: true, email: true } },
          approver: { select: { id: true, name: true, email: true } }
        }
      });

      return NextResponse.json(newRoom, { status: 201 });
    }

    if (!startTime || !endTime || !participantCount) {
      return NextResponse.json({ error: "Missing required fields for suggestion" }, { status: 400 });
    }

    const start = new Date(startTime);
    const end = new Date(endTime);

    const conflictingEvents = await prisma.event.findMany({
      where: {
        roomId: { not: null },
        approvalStatus: "APPROVED",
        AND: [
          { startTime: { lt: end } },
          { endTime: { gt: start } }
        ]
      },
      include: { 
        room: true,
        _count: { select: { attendees: true } }
      }
    });

    const occupiedRoomIds = conflictingEvents.map((e: any) => e.roomId).filter(Boolean) as string[];

    const allFreeRooms = await prisma.room.findMany({
      where: {
        id: { notIn: occupiedRoomIds }
      },
      orderBy: { capacity: 'asc' }
    });

    const fittingRooms = allFreeRooms.filter((r: any) => r.capacity >= parseInt(participantCount, 10));
    
    let swapProposal: any = null;

    if (fittingRooms.length === 0) {
      for (const smallEvent of conflictingEvents) {
        if (smallEvent.room && smallEvent.room.capacity >= parseInt(participantCount, 10)) {
           const smallEventSize = smallEvent._count.attendees + 1;
           
           const possibleFallbackRooms = allFreeRooms.filter((r: any) => r.capacity >= smallEventSize);
           if (possibleFallbackRooms.length > 0) {
             const canSeeTitle = !smallEvent.isPrivate || smallEvent.organizerId === session.user.id || (await isCurrentAdmin(session.user.id));
             swapProposal = {
               smallEventId: smallEvent.id,
               smallEventTitle: canSeeTitle ? smallEvent.title : "🔒 Cuộc họp riêng tư",
               targetRoom: smallEvent.room,
               fallbackRoom: possibleFallbackRooms[0]
             };
             break;
           }
        }
      }
    }

    const bestRoom = fittingRooms.length > 0 ? fittingRooms[0] : (allFreeRooms.length > 0 ? allFreeRooms[allFreeRooms.length - 1] : null);
    const capacityWarning = fittingRooms.length === 0 && bestRoom !== null;

    if (selectedRoomId) {
       const isOccupied = occupiedRoomIds.includes(selectedRoomId);
       const selectedRoom = await prisma.room.findUnique({ where: { id: selectedRoomId } });
       
       if (isOccupied) {
           return NextResponse.json({ alternativeRoom: bestRoom, capacityWarning, swapProposal });
       } else if (selectedRoom && selectedRoom.capacity < parseInt(participantCount, 10)) {
           return NextResponse.json({ suggestedRoom: bestRoom, capacityWarning });
       } else {
           return NextResponse.json({ suggestedRoom: null });
       }
    }

    if (!bestRoom) {
      return NextResponse.json({ error: "No available rooms found for this time." }, { status: 404 });
    }

    return NextResponse.json({ suggestedRoom: bestRoom, capacityWarning, swapProposal });

  } catch (error) {
    console.error("POST /api/calendar/rooms Error:", error);
    return NextResponse.json({ error: "Failed to suggest or create room" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "Admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id, name, capacity, keyPersonId, cateringPersonId, itPersonId, approverId } = await req.json();
    if (!id || !name || capacity === undefined) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const updatedRoom = await prisma.room.update({
      where: { id },
      data: {
        name,
        capacity: parseInt(capacity, 10),
        keyPersonId: keyPersonId || null,
        cateringPersonId: cateringPersonId || null,
        itPersonId: itPersonId || null,
        approverId: approverId || null
      },
      include: {
        keyPerson: { select: { id: true, name: true, email: true } },
        cateringPerson: { select: { id: true, name: true, email: true } },
        itPerson: { select: { id: true, name: true, email: true } },
        approver: { select: { id: true, name: true, email: true } }
      }
    });

    return NextResponse.json(updatedRoom);
  } catch (error) {
    console.error("PATCH /api/calendar/rooms Error:", error);
    return NextResponse.json({ error: "Failed to update room" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "Admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Missing room ID" }, { status: 400 });
    }

    await prisma.room.delete({
      where: { id }
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/calendar/rooms Error:", error);
    return NextResponse.json({ error: "Failed to delete room" }, { status: 500 });
  }
}

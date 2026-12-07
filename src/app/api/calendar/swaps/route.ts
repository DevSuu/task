import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NotificationEngine } from "@/lib/NotificationEngine";

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { largeEventId, smallEventId, targetRoomId, fallbackRoomId } = await req.json();

    if (!largeEventId || !smallEventId || !targetRoomId || !fallbackRoomId) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const swapRequest = await prisma.roomSwapRequest.create({
      data: {
        largeEventId,
        smallEventId,
        targetRoomId,
        fallbackRoomId,
        status: "PENDING"
      }
    });

    const smallEvent = await prisma.event.findUnique({
      where: { id: smallEventId },
      include: { organizer: true }
    });

    const targetRoom = await prisma.room.findUnique({
      where: { id: targetRoomId }
    });

    if (smallEvent && smallEvent.organizerId) {
      await NotificationEngine.send({
        userId: smallEvent.organizerId,
        title: "Yêu cầu Đổi phòng 🤝",
        body: `Một nhóm lớn hơn cần phòng ${targetRoom?.name}. Chúng tôi có thể chuyển cuộc họp "${smallEvent.title}" của bạn sang phòng khác không?`
      });
    }

    if (targetRoom && targetRoom.keyPersonId) {
      await NotificationEngine.send({
        userId: targetRoom.keyPersonId,
        title: "Yêu cầu Đổi phòng 🤝",
        body: `Đang có yêu cầu hoán đổi phòng: Di chuyển nhóm nhỏ ra khỏi ${targetRoom.name} để nhường chỗ cho nhóm lớn hơn.`
      });
    }

    if (targetRoom && targetRoom.approverId) {
      await NotificationEngine.send({
        userId: targetRoom.approverId,
        title: "Yêu cầu Duyệt Đổi phòng 🏢",
        body: `Cần duyệt: Yêu cầu hoán đổi cuộc họp để giải phóng phòng "${targetRoom.name}".`
      });
    } else {
      // Fallback: Notify only the first Admin to resolve rooms without designated approvers instead of spamming everyone
      const admin = await prisma.user.findFirst({ where: { role: "Admin" } });
      if (admin) {
        await NotificationEngine.send({
          userId: admin.id,
          title: "Yêu cầu Đổi phòng (Admin) 🤝",
          body: `Cần duyệt: Yêu cầu hoán đổi phòng họp tại ${targetRoom?.name || "phòng chỉ định"}.`
        });
      }
    }

    // In-app notifications are already handled by NotificationEngine.send above

    return NextResponse.json(swapRequest);
  } catch (error) {
    console.error("POST /api/calendar/swaps Error:", error);
    return NextResponse.json({ error: "Failed to create swap request" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { swapRequestId, action } = await req.json();

    if (!swapRequestId || !action) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const swapRequest = await prisma.roomSwapRequest.findUnique({
      where: { id: swapRequestId },
      include: { smallEvent: true }
    });

    if (!swapRequest || swapRequest.status !== "PENDING") {
      return NextResponse.json({ error: "Swap request not found or already processed" }, { status: 400 });
    }

    // Permission check: Admin or Small Event Creator
    const isSmallEventCreator = swapRequest.smallEvent.organizerId === session.user.id;
    const isAdmin = session.user.role === "Admin";

    if (!isAdmin && !isSmallEventCreator) {
       return NextResponse.json({ error: "Forbidden: Only Admin or original creator can approve/reject this swap." }, { status: 403 });
    }

    if (action === "REJECT") {
      const updated = await prisma.roomSwapRequest.update({
        where: { id: swapRequestId },
        data: { status: "REJECTED" },
        include: { largeEvent: { include: { organizer: true } } }
      });

      // Notify requester (Large Event Organizer)
      await NotificationEngine.send({
        userId: updated.largeEvent.organizerId,
        title: "Kết quả Đổi phòng 🤝",
        body: `Rất tiếc, yêu cầu hoán đổi phòng cho sự kiện "${updated.largeEvent.title}" đã bị từ chối.`
      });

      return NextResponse.json({ success: true, status: "REJECTED" });
    }

    if (action === "APPROVE") {
      // 1. Fetch support staff of the old and new rooms
      const targetRoom = await prisma.room.findUnique({
        where: { id: swapRequest.targetRoomId },
        select: { id: true, name: true, keyPersonId: true, cateringPersonId: true, itPersonId: true, approverId: true }
      });
      const fallbackRoom = await prisma.room.findUnique({
        where: { id: swapRequest.fallbackRoomId },
        select: { id: true, name: true, keyPersonId: true, cateringPersonId: true, itPersonId: true, approverId: true }
      });

      const targetStaff = [
        targetRoom?.keyPersonId,
        targetRoom?.cateringPersonId,
        targetRoom?.itPersonId,
        targetRoom?.approverId
      ].filter(Boolean) as string[];

      const fallbackStaff = [
        fallbackRoom?.keyPersonId,
        fallbackRoom?.cateringPersonId,
        fallbackRoom?.itPersonId,
        fallbackRoom?.approverId
      ].filter(Boolean) as string[];

      // Execute the swap!
      const [,,updated] = await prisma.$transaction([
        // Update Small Event to Fallback Room and sync support staff
        prisma.event.update({
          where: { id: swapRequest.smallEventId },
          data: {
            roomId: swapRequest.fallbackRoomId,
            attendees: {
              disconnect: targetStaff.map(id => ({ id })),
              connect: fallbackStaff.map(id => ({ id }))
            }
          }
        }),
        // Update Large Event to Target Room and sync support staff
        prisma.event.update({
          where: { id: swapRequest.largeEventId },
          data: {
            roomId: swapRequest.targetRoomId,
            attendees: {
              disconnect: fallbackStaff.map(id => ({ id })),
              connect: targetStaff.map(id => ({ id }))
            }
          }
        }),
        // Mark swap as approved
        prisma.roomSwapRequest.update({
          where: { id: swapRequestId },
          data: { status: "APPROVED" },
          include: { largeEvent: true }
        })
      ]);

      // Notify support staff of their updated logistics assignments
      const smallEventTitle = swapRequest.smallEvent.title;
      const largeEventTitle = (updated as any).largeEvent.title;

      for (const staffId of fallbackStaff) {
        NotificationEngine.send({
          userId: staffId,
          title: "Cập nhật phân công phòng họp 🤝",
          body: `Sự kiện "${smallEventTitle}" đã được hoán đổi sang phòng "${fallbackRoom?.name}". Vui lòng chuẩn bị hỗ trợ.`
        }).catch(console.error);
      }

      for (const staffId of targetStaff) {
        NotificationEngine.send({
          userId: staffId,
          title: "Cập nhật phân công phòng họp 🤝",
          body: `Sự kiện "${largeEventTitle}" đã được hoán đổi sang phòng "${targetRoom?.name}". Vui lòng chuẩn bị hỗ trợ.`
        }).catch(console.error);
      }

      // Notify requester
      await NotificationEngine.send({
        userId: (updated as any).largeEvent.organizerId,
        title: "Kết quả Đổi phòng 🤝",
        body: `Chúc mừng! Yêu cầu hoán đổi phòng cho sự kiện "${largeEventTitle}" đã được DUYỆT.`
      });

      return NextResponse.json({ success: true, status: "APPROVED" });
    }

  } catch (error) {
    console.error("PATCH /api/calendar/swaps Error:", error);
    return NextResponse.json({ error: "Failed to process swap request" }, { status: 500 });
  }
}

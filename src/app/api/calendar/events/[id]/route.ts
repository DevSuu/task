import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getToken } from "next-auth/jwt";
import { upsertGoogleCalendarEvent } from "@/lib/googleCalendar";
import { toGoogleCalendarInput } from "@/lib/calendarSyncPayload";
import { isCurrentAdmin, getMentionableOrgUnitIds, isAdmin } from "@/lib/authz";
import { NotificationEngine } from "@/lib/NotificationEngine";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    
    const event = await prisma.event.findUnique({
      where: { id },
      include: {
        organizer: { select: { id: true, name: true, email: true } },
        attendees: { select: { id: true, name: true, email: true, orgUnitId: true } },
        attendeeGroups: { include: { members: { select: { id: true } } } },
        room: { select: { id: true, name: true, keyPersonId: true, cateringPersonId: true, itPersonId: true, approverId: true } },
        rsvps: { select: { userId: true, status: true } }
      }
    });

    if (!event) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }
    // Security check: if private, only organizer or attendees can view details
    if (event.isPrivate && session.user.id !== event.organizerId) {
       const isAttendee = event.attendees.some((a: any) => a.id === session.user.id);
       let isGroupAttendee = false;
       
       if (event.attendeeGroups.length > 0) {
          const currentUser = await prisma.user.findUnique({ where: { id: session.user.id }});
          if (currentUser && currentUser.orgUnitId && event.attendeeGroups.some((g: any) => g.id === currentUser.orgUnitId)) {
             isGroupAttendee = true;
          }
       }
       
       if (!isAttendee && !isGroupAttendee) {
           return NextResponse.json({ 
                error: "Forbidden", 
                title: "[Riêng tư] Sự kiện bảo mật", 
                description: "You do not have clearance to view the agenda or participants of this meeting.",
                isPrivate: true,
                startTime: event.startTime,
                endTime: event.endTime
           }, { status: 403 });
       }
    }
    return NextResponse.json(event);
  } catch (error) {
    console.error("GET event details error:", error);
    return NextResponse.json({ error: "Failed to fetch event" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const authToken = await getToken({ req: request as any, secret: process.env.NEXTAUTH_SECRET });

  try {
    const { id } = await params;
    const event = await prisma.event.findUnique({ where: { id } });

    if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });

    const isAdmin = await isCurrentAdmin(session.user.id);
    const isCreator = event.organizerId === session.user.id;

    if (!isAdmin && !isCreator) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (event.approvalStatus === "CANCELLED") {
      return NextResponse.json({ success: true, cancelled: true });
    }

    // Optional cancellation reason carried in either query string or JSON body.
    let cancellationReason: string | null = null;
    try {
      const body = await request.json().catch(() => null);
      if (body && typeof body.reason === "string") cancellationReason = body.reason.trim() || null;
    } catch { /* ignore */ }

    const cancelledEvent = await prisma.event.update({
      where: { id },
      data: { approvalStatus: "CANCELLED" },
      include: {
        organizer: { select: { id: true, name: true, email: true } },
        attendees: { select: { id: true, name: true, email: true } },
        attendeeGroups: { include: { members: { select: { id: true, name: true, email: true } } } },
        room: { select: { name: true } },
      },
    });

    upsertGoogleCalendarEvent((authToken || {}) as any, toGoogleCalendarInput(cancelledEvent, session.user.email)).catch((error) => console.error("Google Calendar cancel sync skipped:", error));

    // Fan-out cancellation notifications to organizer + attendees + group members (skip actor).
    const cancelRecipients = new Set<string>();
    if (cancelledEvent.organizer?.id) cancelRecipients.add(cancelledEvent.organizer.id);
    cancelledEvent.attendees.forEach((a: any) => cancelRecipients.add(a.id));
    cancelledEvent.attendeeGroups.forEach((g: any) => g.members.forEach((m: any) => cancelRecipients.add(m.id)));
    cancelRecipients.delete(session.user.id);
    const cancelBody = `${cancelledEvent.organizer?.name || "Người tổ chức"} đã hủy cuộc họp "${cancelledEvent.title}"${cancellationReason ? `. Lý do: ${cancellationReason}` : "."}`;
    for (const userId of cancelRecipients) {
      NotificationEngine.send({
        userId,
        title: "Cuộc họp bị hủy",
        body: cancelBody,
        type: "MEETING_CANCELLED",
      }).catch((err) => console.error("Cancellation notification skipped:", err));
    }

    return NextResponse.json({ success: true, cancelled: true, event: cancelledEvent });
  } catch (error) {
    console.error("DELETE event error:", error);
    return NextResponse.json({ error: "Failed to delete event" }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const authToken = await getToken({ req: request as any, secret: process.env.NEXTAUTH_SECRET });

  try {
    const { id } = await params;
    const body = await request.json();
    const event = await prisma.event.findUnique({
      where: { id },
      include: { room: { select: { approverId: true } } }
    });

    if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });

    const isRoomApprover = event.room?.approverId === session.user.id;
    const __isAdmin = await isCurrentAdmin(session.user.id);
    const isOrganizer = event.organizerId === session.user.id;

    if (!isOrganizer && !__isAdmin && !isRoomApprover) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (event.approvalStatus === "CANCELLED") {
      return NextResponse.json({ error: "Cancelled events are read-only" }, { status: 409 });
    }

    const callerIsAdmin = isAdmin(session.user) || __isAdmin;
    const onlyUpdateStatus = isRoomApprover && !isOrganizer && !callerIsAdmin;

    // Re-check room conflicts when the schedule or room changes, mirroring the POST path.
    // If a clash exists, downgrade approvalStatus to PENDING_DOUBLE_BOOKING instead of silently
    // letting two APPROVED events share a room.
    const nextStart = body.startTime !== undefined ? new Date(body.startTime) : event.startTime;
    const nextEnd = body.endTime !== undefined ? new Date(body.endTime) : event.endTime;
    const nextRoomId = body.roomId !== undefined ? (body.roomId || null) : event.roomId;
    let nextApprovalStatus = event.approvalStatus;

    if (body.approvalStatus !== undefined && (isRoomApprover || callerIsAdmin)) {
      nextApprovalStatus = body.approvalStatus;
    } else if (
      nextRoomId &&
      (body.roomId !== undefined || body.startTime !== undefined || body.endTime !== undefined)
    ) {
      const conflicts = await prisma.event.findMany({
        where: {
          id: { not: id },
          roomId: nextRoomId,
          approvalStatus: "APPROVED",
          AND: [
            { startTime: { lt: nextEnd } },
            { endTime: { gt: nextStart } },
          ],
        },
        select: { id: true },
      });
      
      if (conflicts.length > 0) {
        nextApprovalStatus = "PENDING_DOUBLE_BOOKING";
      } else {
        const nextRoom = await prisma.room.findUnique({
          where: { id: nextRoomId },
          select: { approverId: true }
        });
        if (nextRoom?.approverId && session.user.id !== nextRoom.approverId && !callerIsAdmin) {
          nextApprovalStatus = "PENDING_ROOM_APPROVAL";
        } else {
          nextApprovalStatus = "APPROVED";
        }
      }
    } else if (!nextRoomId) {
      nextApprovalStatus = "APPROVED";
    }

    let allowedAttendeeIds: string[] | null = null;
    let allowedGroupIdsScoped: string[] | null = null;
    let priorAttendeeIds = new Set<string>();

    if (!onlyUpdateStatus) {
      const requestedAttendeeIds = Array.isArray(body.attendeeIds)
        ? body.attendeeIds.filter((x: unknown): x is string => typeof x === "string" && x.length > 0)
        : null;
      const requestedGroupIds = Array.isArray(body.attendeeGroupIds)
        ? body.attendeeGroupIds.filter((x: unknown): x is string => typeof x === "string" && x.length > 0)
        : null;

      const allowedOrgIds = (requestedAttendeeIds || requestedGroupIds) && !callerIsAdmin
        ? await getMentionableOrgUnitIds(session.user.id)
        : null;

      if (requestedAttendeeIds) {
        const existingUsers = await prisma.user.findMany({
          where: { id: { in: requestedAttendeeIds } },
          select: { id: true },
        });
        allowedAttendeeIds = existingUsers.map((u) => u.id);
      }
      if (requestedGroupIds) {
        allowedGroupIdsScoped = callerIsAdmin
          ? Array.from(new Set(requestedGroupIds))
          : requestedGroupIds.filter((gid: string) => (allowedOrgIds || []).includes(gid));
      }

      // Snapshot prior attendees for the diff (only when attendee set changes).
      const priorAttendees = (allowedAttendeeIds !== null)
        ? await prisma.event.findUnique({ where: { id }, select: { attendees: { select: { id: true } } } })
        : null;
      priorAttendeeIds = new Set(priorAttendees?.attendees.map((a) => a.id) || []);
    }

    const updateData: any = {
      approvalStatus: nextApprovalStatus,
    };

    if (!onlyUpdateStatus) {
      if (body.title !== undefined) updateData.title = body.title;
      if (body.description !== undefined) updateData.description = body.description;
      if (body.startTime !== undefined) updateData.startTime = new Date(body.startTime);
      if (body.endTime !== undefined) updateData.endTime = new Date(body.endTime);
      if (body.isPrivate !== undefined) updateData.isPrivate = Boolean(body.isPrivate);
      if (body.meetingLink !== undefined) updateData.meetingLink = body.meetingLink;
      if (body.chair !== undefined) updateData.chair = body.chair;
      if (body.roomId !== undefined) updateData.roomId = body.roomId || null;
      if (allowedAttendeeIds !== null) updateData.attendees = { set: allowedAttendeeIds.map((uid) => ({ id: uid })) };
      if (allowedGroupIdsScoped !== null) updateData.attendeeGroups = { set: allowedGroupIdsScoped.map((gid) => ({ id: gid })) };
    }

    const approvedJustNow = event.approvalStatus === "PENDING_ROOM_APPROVAL" && nextApprovalStatus === "APPROVED";
    const cancelledJustNow = event.approvalStatus === "PENDING_ROOM_APPROVAL" && nextApprovalStatus === "CANCELLED";

    const updatedEvent = await prisma.event.update({
      where: { id },
      data: updateData,
      include: {
        organizer: { select: { id: true, name: true, email: true } },
        attendees: { select: { id: true, name: true, email: true } },
        attendeeGroups: { include: { members: { select: { id: true, name: true, email: true } } } },
        room: { select: { name: true } },
      },
    });

    if (approvedJustNow) {
      const recipients = new Set<string>();
      if (updatedEvent.organizer?.id) recipients.add(updatedEvent.organizer.id);
      updatedEvent.attendees.forEach((a: any) => recipients.add(a.id));
      updatedEvent.attendeeGroups.forEach((g: any) => g.members.forEach((m: any) => recipients.add(m.id)));
      
      const approvalBody = `Cuộc họp "${updatedEvent.title}" tại phòng "${updatedEvent.room?.name || 'phòng họp'}" đã được phê duyệt thành công.`;
      for (const userId of recipients) {
        NotificationEngine.send({
          userId,
          title: "Cuộc họp đã được phê duyệt",
          body: approvalBody,
          type: "MEETING_APPROVED",
        }).catch((err) => console.error("Approval notification skipped:", err));
      }
    }

    if (cancelledJustNow) {
      const recipients = new Set<string>();
      if (updatedEvent.organizer?.id) recipients.add(updatedEvent.organizer.id);
      updatedEvent.attendees.forEach((a: any) => recipients.add(a.id));
      updatedEvent.attendeeGroups.forEach((g: any) => g.members.forEach((m: any) => recipients.add(m.id)));
      recipients.delete(session.user.id);
      
      const rejectReason = body.reason ? ` Lý do: ${body.reason}` : "";
      const rejectBody = `Phòng họp cho cuộc họp "${updatedEvent.title}" đã bị từ chối phê duyệt bởi người quản lý phòng.${rejectReason}`;
      
      for (const userId of recipients) {
        NotificationEngine.send({
          userId,
          title: "Cuộc họp bị từ chối phê duyệt",
          body: rejectBody,
          type: "MEETING_REJECTED",
        }).catch((err) => console.error("Rejection notification skipped:", err));
      }
    }

    upsertGoogleCalendarEvent((authToken || {}) as any, toGoogleCalendarInput(updatedEvent, session.user.email)).catch((error) => console.error("Google Calendar update skipped:", error));

    // Reschedule notification: if start/end/room actually changed, notify everyone (organizer
    // included so they get a confirmation echo on their other devices).
    const scheduleChanged = !onlyUpdateStatus && (
      (body.startTime !== undefined && new Date(body.startTime).getTime() !== event.startTime.getTime()) ||
      (body.endTime !== undefined && new Date(body.endTime).getTime() !== event.endTime.getTime()) ||
      (body.roomId !== undefined && (body.roomId || null) !== event.roomId)
    );
    if (scheduleChanged) {
      const recipients = new Set<string>();
      updatedEvent.attendees.forEach((a: any) => recipients.add(a.id));
      updatedEvent.attendeeGroups.forEach((g: any) => g.members.forEach((m: any) => recipients.add(m.id)));
      recipients.delete(session.user.id);
      const fmt = (d: Date) => new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
      const reschedBody = `${updatedEvent.organizer?.name || "Người tổ chức"} đã cập nhật lịch họp "${updatedEvent.title}". Thời gian mới: ${fmt(updatedEvent.startTime)} → ${fmt(updatedEvent.endTime)}.${updatedEvent.room?.name ? ` Phòng: ${updatedEvent.room.name}.` : ""}`;
      const twoMinutesAgo = new Date(Date.now() - 120 * 1000);

      const { sendPushToUser } = await import("@/services/pushNotification");

      for (const userId of recipients) {
        try {
          // Check for existing unread MEETING_RESCHEDULED card in the last 2 minutes
          const existingNotif = await prisma.notification.findFirst({
            where: {
              userId,
              actionLinkId: id,
              type: "MEETING_RESCHEDULED",
              isRead: false,
              createdAt: { gte: twoMinutesAgo }
            }
          });

          if (existingNotif) {
            // Overwrite existing card
            await prisma.notification.update({
              where: { id: existingNotif.id },
              data: { content: reschedBody, createdAt: new Date() }
            });
          } else {
            // Create fresh notification card
            await prisma.notification.create({
              data: {
                userId,
                content: reschedBody,
                type: "MEETING_RESCHEDULED",
                actionLinkId: id
              }
            });
          }

          // Non-blocking background push alert with overriding tag
          sendPushToUser(userId, {
            title: "Lịch họp đã thay đổi",
            body: reschedBody,
            icon: "/icon-192x192.png",
            url: `/dashboard/calendar?eventId=${encodeURIComponent(id)}`,
            tag: `task-digest-${id}`,
          }).catch((err) => console.error("Background reschedule push failed:", err));

        } catch (err) {
          console.error("Reschedule notification error:", err);
        }
      }
    }

    // Fan-out invite/removal notifications when the attendee set changed.
    if (!onlyUpdateStatus && allowedAttendeeIds !== null) {
      const newAttendeeIds = new Set(updatedEvent.attendees.map((a) => a.id));
      const added = updatedEvent.attendees.filter((a) => !priorAttendeeIds.has(a.id));
      const removed = Array.from(priorAttendeeIds).filter((aid) => !newAttendeeIds.has(aid));

      if (added.length > 0) {
        NotificationEngine.notifyMeetingInvite({
          eventId: updatedEvent.id,
          organizerId: session.user.id,
          attendeeIds: added.map((a) => a.id),
          title: updatedEvent.title,
          startTime: updatedEvent.startTime,
          organizerName: updatedEvent.organizer?.name,
        }).catch((error) => console.error("Meeting invite notification skipped:", error));
      }
      for (const removedId of removed) {
        if (removedId === session.user.id) continue;
        NotificationEngine.send({
          userId: removedId,
          title: "Bị gỡ khỏi cuộc họp",
          body: `${updatedEvent.organizer?.name || "Người tổ chức"} đã gỡ bạn khỏi cuộc họp "${updatedEvent.title}".`,
          type: "MEETING_REMOVED",
        }).catch((error) => console.error("Meeting removal notification skipped:", error));
      }
    }

    return NextResponse.json(updatedEvent);
  } catch (error) {
    console.error("PATCH event error:", error);
    return NextResponse.json({ error: "Failed to update event" }, { status: 500 });
  }
}

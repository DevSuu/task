import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getMentionableOrgUnitIds, isAdmin } from "@/lib/authz";
import { upsertGoogleCalendarEvent } from "@/lib/googleCalendar";
import { toGoogleCalendarInput } from "@/lib/calendarSyncPayload";
import { getToken } from "next-auth/jwt";
import { formatVietnamDateTime } from "@/lib/vietnamTime";
import { SYSTEM_EMAIL_FROM } from "@/lib/emailIdentity";
import { NotificationEngine } from "@/lib/NotificationEngine";
import { sendEmailBackground } from "@/lib/MailEngine";

type RecurrencePayload = {
  mode?: "none" | "weekly_days" | "interval_days";
  repeatStartDate?: string;
  repeatEndDate?: string;
  weekdays?: number[];
  intervalDays?: number;
};

type EventCreateRequestBody = {
  title: string;
  description?: string;
  startTime: string;
  endTime: string;
  isPrivate?: boolean;
  meetingLink?: string;
  attendeeIds?: string[];
  attendeeGroupIds?: string[];
  roomId?: string;
  chair?: string;
  recurrence?: RecurrencePayload;
};

const MAX_RECURRING_OCCURRENCES = 500;

function toStartOfDay(dateInput: string) {
  return new Date(`${dateInput}T00:00:00`);
}

function toEndOfDay(dateInput: string) {
  return new Date(`${dateInput}T23:59:59.999`);
}

function withSourceTime(targetDate: Date, sourceDate: Date) {
  const cloned = new Date(targetDate);
  cloned.setHours(
    sourceDate.getHours(),
    sourceDate.getMinutes(),
    sourceDate.getSeconds(),
    sourceDate.getMilliseconds()
  );
  return cloned;
}

function generateOccurrences(start: Date, end: Date, recurrence?: RecurrencePayload) {
  if (!recurrence || recurrence.mode === undefined || recurrence.mode === "none") {
    return [{ start, end }];
  }

  const durationMs = end.getTime() - start.getTime();
  if (durationMs <= 0) {
    throw new Error("End time must be later than start time.");
  }

  if (!recurrence.repeatStartDate || !recurrence.repeatEndDate) {
    throw new Error("Recurring schedules require a repeat start and repeat end date.");
  }

  const rangeStart = toStartOfDay(recurrence.repeatStartDate);
  const rangeEnd = toEndOfDay(recurrence.repeatEndDate);
  if (Number.isNaN(rangeStart.getTime()) || Number.isNaN(rangeEnd.getTime()) || rangeEnd < rangeStart) {
    throw new Error("Repeat end must be on or after repeat start.");
  }

  const occurrences: { start: Date; end: Date }[] = [];

  if (recurrence.mode === "weekly_days") {
    const weekdays = Array.from(
      new Set((recurrence.weekdays || []).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))
    );

    if (weekdays.length === 0) {
      throw new Error("At least one weekday is required for weekly recurrence.");
    }

    const cursor = new Date(rangeStart);
    while (cursor <= rangeEnd) {
      if (weekdays.includes(cursor.getDay())) {
        const occurrenceStart = withSourceTime(cursor, start);
        if (occurrenceStart <= rangeEnd) {
          occurrences.push({
            start: occurrenceStart,
            end: new Date(occurrenceStart.getTime() + durationMs),
          });
        }
      }
      cursor.setDate(cursor.getDate() + 1);
    }
  } else if (recurrence.mode === "interval_days") {
    const intervalDays = Math.max(1, Math.min(30, Math.floor(recurrence.intervalDays || 1)));
    let occurrenceStart = withSourceTime(rangeStart, start);

    while (occurrenceStart <= rangeEnd) {
      occurrences.push({
        start: new Date(occurrenceStart),
        end: new Date(occurrenceStart.getTime() + durationMs),
      });
      const nextOccurrence = new Date(occurrenceStart);
      nextOccurrence.setDate(nextOccurrence.getDate() + intervalDays);
      occurrenceStart = nextOccurrence;
    }
  } else {
    throw new Error("Unsupported recurrence mode.");
  }

  if (occurrences.length === 0) {
    throw new Error("No event occurrences fall inside the selected repeat window.");
  }

  if (occurrences.length > MAX_RECURRING_OCCURRENCES) {
    throw new Error(`Recurring schedule exceeds the ${MAX_RECURRING_OCCURRENCES} occurrence safety limit.`);
  }

  return occurrences;
}

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const url = new URL(request.url);
    const startParam = url.searchParams.get("start");
    const endParam = url.searchParams.get("end");
    const targetUserId = url.searchParams.get("targetUserId");
    const includeCancelled = url.searchParams.get("includeCancelled") === "true";
    
    const filter: any = {};
    if (startParam) filter.startTime = { gte: new Date(startParam) };
    if (endParam) filter.endTime = { lte: new Date(endParam) };
    if (!includeCancelled) filter.approvalStatus = { not: "CANCELLED" };
    
    const targetUserIdToSearch = targetUserId || session.user.id;
    
    const targetUser = await prisma.user.findUnique({
       where: { id: targetUserIdToSearch },
       select: { id: true, orgUnitId: true, orgUnit: { select: { parentId: true } } }
    });

    const allRooms = url.searchParams.get("allRooms") === "true";
    // DB role so a freshly-demoted admin loses cross-room visibility immediately.
    const { getEffectiveRole: _getEffectiveRole } = await import("@/lib/authz");
    const userRole = (await _getEffectiveRole(session.user.id, session.user.role)) || "Employee";

    const events = await prisma.event.findMany({
      where: {
         ...filter,
         ...(allRooms && userRole === "Admin" ? { roomId: { not: null } } : {
             OR: [
                { organizerId: targetUserIdToSearch },
                { attendees: { some: { id: targetUserIdToSearch } } },
                { attendeeGroups: { some: { id: { in: targetUser?.orgUnitId ? [targetUser.orgUnitId] : [] } } } } // Simplistic group match for API targeting
             ]
         })
      },
      include: {
         organizer: { select: { id: true, name: true, orgUnitId: true } },
         attendees: { select: { id: true, name: true } },
         attendeeGroups: { include: { members: { select: { id: true } } } },
         room: { select: { id: true, name: true, capacity: true } }
      }
    });

    // Tiered Privacy Matrix Filtering
    const sanitizedEvents = events.map((e: any) => {
        const isOrganizer = e.organizerId === session.user.id;
        const isAttendee = e.attendees.some((a: any) => a.id === session.user.id);
        const isGroupAttendee = e.attendeeGroups.some((g: any) => g.members?.some((m: any) => m.id === session.user.id));
        
        let canSeeDetails = false;
        if (isOrganizer || isAttendee || isGroupAttendee) {
            canSeeDetails = true;
        }

        if (e.isPrivate && !canSeeDetails) {
            return {
                id: e.id,
                title: "[Riêng tư] Bận",
                description: null,
                startTime: e.startTime,
                endTime: e.endTime,
                isPrivate: true,
                meetingLink: null,
                organizer: { name: "Redacted" },
                attendees: []
            }
        }

        return e;
    });

    // Fetch and Integrate EquipHub QR Machine Bookings
    const bookingFilter: any = {
      userId: targetUserIdToSearch
    };
    if (startParam) bookingFilter.startsAt = { gte: new Date(startParam) };
    if (endParam) bookingFilter.endsAt = { lte: new Date(endParam) };
    if (!includeCancelled) bookingFilter.status = { not: "canceled" };

    const bookings = await prisma.booking.findMany({
      where: bookingFilter,
      include: {
         machine: { select: { id: true, name: true } },
         user: { select: { id: true, name: true } }
      }
    });

    const bookingEvents = bookings.map((b) => {
      const isMyBooking = b.userId === session.user.id;
      if (!isMyBooking) {
        return {
          id: `booking-${b.id}`,
          title: "[Riêng tư] Bận",
          description: null,
          startTime: b.startsAt,
          endTime: b.endsAt,
          isPrivate: true,
          meetingLink: null,
          organizer: { id: b.userId, name: "Redacted", orgUnitId: null },
          attendees: [],
          attendeeGroups: [],
          room: { id: b.machineId, name: "Redacted" },
          isMachineBooking: true,
          bookingId: b.id,
          bookingStatus: b.status,
          approvalStatus: b.status === "canceled" ? "CANCELLED" : "APPROVED",
          organizerId: b.userId
        };
      }
      return {
        id: `booking-${b.id}`,
        title: `[Đặt thiết bị] ${b.machine?.name || "Thiết bị"}`,
        description: b.experimentNotes || null,
        startTime: b.startsAt,
        endTime: b.endsAt,
        isPrivate: false,
        meetingLink: null,
        organizer: { id: b.userId, name: b.user?.name || "Người dùng", orgUnitId: null },
        attendees: [],
        attendeeGroups: [],
        room: { id: b.machineId, name: b.machine?.name || "Thiết bị" },
        isMachineBooking: true,
        bookingId: b.id,
        bookingStatus: b.status,
        approvalStatus: b.status === "canceled" ? "CANCELLED" : "APPROVED",
        organizerId: b.userId
      };
    });

    return NextResponse.json([...sanitizedEvents, ...bookingEvents]);
  } catch (error) {
    console.error("GET Events Error:", error);
    return NextResponse.json({ error: "Failed to fetch events" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const authToken = await getToken({ req: request as any, secret: process.env.NEXTAUTH_SECRET });

  try {
    const body = await request.json() as EventCreateRequestBody;
    const {
      title,
      description,
      startTime,
      endTime,
      isPrivate,
      meetingLink,
      attendeeIds,
      attendeeGroupIds,
      roomId,
      chair,
      recurrence,
    } = body;

    const baseStart = new Date(startTime);
    const baseEnd = new Date(endTime);
    if (Number.isNaN(baseStart.getTime()) || Number.isNaN(baseEnd.getTime()) || baseEnd <= baseStart) {
      return NextResponse.json({ error: "End time must be later than start time." }, { status: 400 });
    }

    // Do not allow booking meeting rooms or scheduling events for past dates and hours
    const nowThreshold = new Date(Date.now() - 60 * 1000); // 1-minute buffer for network latency
    if (baseStart < nowThreshold) {
      return NextResponse.json(
        { error: "Không thể đặt phòng họp hoặc lịch sự kiện cho ngày và giờ đã qua." },
        { status: 400 }
      );
    }

    const occurrences = generateOccurrences(baseStart, baseEnd, recurrence);
    for (const occ of occurrences) {
      if (occ.start < nowThreshold) {
        return NextResponse.json(
          { error: "Không thể đặt lịch cho lần lặp có ngày giờ trong quá khứ." },
          { status: 400 }
        );
      }
    }

    // Limit attendee groups and individual attendees to people the caller may legitimately invite.
    // Admins keep the previous "anyone" behavior; everyone else is bounded by their mentionable org tree.
    const requestedGroupIds = Array.isArray(attendeeGroupIds)
      ? attendeeGroupIds.filter((id): id is string => typeof id === "string")
      : [];
    const requestedAttendeeIds = Array.isArray(attendeeIds)
      ? attendeeIds.filter((id: unknown): id is string => typeof id === "string" && id !== session.user.id)
      : [];

    const callerIsAdmin = isAdmin(session.user);
    const allowedOrgIds = callerIsAdmin ? null : await getMentionableOrgUnitIds(session.user.id);
    const cleanGroupIds = callerIsAdmin
      ? requestedGroupIds
      : requestedGroupIds.filter((id) => (allowedOrgIds || []).includes(id));

    let allowedAttendeeIds: string[];
    if (requestedAttendeeIds.length > 0) {
      const existingUsers = await prisma.user.findMany({
        where: { id: { in: requestedAttendeeIds } },
        select: { id: true },
      });
      allowedAttendeeIds = existingUsers.map((u) => u.id);
    } else {
      allowedAttendeeIds = [];
    }

    const createSingleEvent = async (occurrence: { start: Date; end: Date }) => {
      let approvalStatus = "APPROVED";
      let autoAddUsers: string[] = [];
      let roomDetails: { name: string; keyPersonId?: string | null; cateringPersonId?: string | null; itPersonId?: string | null; approverId?: string | null } | null = null;

      if (roomId) {
        const conflictingEvents = await prisma.event.findMany({
          where: {
            roomId,
            approvalStatus: "APPROVED",
            AND: [
              { startTime: { lt: occurrence.end } },
              { endTime: { gt: occurrence.start } }
            ]
          }
        });

        if (conflictingEvents.length > 0) {
          approvalStatus = "PENDING_DOUBLE_BOOKING";
        }

        roomDetails = await prisma.room.findUnique({
          where: { id: roomId },
          select: {
            name: true,
            keyPersonId: true,
            cateringPersonId: true,
            itPersonId: true,
            approverId: true
          }
        });

        if (roomDetails) {
          if (roomDetails.keyPersonId) autoAddUsers.push(roomDetails.keyPersonId);
          if (roomDetails.cateringPersonId) autoAddUsers.push(roomDetails.cateringPersonId);
          if (roomDetails.itPersonId) autoAddUsers.push(roomDetails.itPersonId);
          if (roomDetails.approverId) autoAddUsers.push(roomDetails.approverId);

          // If no double booking, check if room needs approval and the user is not the approver or Admin
          if (approvalStatus !== "PENDING_DOUBLE_BOOKING" && roomDetails.approverId) {
            if (session.user.id !== roomDetails.approverId && !callerIsAdmin) {
              approvalStatus = "PENDING_ROOM_APPROVAL";
            }
          }
        }
      }


      const finalAttendeeIds = Array.from(new Set([...allowedAttendeeIds, ...autoAddUsers]));

      const createdEvent = await prisma.event.create({
        data: {
          title,
          description,
          startTime: occurrence.start,
          endTime: occurrence.end,
          isPrivate: !!isPrivate,
          meetingLink,
          roomId,
          chair,
          approvalStatus,
          organizerId: session.user.id,
          attendees: {
            connect: finalAttendeeIds.map((id) => ({ id }))
          },
          attendeeGroups: {
            connect: cleanGroupIds.map((id) => ({ id }))
          }
        },
        include: {
          organizer: { select: { name: true, email: true } },
          attendees: { select: { id: true, name: true, email: true, emailEnabled: true } },
          attendeeGroups: { include: { members: { select: { id: true, name: true, email: true, emailEnabled: true } } } },
          room: { select: { name: true } },
        }
      });

      const attendeeEmails = new Set<string>();
      createdEvent.attendees.forEach((attendee: any) => {
        if (attendee.email && attendee.email !== session.user.email && attendee.emailEnabled !== false) {
          attendeeEmails.add(attendee.email);
        }
      });
      createdEvent.attendeeGroups.forEach((group: any) => {
        group.members.forEach((member: any) => {
          if (member.email && member.email !== session.user.email && member.emailEnabled !== false) {
            attendeeEmails.add(member.email);
          }
        });
      });

      upsertGoogleCalendarEvent((authToken || {}) as any, toGoogleCalendarInput(createdEvent, session.user.email)).catch((error) => console.error("Google Calendar sync skipped:", error));

      // Notify Room Approver if booking is pending room approval
      if (createdEvent.approvalStatus === "PENDING_ROOM_APPROVAL" && roomDetails?.approverId) {
        const startStr = formatVietnamDateTime(occurrence.start);
        NotificationEngine.send({
          userId: roomDetails.approverId,
          title: "Yêu cầu phê duyệt phòng họp",
          body: `${createdEvent.organizer?.name || "Thành viên"} đã đặt phòng "${roomDetails.name}" cho cuộc họp "${title}" vào lúc ${startStr}. Vui lòng xem xét phê duyệt.`,
          type: "ROOM_APPROVAL_REQUEST"
        }).catch((error) => console.error("Room approval notification skipped:", error));
      }

      const attendeeUserIds = new Set<string>();
      createdEvent.attendees.forEach((attendee: any) => attendeeUserIds.add(attendee.id));
      createdEvent.attendeeGroups.forEach((group: any) => {
        group.members.forEach((member: any) => attendeeUserIds.add(member.id));
      });
      NotificationEngine.notifyMeetingInvite({
        eventId: createdEvent.id,
        organizerId: session.user.id,
        attendeeIds: Array.from(attendeeUserIds),
        title,
        startTime: occurrence.start,
        organizerName: createdEvent.organizer?.name,
      }).catch((error) => console.error("Meeting notification skipped:", error));

      const emailTargets = Array.from(attendeeEmails);
      if (emailTargets.length > 0) {
        const startStr = formatVietnamDateTime(occurrence.start);
        const durationMs = occurrence.end.getTime() - occurrence.start.getTime();
        const durationHrs = (durationMs / (1000 * 60 * 60)).toFixed(1);

        const emailHtml = `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
            <div style="background: linear-gradient(90deg, #25225d, #f97316); color: white; padding: 20px; text-align: center;">
              <h2 style="margin: 0;">UTT-Smart Reservation: ${title}</h2>
            </div>
            <div style="padding: 20px; background: #f8fafc; color: #334155;">
              <p><strong>Organizer:</strong> ${createdEvent.organizer?.name} (${createdEvent.organizer?.email})</p>
              <div style="background:#f1f5f9;padding:15px;border-left:4px solid #f97316;margin:15px 0;">
                 <p style="margin:0 0 10px 0;"><strong>Time:</strong> ${startStr} GMT+7</p>
                 <p style="margin:0 0 10px 0;"><strong>Duration:</strong> ${durationHrs} Hours</p>
                 ${meetingLink ? `<p style="margin:0;"><strong>Location/Link:</strong> <a href="${meetingLink}">${meetingLink}</a></p>` : ''}
                 ${roomDetails ? `<p style="margin:0;"><strong>Room:</strong> ${roomDetails.name}</p>` : ''}
                 ${approvalStatus === "PENDING_DOUBLE_BOOKING" ? `<p style="margin:10px 0 0 0;color:#ef4444;font-weight:bold;">PENDING APPROVAL (DOUBLE-BOOKED)</p>` : ''}
                 ${approvalStatus === "PENDING_ROOM_APPROVAL" ? `<p style="margin:10px 0 0 0;color:#f59e0b;font-weight:bold;">PENDING APPROVAL (AWAITING ROOM APPROVER)</p>` : ''}
              </div>

              ${description ? `<hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" /><p><strong>Agenda:</strong><br/>${description}</p>` : ''}
              <p style="color:#64748b;font-size:0.8rem;margin-top:20px;">This is an automated dispatch from UTT-Smart Reservation.</p>
            </div>
          </div>
        `;

        sendEmailBackground({
          to: emailTargets,
          subject: `Meeting Invite: ${title}`,
          html: emailHtml,
        });
      }

      return createdEvent;
    };

    const createdEvents: Awaited<ReturnType<typeof createSingleEvent>>[] = [];
    try {
      for (const occurrence of occurrences) {
        createdEvents.push(await createSingleEvent(occurrence));
      }
    } catch (creationError) {
      // Partial-series safety net: if any occurrence after the first fails to insert,
      // tear down the rows we already wrote so the user can retry from a clean slate.
      // Side-effects already triggered for prior occurrences (Google sync / emails) are
      // intentionally left fire-and-forget to match existing behavior.
      for (const created of createdEvents) {
        await prisma.event.delete({ where: { id: created.id } }).catch(() => undefined);
      }
      throw creationError;
    }

    if (createdEvents.length === 1) {
      return NextResponse.json(createdEvents[0], { status: 201 });
    }

    const firstCreatedEvent = createdEvents[0];
    if (!firstCreatedEvent) {
      return NextResponse.json({ error: "Failed to create recurring schedule." }, { status: 500 });
    }

    return NextResponse.json({
      ...firstCreatedEvent,
      createdCount: createdEvents.length,
      createdEventIds: createdEvents.map((event) => event.id),
    }, { status: 201 });
  } catch (error) {
    console.error("POST Event Error:", error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    const status = [
      "End time must be later than start time.",
      "Recurring schedules require a repeat start and repeat end date.",
      "Repeat end must be on or after repeat start.",
      "At least one weekday is required for weekly recurrence.",
      "Unsupported recurrence mode.",
      "No event occurrences fall inside the selected repeat window.",
    ].includes(errorMessage) || errorMessage.includes("occurrence safety limit")
      ? 400
      : 500;
    return NextResponse.json({ error: errorMessage }, { status });
  }
}

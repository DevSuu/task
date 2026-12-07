import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyCalendarFeedUser } from "@/lib/calendarFeed";
import { getManagedOrgUnitIds } from "@/lib/authz";

function escapeIcsText(value: string | null | undefined) {
  return (value || "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function formatIcsDate(date: Date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function foldIcsLine(line: string) {
  const chunks: string[] = [];
  let rest = line;
  while (rest.length > 75) {
    chunks.push(rest.slice(0, 75));
    rest = ` ${rest.slice(75)}`;
  }
  chunks.push(rest);
  return chunks.join("\r\n");
}

function makeEvent(lines: string[]) {
  return ["BEGIN:VEVENT", ...lines.map(foldIcsLine), "END:VEVENT"].join("\r\n");
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const userId = url.searchParams.get("userId");
  const token = url.searchParams.get("token");

  if (!userId || !verifyCalendarFeedUser(userId, token)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, orgUnitId: true, role: true },
  });

  if (!user) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const userRole = user.role || "Employee";
  const isCalendarLeaderScope = userRole === "Leader";

  const taskAccessCondition: any[] = [];
  if (userRole !== "Admin") {
    taskAccessCondition.push({ creatorId: userId });
    taskAccessCondition.push({ assignees: { some: { id: userId } } });

    const publicTaskConditions: any[] = [];
    if (!isCalendarLeaderScope && user.orgUnitId) {
      publicTaskConditions.push({ assigneeGroups: { some: { id: user.orgUnitId } } });
    }

    const managedOrgUnitIds = isCalendarLeaderScope ? [] : await getManagedOrgUnitIds(userId);
    if (managedOrgUnitIds.length > 0) {
      publicTaskConditions.push({ assigneeGroups: { some: { id: { in: managedOrgUnitIds } } } });
      publicTaskConditions.push({ assignees: { some: { orgUnitId: { in: managedOrgUnitIds } } } });
    }

    if (publicTaskConditions.length > 0) {
      taskAccessCondition.push({ AND: [{ isPrivate: false }, { OR: publicTaskConditions }] });
    }
  }

  const [tasks, events] = await Promise.all([
    userRole === "Admin"
      ? []
      : prisma.task.findMany({
          where: {
            deletedAt: null,
            isArchived: false,
            dueDate: { not: null },
            OR: taskAccessCondition,
          },
          select: { id: true, title: true, description: true, dueDate: true, updatedAt: true, status: true },
          orderBy: { dueDate: "asc" },
          take: 500,
        }),
    prisma.event.findMany({
      where: {
        OR: [
          { organizerId: userId },
          { attendees: { some: { id: userId } } },
          ...(user.orgUnitId ? [{ attendeeGroups: { some: { id: user.orgUnitId } } }] : []),
        ],
      },
      select: {
        id: true,
        title: true,
        description: true,
        startTime: true,
        endTime: true,
        updatedAt: true,
        isPrivate: true,
        approvalStatus: true,
        meetingLink: true,
        room: { select: { name: true } },
      },
      orderBy: { startTime: "asc" },
      take: 500,
    }),
  ]);

  const now = formatIcsDate(new Date());
  const calendarEvents = [
    ...events.map((event) =>
      makeEvent([
        `UID:event-${event.id}@utt-smart`,
        `DTSTAMP:${now}`,
        `DTSTART:${formatIcsDate(event.startTime)}`,
        `DTEND:${formatIcsDate(event.endTime)}`,
        `SUMMARY:${escapeIcsText(event.approvalStatus === "CANCELLED" ? `[Cancelled] ${event.isPrivate ? "Busy block" : event.title}` : event.isPrivate ? "Busy block" : event.title)}`,
        `DESCRIPTION:${escapeIcsText(event.approvalStatus === "CANCELLED" ? `This meeting was cancelled in UTT-Smart.${!event.isPrivate && event.description ? `\n\n${event.description}` : ""}` : event.isPrivate ? "" : event.description)}`,
        `LOCATION:${escapeIcsText(event.room?.name || event.meetingLink || "")}`,
        `LAST-MODIFIED:${formatIcsDate(event.updatedAt)}`,
        ...(event.approvalStatus === "CANCELLED" ? ["TRANSP:TRANSPARENT"] : []),
      ])
    ),
    ...tasks.map((task) => {
      const start = new Date(task.dueDate!);
      const end = new Date(start.getTime() + 30 * 60 * 1000);
      return makeEvent([
        `UID:task-${task.id}@utt-smart`,
        `DTSTAMP:${now}`,
        `DTSTART:${formatIcsDate(start)}`,
        `DTEND:${formatIcsDate(end)}`,
        `SUMMARY:${escapeIcsText(`[Task] ${task.title}`)}`,
        `DESCRIPTION:${escapeIcsText(`${task.status}${task.description ? `\n\n${task.description}` : ""}`)}`,
        `LAST-MODIFIED:${formatIcsDate(task.updatedAt)}`,
      ]);
    }),
  ];

  const body = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//UTT-Smart//Task Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(`UTT-Smart - ${user.name || "My Calendar"}`)}`,
    ...calendarEvents,
    "END:VCALENDAR",
    "",
  ].join("\r\n");

  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": "inline; filename=utt-smart-calendar.ics",
      "Cache-Control": "private, max-age=300",
    },
  });
}

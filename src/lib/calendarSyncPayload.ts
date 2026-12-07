export function collectEventAttendeeEmails(event: any, currentEmail?: string | null) {
  const emails = new Set<string>();
  event.attendees?.forEach((attendee: any) => {
    if (attendee.email && attendee.email !== currentEmail) emails.add(attendee.email);
  });
  event.attendeeGroups?.forEach((group: any) => {
    group.members?.forEach((member: any) => {
      if (member.email && member.email !== currentEmail) emails.add(member.email);
    });
  });
  return Array.from(emails);
}

export function toGoogleCalendarInput(event: any, currentEmail?: string | null) {
  const isCancelled = event.approvalStatus === "CANCELLED";
  return {
    appEventId: event.id,
    title: isCancelled ? `[Cancelled] ${event.title}` : event.title,
    description: isCancelled
      ? `This meeting was cancelled in UTT-Smart.${event.description ? `\n\n${event.description}` : ""}`
      : event.description,
    startTime: new Date(event.startTime),
    endTime: new Date(event.endTime),
    meetingLink: event.meetingLink,
    location: event.room?.name || null,
    attendeeEmails: collectEventAttendeeEmails(event, currentEmail),
    isCancelled,
  };
}

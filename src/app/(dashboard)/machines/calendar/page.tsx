export const dynamic = "force-dynamic";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { getDashboardData } from "@/lib/repository";
import { MachinesCalendarClient } from "@/components/machines-calendar-client";

export default async function CalendarPage() {
  const data = await getDashboardData();
  const now = new Date();
  const formatDateTimeLocal = (d: Date) => {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Ho_Chi_Minh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    });
    const parts = formatter.formatToParts(d);
    const get = (type: string) => parts.find((part) => part.type === type)?.value || "";
    let hour = get("hour");
    if (hour === "24") hour = "00";
    return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
  };
  const defaultStartStr = formatDateTimeLocal(now);
  const defaultEndStr = formatDateTimeLocal(new Date(now.getTime() + 2 * 60 * 60 * 1000));
  const currentDateStr = now.toLocaleDateString("en-US", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "long",
    day: "numeric"
  });

  return (
    <AppShell>
      <Suspense fallback={<div className="eq-panel">Đang tải lịch...</div>}>
        <MachinesCalendarClient
          data={data as any}
          defaultStartStr={defaultStartStr}
          defaultEndStr={defaultEndStr}
          currentDateStr={currentDateStr}
        />
      </Suspense>
    </AppShell>
  );
}

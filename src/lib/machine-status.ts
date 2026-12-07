import type { Booking, Machine } from "./types";

function padZero(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function formatTime(d: Date, locale: "vi" | "en"): string {
  const hours = padZero(d.getHours());
  const minutes = padZero(d.getMinutes());
  return `${hours}:${minutes}`;
}

function formatDateTime(d: Date, locale: "vi" | "en"): string {
  const hours = padZero(d.getHours());
  const minutes = padZero(d.getMinutes());
  const day = padZero(d.getDate());
  const month = padZero(d.getMonth() + 1);
  const year = d.getFullYear();
  if (locale === "vi") {
    return `${hours}:${minutes} ngày ${day}/${month}/${year}`;
  }
  return `${hours}:${minutes} on ${month}/${day}/${year}`;
}

export function machineStatusSummary(
  machine: Machine,
  bookings: Booking[],
  now = new Date(),
  locale: "vi" | "en" = "vi"
) {
  if (machine.status === "offline") {
    return {
      label: locale === "vi" ? "Tạm dừng hoạt động" : "Offline",
      detail:
        locale === "vi"
          ? "Thiết bị hiện đang tạm dừng hoạt động, không thể đặt lịch."
          : "This machine is not available for booking.",
      tone: "rose" as const,
      isAvailable: false,
    };
  }

  if (machine.status === "maintenance_pending") {
    return {
      label: locale === "vi" ? "Chờ bảo trì kỹ thuật" : "Maintenance pending",
      detail:
        locale === "vi"
          ? "Thiết bị đang chờ bảo trì, cần xác nhận từ kỹ thuật viên."
          : "Booking may require technician confirmation.",
      tone: "amber" as const,
      isAvailable: false,
    };
  }

  const active = bookings.find(
    (booking) =>
      booking.machineId === machine.id &&
      new Date(booking.endsAt) > now &&
      (booking.status === "active" ||
        (booking.status === "scheduled" && new Date(booking.startsAt) <= now)),
  );

  if (active) {
    const endFormatted = formatTime(new Date(active.endsAt), locale);
    return {
      label:
        active.status === "active"
          ? locale === "vi"
            ? "Đang trong ca sử dụng"
            : "In use now"
          : locale === "vi"
          ? "Đã đặt trước (Đang trong giờ)"
          : "Booked now",
      detail:
        locale === "vi"
          ? `Thời gian kết thúc ca: ${endFormatted}`
          : `Until ${endFormatted}`,
      tone: "blue" as const,
      booking: active,
      isAvailable: false,
    };
  }

  const next = bookings
    .filter(
      (booking) =>
        booking.machineId === machine.id &&
        booking.status === "scheduled" &&
        new Date(booking.startsAt) > now
    )
    .sort(
      (a, b) =>
        new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
    )[0];

  return {
    label: locale === "vi" ? "Sẵn sàng (Trống giờ)" : "Available now",
    detail: next
      ? locale === "vi"
        ? `Lịch tiếp theo: ${formatDateTime(new Date(next.startsAt), locale)}`
        : `Next booking ${formatDateTime(new Date(next.startsAt), locale)}`
      : locale === "vi"
      ? "Hiện tại không có lịch đặt tiếp theo (Máy đang trống)."
      : "No upcoming booking found.",
    tone: "emerald" as const,
    booking: next,
    isAvailable: true,
  };
}

export function statusToneClasses(tone: "emerald" | "blue" | "amber" | "rose") {
  const styles = {
    emerald: "border-emerald-200 bg-emerald-50 text-emerald-950",
    blue: "border-blue-200 bg-blue-50 text-blue-950",
    amber: "border-amber-200 bg-amber-50 text-amber-950",
    rose: "border-rose-200 bg-rose-50 text-rose-950",
  };

  return styles[tone];
}

export function getDynamicStatus(machine: Machine, bookings: Booking[], now = new Date()) {
  const summary = machineStatusSummary(machine, bookings, now);
  if (summary.tone === "rose") return "offline";
  if (summary.tone === "amber") return "maintenance_pending";
  if (summary.tone === "blue") {
    return summary.booking?.status === "active" ? "in_use" : "booked";
  }
  return "available";
}



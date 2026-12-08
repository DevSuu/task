"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { CalendarDays, Clock, Plus, Lock, ChevronLeft, ChevronRight, AlertCircle, Check, X } from "lucide-react";
import { AvailabilityMap } from "@/components/calendar-filters";
import { StatusBadge } from "@/components/status-badge";
import { MachineImageShowcase } from "@/components/machine-image-showcase";
import { getDynamicStatus } from "@/lib/machine-status";
import { canActForUser } from "@/lib/access";
import { consumableWarnings, findConflicts, hasValidTraining } from "@/lib/scheduling";
import type { AppData } from "@/lib/types";
import { toast } from "react-hot-toast";

interface MachinesCalendarClientProps {
  data: AppData & { currentUser: any };
  defaultStartStr: string;
  defaultEndStr: string;
  currentDateStr: string;
}

export function MachinesCalendarClient({ data, defaultStartStr, defaultEndStr, currentDateStr }: MachinesCalendarClientProps) {
  const { t, language } = useLanguage();
  const now = new Date();
  const displayDateStr = now.toLocaleDateString(language === "vi" ? "vi-VN" : "en-US", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "long",
    day: "numeric"
  });

  const searchParams = useSearchParams();
  const router = useRouter();
  const targetMachineId = searchParams.get("machine");

  // Tìm máy theo ID
  const singleMachine = targetMachineId ? data.machines.find((m) => m.id === targetMachineId) : null;
  const machineNotFound = targetMachineId && !singleMachine;

  // Khởi tạo State quản lý máy, thời gian nhập liệu, và chế độ xem lịch
  const [formMachineId, setFormMachineId] = useState(singleMachine?.id || (targetMachineId ? "" : (data.machines[0]?.id ?? "")));
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [selectedSlotRange, setSelectedSlotRange] = useState<{
    machineId: string;
    startsAt: string;
    endsAt: string;
  } | null>(null);
  const [hasConflict, setHasConflict] = useState(false);
  const [waitlistBusy, setWaitlistBusy] = useState(false);

  const submitWaitlist = async (machineId: string, desiredStartsAt: string, desiredEndsAt: string) => {
    if (!machineId || !desiredStartsAt || !desiredEndsAt) return;
    setWaitlistBusy(true);
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ machineId, desiredStartsAt, desiredEndsAt }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(
          language === "vi"
            ? "Đã đăng ký Hàng chờ thành công! Hệ thống sẽ thông báo ngay khi khung giờ này trống."
            : "Joined waitlist! You will be notified if this slot opens up."
        );
        setBookingModal(null);
      } else {
        toast.error(body.error || (language === "vi" ? "Không thể đăng ký hàng chờ." : "Unable to join waitlist."));
      }
    } catch {
      toast.error(language === "vi" ? "Lỗi kết nối máy chủ." : "Server connection error.");
    } finally {
      setWaitlistBusy(false);
    }
  };
  const [calendarView, setCalendarView] = useState<"Day" | "Week" | "Month">("Week");
  const [weekOffset, setWeekOffset] = useState<number>(0);
  const [activeTab, setActiveTab] = useState<"upcoming" | "history">("upcoming");
  const [bookingModal, setBookingModal] = useState<{
    isOpen: boolean;
    machineId: string;
    day: Date;
    startHour: number;
    endHour: number;
    isMultiDay: boolean;
    endDay: Date;
  } | null>(null);

  const currentSelectedMachine = data.machines.find((m) => m.id === formMachineId);
  const currentUser = data.currentUser;
  const currentUserProfile = data.profiles.find((p) => p.id === currentUser?.id);
  const displayName = currentUserProfile?.fullName || currentUser?.name || currentUser?.email || "Logged-in User";

  const myBookings = data.bookings.filter((b) => b.userId === currentUser?.id);

  const myUpcomingBookings = myBookings.filter((b) => {
    return b.status === "scheduled" && new Date(b.startsAt).getTime() > Date.now() - 5 * 60 * 1000;
  });

  const myHistoryBookings = myBookings.filter((b) => {
    const isScheduledPast = b.status === "scheduled" && new Date(b.startsAt).getTime() <= Date.now() - 5 * 60 * 1000;
    return b.status === "completed" || b.status === "canceled" || b.status === "active" || isScheduledPast;
  });

  const handleCancelBooking = async (bookingId: string) => {
    if (!window.confirm(language === "vi" ? "Bạn có chắc chắn muốn hủy lịch đặt này không?" : "Are you sure you want to cancel this booking?")) {
      return;
    }
    try {
      const res = await fetch(`/api/bookings/${bookingId}/cancel`, {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Content-Type": "application/json"
        }
      });
      if (res.ok) {
        toast.success(language === "vi" ? "Đã hủy lịch đặt thành công." : "Booking canceled successfully.");
        router.refresh();
        window.location.reload();
      } else {
        const errData = await res.json();
        toast.error(errData.error || (language === "vi" ? "Không thể hủy lịch đặt." : "Could not cancel booking."));
      }
    } catch (err) {
      console.error(err);
      toast.error(language === "vi" ? "Lỗi kết nối máy chủ." : "Server connection error.");
    }
  };

  const selectTimeSlot = (date: Date, hour: number) => {
    handleCellClick(date, hour);
  };

  const expectedHours = currentSelectedMachine && startsAt && endsAt
    ? Math.max(0, (new Date(endsAt).getTime() - new Date(startsAt).getTime()) / 3_600_000)
    : 2;

  const trainingOk = currentUser && currentSelectedMachine ? hasValidTraining(currentUser.id, currentSelectedMachine, data.trainingRecords) : false;
  const stockWarnings = currentSelectedMachine ? consumableWarnings(currentSelectedMachine.id, data.consumables, expectedHours) : [];
  const requesterOptions = data.profiles.filter((profile) => currentUser && canActForUser(currentUser, profile.id, data.profiles));

  // Tự động kiểm tra xung đột thời gian thực
  useEffect(() => {
    if (!currentSelectedMachine || !startsAt || !endsAt) {
      setHasConflict(false);
      return;
    }
    const startD = new Date(startsAt);
    const endD = new Date(endsAt);
    if (isNaN(startD.getTime()) || isNaN(endD.getTime()) || startD >= endD) {
      setHasConflict(false);
      return;
    }
    const conflicts = findConflicts(
      { machineId: currentSelectedMachine.id, startsAt: startD.toISOString(), endsAt: endD.toISOString() },
      data.bookings,
      data.buffers,
    );
    setHasConflict(conflicts.hasConflict);
  }, [startsAt, endsAt, formMachineId, data.bookings, data.buffers, currentSelectedMachine]);

  // Chỉ số thời gian hiện tại cho chế độ xem ngày (từ 07:00 đến 22:00 -> 15 tiếng = 900 phút)
  const [currentMinutes, setCurrentMinutes] = useState<number | null>(null);
  useEffect(() => {
    const updateTime = () => {
      const systemNow = new Date();
      const mins = systemNow.getHours() * 60 + systemNow.getMinutes() - 420; // 420 là 07:00 sáng
      if (mins >= 0 && mins <= 900) {
        setCurrentMinutes(mins);
      } else {
        setCurrentMinutes(null);
      }
    };
    updateTime();
    const interval = setInterval(updateTime, 60000);
    return () => clearInterval(interval);
  }, []);

  // Các hàm hỗ trợ tính toán ngày và so sánh
  const isSameDay = (d1: Date, d2: Date) => {
    return d1.getFullYear() === d2.getFullYear() &&
           d1.getMonth() === d2.getMonth() &&
           d1.getDate() === d2.getDate();
  };

  const getMondayOfWeek = (date: Date) => {
    const d = new Date(date);
    const day = d.getDay(); // 0 is Sunday, 1 is Monday
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    d.setDate(diff);
    d.setHours(0, 0, 0, 0);
    return d;
  };

  const getWeekDays = (offset: number) => {
    const monday = getMondayOfWeek(now);
    monday.setDate(monday.getDate() + offset * 7);
    const days: Date[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      days.push(d);
    }
    return days;
  };

  const TIME_SLOTS = [
    { hour: 7, label: "07:00 - 08:00" },
    { hour: 8, label: "08:00 - 09:00" },
    { hour: 9, label: "09:00 - 10:00" },
    { hour: 10, label: "10:00 - 11:00" },
    { hour: 11, label: "11:00 - 12:00" },
    { hour: 12, label: "12:00 - 13:00" },
    { hour: 13, label: "13:00 - 14:00" },
    { hour: 14, label: "14:00 - 15:00" },
    { hour: 15, label: "15:00 - 16:00" },
    { hour: 16, label: "16:00 - 17:00" },
    { hour: 17, label: "17:00 - 18:00" },
    { hour: 18, label: "18:00 - 19:00" },
    { hour: 19, label: "19:00 - 20:00" },
    { hour: 20, label: "20:00 - 21:00" },
  ];

  const toLocalIso = (d: Date): string => {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const min = String(d.getMinutes()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
  };

  const openBookingModal = (day: Date, hour: number, machineId?: string) => {
    const targetMid = machineId || formMachineId || (data.machines[0]?.id ?? "");
    setBookingModal({
      isOpen: true,
      machineId: targetMid,
      day: new Date(day),
      startHour: hour,
      endHour: Math.min(21, hour + 2),
      isMultiDay: false,
      endDay: new Date(day),
    });
  };

  const openFullDayModal = (day: Date, machineId?: string) => {
    const targetMid = machineId || formMachineId || (data.machines[0]?.id ?? "");
    setBookingModal({
      isOpen: true,
      machineId: targetMid,
      day: new Date(day),
      startHour: 7,
      endHour: 21,
      isMultiDay: false,
      endDay: new Date(day),
    });
  };

  const handleCellClick = (date: Date, hour: number, machineId?: string) => {
    openBookingModal(date, hour, machineId);
  };

  const handleSelectFullDay = (day: Date, machineId?: string) => {
    openFullDayModal(day, machineId);
  };

  const handleSetDurationHours = (hours: number) => {
    const base = startsAt ? new Date(startsAt) : new Date();
    const end = new Date(base.getTime() + hours * 3_600_000);
    const sIso = toLocalIso(base);
    const eIso = toLocalIso(end);
    setStartsAt(sIso);
    setEndsAt(eIso);
    setSelectedSlotRange({
      machineId: formMachineId,
      startsAt: sIso,
      endsAt: eIso,
    });
    toast.success(
      language === "vi"
        ? `Đã chọn thời lượng: ${hours} tiếng`
        : `Set duration: ${hours} hours`
    );
  };

  const handleSetFullDay = () => {
    const base = startsAt ? new Date(startsAt) : new Date();
    const start = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 7, 0, 0);
    const end = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 21, 0, 0);
    const sIso = toLocalIso(start);
    const eIso = toLocalIso(end);
    setStartsAt(sIso);
    setEndsAt(eIso);
    setSelectedSlotRange({
      machineId: formMachineId,
      startsAt: sIso,
      endsAt: eIso,
    });
    toast.success(
      language === "vi"
        ? `Đã chọn cả ngày (07:00 - 21:00)`
        : `Selected full day (07:00 - 21:00)`
    );
  };

  const modalTargetMachine = data.machines.find(
    (m) => m.id === (bookingModal?.machineId || formMachineId)
  );

  const modalStartDateTime = bookingModal
    ? new Date(
        bookingModal.day.getFullYear(),
        bookingModal.day.getMonth(),
        bookingModal.day.getDate(),
        bookingModal.startHour,
        0,
        0
      )
    : null;

  const modalEndDateTime = bookingModal
    ? new Date(
        bookingModal.isMultiDay
          ? bookingModal.endDay.getFullYear()
          : bookingModal.day.getFullYear(),
        bookingModal.isMultiDay
          ? bookingModal.endDay.getMonth()
          : bookingModal.day.getMonth(),
        bookingModal.isMultiDay
          ? bookingModal.endDay.getDate()
          : bookingModal.day.getDate(),
        bookingModal.endHour,
        0,
        0
      )
    : null;

  const modalConflicts =
    bookingModal && modalStartDateTime && modalEndDateTime && modalTargetMachine
      ? findConflicts(
          {
            machineId: modalTargetMachine.id,
            startsAt: modalStartDateTime.toISOString(),
            endsAt: modalEndDateTime.toISOString(),
          },
          data.bookings,
          data.buffers
        )
      : { hasConflict: false, conflicts: [] };

  const modalTotalHours =
    modalStartDateTime && modalEndDateTime && modalEndDateTime > modalStartDateTime
      ? Math.round(
          ((modalEndDateTime.getTime() - modalStartDateTime.getTime()) / 3_600_000) * 10
        ) / 10
      : 0;

  const handleConfirmModal = () => {
    if (!bookingModal || !modalStartDateTime || !modalEndDateTime) return;
    if (modalEndDateTime <= modalStartDateTime) {
      toast.error(
        language === "vi"
          ? "Thời gian kết thúc phải sau thời gian bắt đầu."
          : "End time must be after start time."
      );
      return;
    }
    if (modalConflicts.hasConflict) {
      toast.error(
        language === "vi"
          ? "Khung giờ này đang bị trùng lịch với ca khác! Vui lòng chọn giờ khác."
          : "This time slot conflicts with an existing booking."
      );
      return;
    }

    const sIso = toLocalIso(modalStartDateTime);
    const eIso = toLocalIso(modalEndDateTime);
    setStartsAt(sIso);
    setEndsAt(eIso);
    if (bookingModal.machineId) {
      setFormMachineId(bookingModal.machineId);
    }
    setSelectedSlotRange({
      machineId: bookingModal.machineId,
      startsAt: sIso,
      endsAt: eIso,
    });
    setBookingModal(null);

    toast.success(
      language === "vi"
        ? `Đã chọn khung giờ thành công (${modalTotalHours} giờ)!`
        : `Selected slot successfully (${modalTotalHours} hours)!`
    );

    const formEl = document.getElementById("booking-form-panel");
    if (formEl) {
      formEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // Thuật toán cột để tránh xếp chồng các lịch đặt trùng giờ trong chế độ Ngày
  const getTimelineLayout = (bookings: any[], viewDate: Date) => {
    const startOfViewDay = new Date(viewDate);
    startOfViewDay.setHours(7, 0, 0, 0);

    const endOfViewDay = new Date(viewDate);
    endOfViewDay.setHours(22, 0, 0, 0);

    const sorted = bookings
      .map((b) => {
        const start = new Date(b.startsAt);
        const end = new Date(b.endsAt);
        
        if (start >= endOfViewDay || end <= startOfViewDay) {
          return null;
        }

        const startMin = start < startOfViewDay 
          ? 0 
          : Math.max(0, start.getHours() * 60 + start.getMinutes() - 420);

        const endMin = end > endOfViewDay 
          ? 900 
          : Math.min(900, end.getHours() * 60 + end.getMinutes() - 420);

        return { booking: b, startMin, endMin };
      })
      .filter((item): item is { booking: any; startMin: number; endMin: number } => item !== null && item.endMin > item.startMin)
      .sort((a, b) => a.startMin - b.startMin);

    const columns: typeof sorted[] = [];
    sorted.forEach((item) => {
      let colIndex = 0;
      while (colIndex < columns.length) {
        const hasOverlap = columns[colIndex].some((b) => {
          return Math.max(b.startMin, item.startMin) < Math.min(b.endMin, item.endMin);
        });
        if (!hasOverlap) {
          break;
        }
        colIndex++;
      }
      if (colIndex === columns.length) {
        columns.push([]);
      }
      columns[colIndex].push(item);
    });

    return sorted.map((item) => {
      const colIndex = columns.findIndex((col) => col.includes(item));
      const totalCols = columns.length;
      return {
        ...item,
        colIndex,
        totalCols: totalCols || 1,
      };
    });
  };

  // Kiểm tra lỗi hợp lệ client-side
  const getValidationError = () => {
    if (machineNotFound) {
      return (t.equipment as any).machineNotFound || "Không tìm thấy thiết bị";
    }
    if (!formMachineId || !currentSelectedMachine) {
      return "Vui lòng chọn thiết bị.";
    }
    if (!startsAt || !endsAt) {
      return language === "vi" ? "Vui lòng chọn khung giờ trên lịch tuần để đặt máy." : "Please select a time slot on the calendar.";
    }
    const startD = new Date(startsAt);
    const endD = new Date(endsAt);
    if (isNaN(startD.getTime()) || isNaN(endD.getTime())) {
      return "Thời gian nhập vào không hợp lệ.";
    }
    if (startD >= endD) {
      return "Thời gian kết thúc phải sau thời gian bắt đầu.";
    }
    if (startD.getTime() < Date.now() - 60000) {
      return "Thời gian bắt đầu không thể ở thời điểm đã qua. Vui lòng chọn thời gian từ hiện tại trở đi.";
    }
    if (hasConflict) {
      return t.equipment?.slotConflictWarning || "Khung thời gian xem trước bị trùng với lịch đặt hoặc thời gian đệm khác.";
    }
    return null;
  };

  const validationError = getValidationError();

  // Hiển thị giao diện lỗi nếu không tìm thấy thiết bị khi truyền ID qua query param
  if (machineNotFound) {
    return (
      <div className="eq-panel" style={{ padding: '2.5rem', textAlign: 'center', maxWidth: '600px', margin: '4rem auto', border: '1px solid rgba(239, 68, 68, 0.2)', backgroundColor: 'rgba(239, 68, 68, 0.05)' }}>
        <h2 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: '#ef4444', marginBottom: '1rem' }}>
          {(t.equipment as any).machineNotFound || "Không tìm thấy thiết bị"}
        </h2>
        <p style={{ color: '#94a3b8', fontSize: '0.875rem', marginBottom: '1.5rem' }}>
          Thiết bị với mã ID "{targetMachineId}" không tồn tại hoặc đã bị xóa khỏi hệ thống.
        </p>
        <Link href="/machines" className="eq-btn-primary" style={{ display: 'inline-flex', padding: '0.625rem 1.25rem', backgroundColor: '#f97316', color: '#fff', textDecoration: 'none', borderRadius: '0.375rem', fontWeight: 'bold', fontSize: '0.875rem', cursor: 'pointer' }}>
          Quay lại danh mục thiết bị
        </Link>
      </div>
    );
  }

  // Danh sách máy hiển thị lịch đặt
  const machinesToRender = singleMachine ? [singleMachine] : data.machines;

  // Render các thành phần hiển thị lịch trực quan
  const renderVisualCalendar = (machine: any) => {
    const machineBookings = data.bookings.filter((booking) => booking.machineId === machine.id);

    if (calendarView === "Day") {
      const HOURS = Array.from({ length: 16 }, (_, i) => {
        const hour = i + 7;
        return `${String(hour).padStart(2, "0")}:00`;
      });
      const timelineItems = getTimelineLayout(machineBookings, now);
      const maxCols = timelineItems.reduce((max, item) => Math.max(max, item.totalCols), 1);
      const minCalendarWidth = `${Math.max(480, maxCols * 180)}px`;

      return (
        <div style={{ width: '100%', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          <div style={{ display: 'flex', position: 'relative', border: '1px solid rgba(255, 255, 255, 0.05)', borderRadius: '0.5rem', backgroundColor: 'rgba(255, 255, 255, 0.01)', padding: '1rem 0', height: 'min(500px, 60vh)', overflowY: 'auto', width: '100%', minWidth: minCalendarWidth }}>
            {/* Hour Labels */}
            <div style={{ width: '60px', position: 'relative', height: '900px', marginRight: '0.75rem', boxSizing: 'border-box', flexShrink: 0 }}>
              {HOURS.map((hour, i) => (
                <div
                  key={hour}
                  style={{
                    position: 'absolute',
                    top: `${i * 60}px`,
                    transform: 'translateY(-50%)',
                    left: 0,
                    right: 0,
                    textAlign: 'right',
                    fontSize: '0.75rem',
                    color: '#64748b',
                    lineHeight: '1',
                  }}
                >
                  {hour}
                </div>
              ))}
            </div>

            {/* Grid and Booking Blocks */}
            <div style={{ flex: 1, position: 'relative', height: '900px', borderLeft: '1px solid rgba(255, 255, 255, 0.1)', marginRight: '1rem' }}>
              {/* Clickable Hour Lanes */}
              {Array.from({ length: 15 }).map((_, i) => {
                const hour = i + 7;
                return (
                  <div
                    key={`click-lane-${hour}`}
                    onClick={() => selectTimeSlot(now, hour)}
                    title={language === "vi" ? `Click để chọn khung giờ bắt đầu từ ${String(hour).padStart(2, "0")}:00` : `Click to select slot starting at ${String(hour).padStart(2, "0")}:00`}
                    style={{
                      position: 'absolute',
                      top: `${i * 60}px`,
                      height: '60px',
                      left: 0,
                      right: 0,
                      cursor: 'pointer',
                      zIndex: 1,
                      transition: 'background-color 0.2s',
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'rgba(249, 115, 22, 0.05)'}
                    onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                  />
                );
              })}

              {/* Horizontal Lines */}
              {Array.from({ length: 15 }).map((_, i) => (
                <div key={i} style={{ position: 'absolute', top: `${(i + 1) * 60}px`, left: 0, right: 0, height: '1px', borderBottom: '1px dashed rgba(255, 255, 255, 0.05)' }} />
              ))}

              {/* Current Time Indicator */}
              {currentMinutes !== null && (
                <div style={{ position: 'absolute', top: `${currentMinutes}px`, left: 0, right: 0, height: '2px', backgroundColor: '#ef4444', zIndex: 10, pointerEvents: 'none' }}>
                  <div style={{ position: 'absolute', left: '-4px', top: '-3px', width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#ef4444' }} />
                </div>
              )}

              {/* Booking Blocks */}
              {timelineItems.length === 0 ? (
                <div style={{ position: 'absolute', top: '20px', left: '20px', color: '#64748b', fontSize: '0.875rem' }}>
                  {t.equipment.noActiveBookingsToday || "No active bookings for today."}
                </div>
              ) : (
                timelineItems.map((item) => {
                  const isCurrentActive = item.booking.status === "active";
                  const startText = new Date(item.booking.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                  const endText = new Date(item.booking.endsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

                  return (
                    <Link
                      key={item.booking.id}
                      href={`/bookings/${item.booking.id}`}
                      style={{
                        position: 'absolute',
                        top: `${item.startMin}px`,
                        height: `${Math.max(25, item.endMin - item.startMin)}px`,
                        left: `${(item.colIndex / item.totalCols) * 90 + 5}%`,
                        width: `${(1 / item.totalCols) * 90 - 2}%`,
                        backgroundColor: item.booking.userId === currentUser?.id
                          ? (isCurrentActive ? 'rgba(16, 185, 129, 0.25)' : 'rgba(249, 115, 22, 0.25)')
                          : (isCurrentActive ? 'rgba(16, 185, 129, 0.12)' : 'rgba(249, 115, 22, 0.12)'),
                        borderLeft: isCurrentActive ? '4px solid #10b981' : '4px solid #f97316',
                        borderRight: '1px solid rgba(255, 255, 255, 0.05)',
                        borderTop: '1px solid rgba(255, 255, 255, 0.05)',
                        borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                        border: item.booking.userId === currentUser?.id ? '2px solid #fbbf24' : undefined,
                        borderRadius: '4px',
                        padding: '4px 8px',
                        color: '#fff',
                        textDecoration: 'none',
                        fontSize: '0.75rem',
                        overflow: 'hidden',
                        boxSizing: 'border-box',
                        zIndex: 2,
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                        gap: '1px',
                        transition: 'all 0.2s',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.backgroundColor = isCurrentActive ? 'rgba(16, 185, 129, 0.2)' : 'rgba(249, 115, 22, 0.2)';
                        e.currentTarget.style.transform = 'scale(1.01)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.backgroundColor = item.booking.userId === currentUser?.id
                          ? (isCurrentActive ? 'rgba(16, 185, 129, 0.25)' : 'rgba(249, 115, 22, 0.25)')
                          : (isCurrentActive ? 'rgba(16, 185, 129, 0.12)' : 'rgba(249, 115, 22, 0.12)');
                        e.currentTarget.style.transform = 'scale(1)';
                      }}
                    >
                      <div style={{ fontWeight: 'bold', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.booking.userId === currentUser?.id ? `[Bạn] ${item.booking.experimentNotes || "No notes"}` : item.booking.experimentNotes || "No notes"}
                      </div>
                      <div style={{ fontSize: '0.65rem', color: '#94a3b8' }}>
                        {startText} - {endText}
                      </div>
                    </Link>
                  );
                })
              )}
            </div>
          </div>
        </div>
      );
    }

    if (calendarView === "Week") {
      const weekDays = getWeekDays(weekOffset);
      const firstDay = weekDays[0];
      const lastDay = weekDays[6];
      const weekRangeStr = `${String(firstDay.getDate()).padStart(2, "0")}/${String(firstDay.getMonth() + 1).padStart(2, "0")}/${firstDay.getFullYear()} - ${String(lastDay.getDate()).padStart(2, "0")}/${String(lastDay.getMonth() + 1).padStart(2, "0")}/${lastDay.getFullYear()}`;
      const DAY_LABELS = language === "vi" 
        ? ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ Nhật"]
        : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem', width: '100%' }}>
          {/* Header điều hướng tuần & Chú giải */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            padding: '0.75rem 1rem',
            backgroundColor: 'rgba(255, 255, 255, 0.02)',
            borderRadius: '0.5rem',
            border: '1px solid rgba(255, 255, 255, 0.05)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setWeekOffset(prev => prev - 1)}
                className="eq-btn-primary"
                style={{
                  padding: '0.35rem 0.65rem',
                  minHeight: 'auto',
                  fontSize: '0.75rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                  backgroundColor: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  color: '#e2e8f0',
                  cursor: 'pointer'
                }}
                title={language === "vi" ? "Xem tuần trước" : "Previous week"}
              >
                <ChevronLeft style={{ width: '0.85rem', height: '0.85rem' }} />
                <span>{language === "vi" ? "Tuần trước" : "Prev"}</span>
              </button>
              <button
                type="button"
                onClick={() => setWeekOffset(0)}
                className="eq-btn-primary"
                style={{
                  padding: '0.35rem 0.75rem',
                  minHeight: 'auto',
                  fontSize: '0.75rem',
                  backgroundColor: weekOffset === 0 ? '#f97316' : 'rgba(255,255,255,0.06)',
                  border: weekOffset === 0 ? 'none' : '1px solid rgba(255,255,255,0.1)',
                  color: '#fff',
                  cursor: 'pointer',
                  fontWeight: 600
                }}
              >
                {language === "vi" ? "Tuần này" : "Current Week"}
              </button>
              <button
                type="button"
                onClick={() => setWeekOffset(prev => prev + 1)}
                className="eq-btn-primary"
                style={{
                  padding: '0.35rem 0.65rem',
                  minHeight: 'auto',
                  fontSize: '0.75rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                  backgroundColor: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  color: '#e2e8f0',
                  cursor: 'pointer'
                }}
                title={language === "vi" ? "Xem tuần sau" : "Next week"}
              >
                <span>{language === "vi" ? "Tuần sau" : "Next"}</span>
                <ChevronRight style={{ width: '0.85rem', height: '0.85rem' }} />
              </button>
              <span style={{ fontSize: '0.825rem', fontWeight: 700, color: '#f8fafc', marginLeft: '0.35rem' }}>
                {weekRangeStr}
              </span>
            </div>

            {/* Chú giải trạng thái (Legend) */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap', fontSize: '0.72rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span style={{ width: '12px', height: '12px', borderRadius: '3px', backgroundColor: 'rgba(16, 185, 129, 0.4)', border: '1px solid #10b981' }} />
                <span style={{ color: '#34d399', fontWeight: 600 }}>{language === "vi" ? "Đang dùng" : "Active"}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span style={{ width: '12px', height: '12px', borderRadius: '3px', backgroundColor: 'rgba(249, 115, 22, 0.4)', border: '1px solid #f97316' }} />
                <span style={{ color: '#fb923c', fontWeight: 600 }}>{language === "vi" ? "Đã có lịch" : "Scheduled"}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span style={{ width: '12px', height: '12px', borderRadius: '3px', backgroundColor: 'rgba(251, 191, 36, 0.25)', border: '1.5px solid #fbbf24' }} />
                <span style={{ color: '#fde047', fontWeight: 600 }}>{language === "vi" ? "Ca của bạn" : "Your slot"}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span style={{ width: '12px', height: '12px', borderRadius: '3px', backgroundColor: 'rgba(56, 189, 248, 0.35)', border: '1.5px solid #38bdf8' }} />
                <span style={{ color: '#38bdf8', fontWeight: 600 }}>{language === "vi" ? "Đang chọn" : "Selected"}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span style={{ width: '12px', height: '12px', borderRadius: '3px', backgroundColor: 'rgba(255, 255, 255, 0.02)', border: '1px dashed rgba(16, 185, 129, 0.4)' }} />
                <span style={{ color: '#94a3b8', fontWeight: 500 }}>{language === "vi" ? "Trống" : "Available"}</span>
              </div>
            </div>
          </div>


          {/* Bảng thời khóa biểu 2D (Ma trận Ngày x Khung giờ) */}
          <div style={{
            width: '100%',
            overflowX: 'auto',
            WebkitOverflowScrolling: 'touch',
            borderRadius: '0.5rem',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            backgroundColor: '#0a0f1d'
          }}>
            <table className="dx-table" style={{ width: '100%', minWidth: '960px', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1.5px solid rgba(255, 255, 255, 0.1)', backgroundColor: 'rgba(255, 255, 255, 0.03)' }}>
                  {/* Cột Khung giờ */}
                  <th style={{
                    width: '105px',
                    padding: '0.75rem 0.5rem',
                    textAlign: 'center',
                    fontSize: '0.725rem',
                    fontWeight: 700,
                    color: '#94a3b8',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    borderRight: '1px solid rgba(255, 255, 255, 0.08)'
                  }}>
                    {language === "vi" ? "Khung giờ" : "Time Slot"}
                  </th>

                  {/* 7 Cột Ngày (Thứ 2 đến Chủ Nhật) */}
                  {weekDays.map((day, idx) => {
                    const isToday = isSameDay(day, now);
                    const dayName = DAY_LABELS[idx];
                    const dateStr = `${String(day.getDate()).padStart(2, "0")}/${String(day.getMonth() + 1).padStart(2, "0")}`;

                    return (
                      <th
                        key={day.toISOString()}
                        style={{
                          padding: '0.65rem 0.4rem',
                          textAlign: 'center',
                          borderRight: idx < 6 ? '1px solid rgba(255, 255, 255, 0.08)' : 'none',
                          backgroundColor: isToday ? 'rgba(249, 115, 22, 0.08)' : 'transparent',
                          borderTop: isToday ? '3px solid #f97316' : 'none',
                        }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px' }}>
                          <span style={{ fontSize: '0.85rem', fontWeight: 700, color: isToday ? '#f97316' : '#f8fafc' }}>
                            {dayName}
                          </span>
                          <span style={{ fontSize: '0.725rem', color: isToday ? '#f97316' : '#94a3b8', fontFamily: 'monospace' }}>
                            {dateStr}
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '3px', marginTop: '2px', flexWrap: 'wrap', justifyContent: 'center' }}>
                            {isToday && (
                              <span style={{
                                fontSize: '0.58rem',
                                padding: '1px 5px',
                                borderRadius: '4px',
                                backgroundColor: '#f97316',
                                color: '#fff',
                                fontWeight: 700,
                              }}>
                                {language === "vi" ? "Hôm nay" : "Today"}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleSelectFullDay(day, machine.id)}
                              title={language === "vi" ? `Đặt cả ngày ${dayName} (${dateStr}) từ 07:00 đến 21:00` : `Book full day ${dayName}`}
                              style={{
                                fontSize: '0.58rem',
                                padding: '1px 5px',
                                borderRadius: '4px',
                                backgroundColor: 'rgba(56, 189, 248, 0.15)',
                                border: '1px solid rgba(56, 189, 248, 0.35)',
                                color: '#38bdf8',
                                fontWeight: 600,
                                cursor: 'pointer',
                                whiteSpace: 'nowrap',
                                transition: 'all 0.15s ease'
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.backgroundColor = '#0284c7';
                                e.currentTarget.style.color = '#fff';
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.backgroundColor = 'rgba(56, 189, 248, 0.15)';
                                e.currentTarget.style.color = '#38bdf8';
                              }}
                            >
                              {language === "vi" ? "Cả ngày" : "Full day"}
                            </button>
                          </div>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {TIME_SLOTS.map((slot, sIdx) => (
                  <tr
                    key={slot.hour}
                    style={{
                      borderBottom: sIdx < TIME_SLOTS.length - 1 ? '1px solid rgba(255, 255, 255, 0.05)' : 'none',
                      height: '66px',
                    }}
                  >
                    {/* Cột hiển thị giờ */}
                    <td style={{
                      padding: '0.5rem',
                      textAlign: 'center',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      color: '#94a3b8',
                      fontFamily: 'monospace',
                      backgroundColor: 'rgba(255, 255, 255, 0.015)',
                      borderRight: '1px solid rgba(255, 255, 255, 0.08)',
                      verticalAlign: 'middle',
                      userSelect: 'none'
                    }}>
                      {slot.label}
                    </td>

                    {/* 7 Ô cho 7 ngày */}
                    {weekDays.map((day, dIdx) => {
                      const slotStart = new Date(day.getFullYear(), day.getMonth(), day.getDate(), slot.hour, 0, 0);
                      const slotEnd = new Date(day.getFullYear(), day.getMonth(), day.getDate(), slot.hour + 1, 0, 0);
                      const isToday = isSameDay(day, now);
                      const isPast = slotEnd.getTime() <= now.getTime();

                      const cellBookings = machineBookings.filter((b) => {
                        if (b.status === "canceled") return false;
                        const bStart = new Date(b.startsAt);
                        const bEnd = new Date(b.endsAt);
                        return bStart < slotEnd && bEnd > slotStart;
                      });

                      const hasBooking = cellBookings.length > 0;
                      const isSelectedSlot = Boolean(
                        selectedSlotRange &&
                        selectedSlotRange.machineId === machine.id &&
                        selectedSlotRange.startsAt &&
                        selectedSlotRange.endsAt &&
                        slotStart < new Date(selectedSlotRange.endsAt) &&
                        slotEnd > new Date(selectedSlotRange.startsAt)
                      );

                      return (
                        <td
                          key={`${day.toISOString()}-${slot.hour}`}
                          style={{
                            padding: '4px',
                            borderRight: dIdx < 6 ? '1px solid rgba(255, 255, 255, 0.05)' : 'none',
                            backgroundColor: isToday ? 'rgba(249, 115, 22, 0.015)' : 'transparent',
                            verticalAlign: 'top',
                            height: '66px',
                            boxSizing: 'border-box',
                          }}
                        >
                          {hasBooking ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', height: '100%' }}>
                              {cellBookings.map((b) => {
                                const isCurrentActive = b.status === "active";
                                const isOwn = b.userId === currentUser?.id;
                                const bStart = new Date(b.startsAt);
                                const bEnd = new Date(b.endsAt);
                                const startStr = bStart.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
                                const endStr = bEnd.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
                                const booker = data.profiles.find((p) => p.id === b.userId);
                                const bookerName = isOwn ? (language === "vi" ? "Bạn" : "You") : (booker?.fullName || "Người dùng");
                                const notes = b.experimentNotes || (isOwn ? "Ca của bạn" : "Đã đặt máy");

                                return (
                                  <Link
                                    key={b.id}
                                    href={`/bookings/${b.id}`}
                                    title={`${bookerName}: ${startStr} - ${endStr} (${notes})`}
                                    style={{
                                      display: 'flex',
                                      flexDirection: 'column',
                                      justifyContent: 'space-between',
                                      padding: '4px 6px',
                                      borderRadius: '5px',
                                      backgroundColor: isOwn
                                        ? (isCurrentActive ? 'rgba(16, 185, 129, 0.28)' : 'rgba(249, 115, 22, 0.28)')
                                        : (isCurrentActive ? 'rgba(16, 185, 129, 0.16)' : 'rgba(249, 115, 22, 0.16)'),
                                      borderLeft: isCurrentActive ? '3.5px solid #10b981' : '3.5px solid #f97316',
                                      border: isSelectedSlot 
                                        ? '2px solid #ef4444' 
                                        : isOwn ? '1.5px solid #fbbf24' : '1px solid rgba(255, 255, 255, 0.05)',
                                      textDecoration: 'none',
                                      color: '#fff',
                                      height: '100%',
                                      boxSizing: 'border-box',
                                      transition: 'all 0.15s ease',
                                    }}
                                    onMouseEnter={(e) => {
                                      e.currentTarget.style.transform = 'translateY(-1px)';
                                      e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,0,0,0.4)';
                                    }}
                                    onMouseLeave={(e) => {
                                      e.currentTarget.style.transform = 'translateY(0)';
                                      e.currentTarget.style.boxShadow = 'none';
                                    }}
                                  >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '2px' }}>
                                      <span style={{
                                        fontSize: '0.62rem',
                                        fontWeight: 800,
                                        textTransform: 'uppercase',
                                        color: isCurrentActive ? '#34d399' : '#fb923c',
                                      }}>
                                        {isCurrentActive ? (language === "vi" ? "Đang dùng" : "Active") : (language === "vi" ? "Đã đặt" : "Booked")}
                                      </span>
                                      {isSelectedSlot && (
                                        <span style={{ fontSize: '0.58rem', color: '#f87171', fontWeight: 800 }}>
                                          [Trùng lịch]
                                        </span>
                                      )}
                                      {isOwn && !isSelectedSlot && (
                                        <span style={{ fontSize: '0.6rem', color: '#fbbf24', fontWeight: 700, padding: '1px 4px', borderRadius: '3px', backgroundColor: 'rgba(251, 191, 36, 0.2)' }}>
                                          {language === "vi" ? "Bạn" : "You"}
                                        </span>
                                      )}
                                    </div>
                                    <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#f8fafc', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                      {startStr} - {endStr}
                                    </div>
                                    <div style={{ fontSize: '0.62rem', color: '#cbd5e1', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                      {bookerName}: {notes}
                                    </div>
                                  </Link>
                                );
                              })}
                            </div>
                          ) : isSelectedSlot ? (
                            <button
                              type="button"
                              onClick={() => openBookingModal(day, slot.hour, machine.id)}
                              title={language === "vi" ? "Khung giờ bạn đang chọn. Bấm để điều chỉnh giờ hoặc đổi ngày." : "Selected slot. Click to adjust."}
                              style={{
                                width: '100%',
                                height: '100%',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '2px',
                                background: 'linear-gradient(135deg, rgba(14, 165, 233, 0.25), rgba(59, 130, 246, 0.35))',
                                border: '1.5px solid #38bdf8',
                                borderRadius: '5px',
                                color: '#fff',
                                cursor: 'pointer',
                                boxShadow: '0 0 8px rgba(56, 189, 248, 0.3)',
                                padding: '2px',
                              }}
                            >
                              <span style={{ fontSize: '0.62rem', fontWeight: 800, textTransform: 'uppercase', color: '#bae6fd' }}>
                                {language === "vi" ? "Đang chọn" : "Selected"}
                              </span>
                              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#ffffff' }}>
                                {slot.label}
                              </span>
                            </button>
                          ) : isPast ? (
                            <div style={{
                              height: '100%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: '#475569',
                              fontSize: '0.65rem',
                              fontStyle: 'italic',
                              userSelect: 'none',
                            }}>
                              {language === "vi" ? "Đã qua" : "Past"}
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openBookingModal(day, slot.hour, machine.id)}
                              title={language === "vi" ? `Bấm để đặt khung giờ ${slot.label} ngày ${day.getDate()}/${day.getMonth() + 1}` : `Click to book slot ${slot.label}`}
                              style={{
                                width: '100%',
                                height: '100%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '2px',
                                background: 'rgba(16, 185, 129, 0.02)',
                                border: '1px dashed rgba(16, 185, 129, 0.25)',
                                borderRadius: '5px',
                                color: '#34d399',
                                fontSize: '0.72rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                                transition: 'all 0.15s ease',
                                padding: '2px',
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.backgroundColor = 'rgba(249, 115, 22, 0.15)';
                                e.currentTarget.style.borderColor = '#f97316';
                                e.currentTarget.style.color = '#fb923c';
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.backgroundColor = 'rgba(16, 185, 129, 0.02)';
                                e.currentTarget.style.borderColor = 'rgba(16, 185, 129, 0.25)';
                                e.currentTarget.style.color = '#34d399';
                              }}
                            >
                              <span>{language === "vi" ? "+ Đặt giờ" : "+ Book"}</span>
                            </button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (calendarView === "Month") {
      const getDaysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth();
      const totalDays = getDaysInMonth(currentYear, currentMonth);
      const firstDayIndex = (new Date(currentYear, currentMonth, 1).getDay() + 6) % 7; // Thứ 2 làm ngày đầu tuần

      const cells: (Date | null)[] = [];
      for (let i = 0; i < firstDayIndex; i++) {
        cells.push(null);
      }
      for (let i = 1; i <= totalDays; i++) {
        cells.push(new Date(currentYear, currentMonth, i));
      }

      const weekHeaders = language === "vi" ? ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] : ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

      return (
        <div style={{ width: '100%', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', border: '1px solid rgba(255, 255, 255, 0.05)', borderRadius: '0.5rem', backgroundColor: 'rgba(255, 255, 255, 0.01)', padding: '1rem', width: '100%', minWidth: '480px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '4px', textAlign: 'center', fontWeight: 'bold', fontSize: '0.75rem', color: '#64748b', borderBottom: '1px solid rgba(255, 255, 255, 0.05)', paddingBottom: '0.5rem' }}>
              {weekHeaders.map((h) => <div key={h}>{h}</div>)}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px' }}>
              {cells.map((cell, idx) => {
                if (!cell) {
                  return <div key={`empty-${idx}`} style={{ height: '55px', backgroundColor: 'transparent' }} />;
                }
                const isToday = isSameDay(cell, now);
                const cellBookings = data.bookings.filter(
                  (b) => b.machineId === machine.id && isSameDay(new Date(b.startsAt), cell)
                );

                return (
                  <div
                    key={cell.toISOString()}
                    onClick={() => {
                      const cellDate = cell;
                      const yyyy = cellDate.getFullYear();
                      const mm = String(cellDate.getMonth() + 1).padStart(2, "0");
                      const dd = String(cellDate.getDate()).padStart(2, "0");
                      
                      const currentStartStr = startsAt;
                      const currentEndStr = endsAt;
                      
                      const startHourPart = currentStartStr.split('T')[1] || "09:00";
                      const endHourPart = currentEndStr.split('T')[1] || "11:00";
                      
                      setStartsAt(`${yyyy}-${mm}-${dd}T${startHourPart}`);
                      setEndsAt(`${yyyy}-${mm}-${dd}T${endHourPart}`);
                      toast.success(language === "vi" ? `Đã chuyển ngày đặt sang: ${dd}/${mm}/${yyyy}` : `Selected booking date: ${dd}/${mm}/${yyyy}`);
                    }}
                    title={language === "vi" ? "Click để chọn ngày này" : "Click to select this day"}
                    style={{
                      height: '55px',
                      borderRadius: '4px',
                      border: isToday ? '1px solid #f97316' : '1px solid rgba(255, 255, 255, 0.02)',
                      backgroundColor: isToday ? 'rgba(249, 115, 22, 0.05)' : 'rgba(255, 255, 255, 0.02)',
                      padding: '4px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      boxSizing: 'border-box',
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.borderColor = 'rgba(249, 115, 22, 0.4)';
                      e.currentTarget.style.backgroundColor = 'rgba(249, 115, 22, 0.03)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.borderColor = isToday ? '#f97316' : 'rgba(255, 255, 255, 0.02)';
                      e.currentTarget.style.backgroundColor = isToday ? 'rgba(249, 115, 22, 0.05)' : 'rgba(255, 255, 255, 0.02)';
                    }}
                  >
                    <span style={{ fontSize: '0.75rem', fontWeight: isToday ? 'bold' : 'normal', color: isToday ? '#f97316' : '#94a3b8' }}>
                      {cell.getDate()}
                    </span>
                    <div style={{ display: 'flex', gap: '2px', flexWrap: 'wrap', minHeight: '8px' }}>
                      {cellBookings.slice(0, 3).map((b) => {
                        const isOwnBooking = b.userId === currentUser?.id;
                        return (
                          <div
                            key={b.id}
                            title={`${isOwnBooking ? '[Bạn] ' : ''}${b.experimentNotes}`}
                            style={{
                              width: '6px',
                              height: '6px',
                              borderRadius: '50%',
                              backgroundColor: isOwnBooking ? "#fbbf24" : (b.status === "active" ? "#10b981" : "#f97316"),
                              border: isOwnBooking ? "1px solid #ffffff" : undefined,
                            }}
                          />
                        );
                      })}
                      {cellBookings.length > 3 && (
                        <span style={{ fontSize: '0.55rem', color: '#64748b', lineHeight: '1' }}>+</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      );
    }
  };

  return (
    <>
      {singleMachine && (
        <div style={{ marginBottom: '1rem' }}>
          <Link 
            href={`/machines/${singleMachine.slug}`} 
            style={{ 
              display: 'inline-flex', 
              alignItems: 'center', 
              gap: '0.5rem', 
              textDecoration: 'none', 
              padding: '0.5rem 1rem', 
              borderRadius: '0.375rem', 
              backgroundColor: 'rgba(255, 255, 255, 0.05)', 
              color: '#fff', 
              border: '1px solid rgba(255, 255, 255, 0.1)',
              fontSize: '0.875rem',
              fontWeight: 600,
              transition: 'background 0.2s'
            }}
            onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.1)'}
            onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.05)'}
          >
            ← {(t.equipment as any).backToProfile || "Quay lại trang chi tiết máy"}
          </Link>
        </div>
      )}

      <div className="eq-title-section eq-title-section-flex">
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
          <h1 className="eq-title">
            {singleMachine ? `Đặt lịch máy: ${singleMachine.name}` : t.equipment.calendarTitle}
          </h1>
          <p className="eq-subtitle">
            {singleMachine ? `Lịch đặt chỗ và đăng ký sử dụng dành riêng cho thiết bị ${singleMachine.name}.` : t.equipment.calendarSubtitle}
          </p>
        </div>
        <div style={{ display: 'flex', borderRadius: '0.5rem', backgroundColor: 'rgba(255, 255, 255, 0.05)', border: '1px solid rgba(255, 255, 255, 0.1)', padding: '0.25rem', width: 'fit-content' }}>
          {["Week", "Day", "Month"].map((view) => (
            <button 
              key={view} 
              onClick={() => setCalendarView(view as any)}
              className={`eq-btn-view-toggle ${view === calendarView ? "active" : ""}`}
            >
              {view === "Day" ? (t.calendar.dayMode || "Ngày") : view === "Week" ? (t.calendar.weekMode || "Tuần") : (t.calendar.monthMode || "Tháng")}
            </button>
          ))}
        </div>
      </div>

      {!singleMachine && (
        <div style={{ marginBottom: '1.5rem' }}>
          <AvailabilityMap machines={data.machines} bookings={data.bookings} orgUnits={data.orgUnits} />
        </div>
      )}

      <div className="eq-layout-sidebar">
        {singleMachine ? (
          <section className="eq-panel">
            <div className="eq-panel-title-bar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <CalendarDays className="eq-nav-icon" />
                <h2 className="eq-panel-title">{displayDateStr}</h2>
              </div>
              <StatusBadge status={getDynamicStatus(singleMachine, data.bookings)} />
            </div>
            <div style={{ marginTop: '1rem' }}>
              {renderVisualCalendar(singleMachine)}
            </div>
          </section>
        ) : (
          <section className="eq-panel">
            <div className="eq-panel-title-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <CalendarDays className="eq-nav-icon" />
                <h2 className="eq-panel-title">{displayDateStr}</h2>
              </div>
            </div>
            <div className="eq-list-bookings">
              {machinesToRender.map((machine) => {
                return (
                  <div key={machine.id} className="eq-booking-row">
                    <div className="eq-booking-row-header" style={{ marginBottom: '1rem' }}>
                      <div>
                        <p className="eq-card-title" style={{ fontSize: '0.875rem' }}>{machine.name}</p>
                        <p className="eq-card-subtitle" style={{ fontSize: '0.75rem' }}>{machine.location}</p>
                      </div>
                      <StatusBadge status={getDynamicStatus(machine, data.bookings)} />
                    </div>
                    <div className="eq-booking-divider-list">
                      {renderVisualCalendar(machine)}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <aside style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Lịch đặt của tôi (My Bookings) Panel */}
          {currentUser && (
            <section className="eq-panel" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', padding: '1.25rem' }}>
              <div className="eq-panel-title-bar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255, 255, 255, 0.05)', paddingBottom: '0.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <CalendarDays className="eq-nav-icon" style={{ color: '#fbbf24' }} />
                  <h2 className="eq-panel-title" style={{ fontSize: '1rem' }}>
                    {language === "vi" ? "Lịch đặt của tôi" : "My Bookings"}
                  </h2>
                </div>
                {/* Tabs inside panel */}
                <div style={{ display: 'flex', gap: '4px', backgroundColor: 'rgba(255, 255, 255, 0.05)', padding: '2px', borderRadius: '4px' }}>
                  <button
                    type="button"
                    onClick={() => setActiveTab("upcoming")}
                    style={{
                      padding: '2px 8px',
                      fontSize: '0.7rem',
                      border: 'none',
                      borderRadius: '3px',
                      backgroundColor: activeTab === "upcoming" ? 'rgba(251, 191, 36, 0.2)' : 'transparent',
                      color: activeTab === "upcoming" ? '#fbbf24' : '#94a3b8',
                      cursor: 'pointer',
                      fontWeight: 600,
                      transition: 'all 0.15s'
                    }}
                  >
                    {language === "vi" ? "Sắp tới" : "Upcoming"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("history")}
                    style={{
                      padding: '2px 8px',
                      fontSize: '0.7rem',
                      border: 'none',
                      borderRadius: '3px',
                      backgroundColor: activeTab === "history" ? 'rgba(251, 191, 36, 0.2)' : 'transparent',
                      color: activeTab === "history" ? '#fbbf24' : '#94a3b8',
                      cursor: 'pointer',
                      fontWeight: 600,
                      transition: 'all 0.15s'
                    }}
                  >
                    {language === "vi" ? "Lịch sử" : "History"}
                  </button>
                </div>
              </div>

              {/* Booking Cards List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.50rem', maxHeight: '280px', overflowY: 'auto', paddingRight: '2px' }}>
                {(activeTab === "upcoming" ? myUpcomingBookings : myHistoryBookings).length === 0 ? (
                  <p style={{ margin: '1rem 0', fontSize: '0.75rem', color: '#64748b', textAlign: 'center' }}>
                    {language === "vi" ? "Không có lịch đặt nào." : "No bookings found."}
                  </p>
                ) : (
                  (activeTab === "upcoming" ? myUpcomingBookings : myHistoryBookings).map((booking) => {
                    const machine = data.machines.find((m) => m.id === booking.machineId);
                    const startsD = new Date(booking.startsAt);
                    const endsD = new Date(booking.endsAt);
                    const timeStr = `${startsD.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })} ${startsD.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} - ${endsD.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`;
                    
                    return (
                      <div
                        key={booking.id}
                        style={{
                          padding: '0.75rem',
                          borderRadius: '0.375rem',
                          backgroundColor: 'rgba(255, 255, 255, 0.02)',
                          border: '1px solid rgba(255, 255, 255, 0.05)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.375rem'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                          <span style={{ fontSize: '0.75rem', fontWeight: 'bold', color: '#f8fafc', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {machine?.name || "Thiết bị không rõ"}
                          </span>
                          
                          {/* Mini Badge */}
                          <span
                            style={{
                              padding: '2px 6px',
                              borderRadius: '3px',
                              fontSize: '0.6rem',
                              fontWeight: 700,
                              textTransform: 'uppercase',
                              backgroundColor: 
                                booking.status === 'active' ? 'rgba(16, 185, 129, 0.15)' :
                                booking.status === 'scheduled' ? 'rgba(59, 130, 246, 0.15)' :
                                booking.status === 'canceled' ? 'rgba(239, 68, 68, 0.15)' : 'rgba(148, 163, 184, 0.15)',
                              color: 
                                booking.status === 'active' ? '#34d399' :
                                booking.status === 'scheduled' ? '#60a5fa' :
                                booking.status === 'canceled' ? '#f87171' : '#cbd5e1'
                            }}
                          >
                            {booking.status === 'active' ? (language === "vi" ? "Đang dùng" : "Active") :
                             booking.status === 'scheduled' ? (language === "vi" ? "Lên lịch" : "Scheduled") :
                             booking.status === 'canceled' ? (language === "vi" ? "Đã hủy" : "Canceled") : booking.status}
                          </span>
                        </div>

                        <div style={{ fontSize: '0.7rem', color: '#94a3b8', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                          <CalendarDays style={{ width: '0.8rem', height: '0.8rem', color: '#94a3b8' }} />
                          <span>{timeStr}</span>
                        </div>

                        {booking.experimentNotes && (
                          <div style={{ fontSize: '0.7rem', color: '#fbbf24', fontStyle: 'italic', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {booking.experimentNotes}
                          </div>
                        )}

                        {/* Actions block */}
                        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.25rem', borderTop: '1px solid rgba(255, 255, 255, 0.03)', paddingTop: '0.375rem' }}>
                          <Link
                            href={`/bookings/${booking.id}`}
                            style={{
                              flex: 1,
                              textAlign: 'center',
                              padding: '4px 0',
                              fontSize: '0.65rem',
                              borderRadius: '3px',
                              backgroundColor: 'rgba(255, 255, 255, 0.05)',
                              color: '#e2e8f0',
                              textDecoration: 'none',
                              fontWeight: 600,
                              border: '1px solid rgba(255, 255, 255, 0.08)',
                              transition: 'background 0.2s'
                            }}
                            onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.1)'}
                            onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.05)'}
                          >
                            {language === "vi" ? "Chi tiết" : "Details"}
                          </Link>
                          {booking.status === "scheduled" && (
                            <button
                              type="button"
                              onClick={() => handleCancelBooking(booking.id)}
                              style={{
                                flex: 1,
                                padding: '4px 0',
                                fontSize: '0.65rem',
                                borderRadius: '3px',
                                backgroundColor: 'rgba(239, 68, 68, 0.1)',
                                color: '#f87171',
                                border: '1px solid rgba(239, 68, 68, 0.2)',
                                cursor: 'pointer',
                                fontWeight: 600,
                                transition: 'all 0.2s'
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.2)';
                                e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.3)';
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.1)';
                                e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.2)';
                              }}
                            >
                              {language === "vi" ? "Hủy lịch" : "Cancel"}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          )}

          <section id="booking-form-panel" className="eq-panel">
            <div className="eq-panel-title-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Plus className="eq-nav-icon" />
                <h2 className="eq-panel-title">
                  {singleMachine ? `Đăng ký đặt máy: ${singleMachine.name}` : t.equipment.newReservation}
                </h2>
              </div>
            </div>
            <p className="eq-subtitle" style={{ fontSize: '0.75rem', marginTop: '0.5rem' }}>
              {t.equipment.reservationFormDesc}
            </p>
            <form action="/api/bookings" method="post" style={{ marginTop: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <label className="eq-form-label">
                {t.equipment.requester}
                <div className="eq-input" style={{ marginTop: '0.375rem', backgroundColor: 'rgba(255, 255, 255, 0.05)', color: '#34d399', border: '1px solid rgba(255, 255, 255, 0.1)', display: 'flex', alignItems: 'center', height: '42px', padding: '0 0.75rem', borderRadius: '0.375rem', fontWeight: 'bold' }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Lock style={{ width: '0.85rem', height: '0.85rem' }} /> {displayName}
                  </span>
                </div>
                <input type="hidden" name="userId" value={currentUser?.id || ""} />
                <span className="eq-form-hint">
                  {t.equipment.studentCCNotice}
                </span>
              </label>
              <label className="eq-form-label">
                {t.equipment.machine}
                {singleMachine ? (
                  <>
                    <div className="eq-input" style={{ marginTop: '0.375rem', backgroundColor: 'rgba(255, 255, 255, 0.05)', color: '#34d399', border: '1px solid rgba(255, 255, 255, 0.1)', display: 'flex', alignItems: 'center', height: '42px', padding: '0 0.75rem', borderRadius: '0.375rem', fontWeight: 'bold' }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Lock style={{ width: '0.85rem', height: '0.85rem' }} /> {singleMachine.name}
                      </span>
                    </div>
                    <input type="hidden" name="machineId" value={singleMachine.id} />
                  </>
                ) : (
                  <select
                    name="machineId"
                    value={formMachineId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setFormMachineId(nextId);
                      if (selectedSlotRange) {
                        setSelectedSlotRange({
                          ...selectedSlotRange,
                          machineId: nextId,
                        });
                      }
                    }}
                    className="eq-select"
                    style={{ marginTop: '0.375rem' }}
                  >
                    {data.machines.map((machine) => (
                      <option key={machine.id} value={machine.id} className="bg-[#1a1d2d]">{machine.name} ({machine.location})</option>
                    ))}
                  </select>
                )}
              </label>
              {(singleMachine || currentSelectedMachine) && (
                <MachineImageShowcase
                  machine={(singleMachine || currentSelectedMachine)!}
                  height={165}
                  variant="hero"
                  enableZoom
                />
              )}
              <div style={{ marginTop: '0.65rem', marginBottom: '0.25rem' }}>
                <div style={{ fontSize: '0.725rem', fontWeight: 700, color: '#94a3b8', marginBottom: '0.35rem' }}>
                  {language === "vi" ? "Cộng nhanh thời lượng:" : "Quick duration:"}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                  <button type="button" onClick={() => handleSetDurationHours(1)} className="eq-btn-primary" style={{ padding: '0.25rem 0.6rem', fontSize: '0.725rem', minHeight: 'auto', backgroundColor: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', color: '#e2e8f0', cursor: 'pointer' }}>+1h</button>
                  <button type="button" onClick={() => handleSetDurationHours(2)} className="eq-btn-primary" style={{ padding: '0.25rem 0.6rem', fontSize: '0.725rem', minHeight: 'auto', backgroundColor: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', color: '#e2e8f0', cursor: 'pointer' }}>+2h</button>
                  <button type="button" onClick={() => handleSetDurationHours(4)} className="eq-btn-primary" style={{ padding: '0.25rem 0.6rem', fontSize: '0.725rem', minHeight: 'auto', backgroundColor: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', color: '#e2e8f0', cursor: 'pointer' }}>+4h</button>
                  <button type="button" onClick={handleSetFullDay} className="eq-btn-primary" style={{ padding: '0.25rem 0.6rem', fontSize: '0.725rem', minHeight: 'auto', backgroundColor: 'rgba(249, 115, 22, 0.15)', border: '1px solid #f97316', color: '#fb923c', cursor: 'pointer', fontWeight: 600 }}>{language === "vi" ? "Cả ngày (07:00 - 21:00)" : "Full day"}</button>
                </div>
              </div>
              {selectedSlotRange && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.45rem 0.75rem', borderRadius: '4px', backgroundColor: 'rgba(56, 189, 248, 0.12)', border: '1px solid rgba(56, 189, 248, 0.3)', marginTop: '0.25rem' }}>
                  <span style={{ fontSize: '0.725rem', color: '#38bdf8', fontWeight: 600 }}>
                    {language === "vi" ? "Đã chọn khung giờ trên lịch" : "Time slot selected on calendar"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSlotRange(null);
                      setStartsAt("");
                      setEndsAt("");
                    }}
                    style={{
                      fontSize: '0.68rem',
                      padding: '2px 8px',
                      borderRadius: '3px',
                      backgroundColor: 'rgba(239, 68, 68, 0.18)',
                      border: '1px solid rgba(239, 68, 68, 0.35)',
                      color: '#fca5a5',
                      cursor: 'pointer',
                      fontWeight: 600,
                    }}
                  >
                    {language === "vi" ? "Bỏ chọn" : "Clear"}
                  </button>
                </div>
              )}
              <label className="eq-form-label">
                {t.equipment.startsAt}
                <input
                  name="startsAt"
                  type="datetime-local"
                  min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)}
                  value={startsAt}
                  onChange={(e) => {
                    const val = e.target.value;
                    setStartsAt(val);
                    if (val && endsAt && new Date(endsAt) > new Date(val)) {
                      setSelectedSlotRange({
                        machineId: formMachineId,
                        startsAt: val,
                        endsAt: endsAt,
                      });
                    } else if (!val) {
                      setSelectedSlotRange(null);
                    }
                  }}
                  className="eq-input"
                  style={{ marginTop: '0.375rem' }}
                />
              </label>
              <label className="eq-form-label">
                {t.equipment.endsAt}
                <input
                  name="endsAt"
                  type="datetime-local"
                  min={startsAt || new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)}
                  value={endsAt}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEndsAt(val);
                    if (startsAt && val && new Date(val) > new Date(startsAt)) {
                      setSelectedSlotRange({
                        machineId: formMachineId,
                        startsAt: startsAt,
                        endsAt: val,
                      });
                    } else if (!val) {
                      setSelectedSlotRange(null);
                    }
                  }}
                  className="eq-input"
                  style={{ marginTop: '0.375rem' }}
                />
                <span className="eq-form-hint">{t.equipment.multiDayHint}</span>
              </label>
              <label className="eq-form-label">
                {t.equipment.experimentNotes}
                <textarea
                  name="experimentNotes"
                  required
                  className="eq-textarea"
                  style={{ marginTop: '0.375rem' }}
                  defaultValue={language === "vi" ? "Thí nghiệm nghiên cứu tại phòng máy" : "Research experiment run"}
                />
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingTop: '0.75rem', borderTop: '1px solid rgba(255, 255, 255, 0.05)' }}>
                <label className="eq-checkbox-label">
                  <input name="consumablesConfirmed" type="checkbox" defaultChecked className="eq-checkbox" />
                  <span>{t.equipment.consumablesConfirmed}</span>
                </label>
                <label className="eq-checkbox-label">
                  <input name="trainingAcknowledged" type="checkbox" defaultChecked className="eq-checkbox" />
                  <span>{t.equipment.safetyWarningReviewed}</span>
                </label>
                <label className="eq-checkbox-label">
                  <input name="notificationAcknowledged" type="checkbox" defaultChecked className="eq-checkbox" />
                  <span>{t.equipment.notificationFlowUnderstood}</span>
                </label>
              </div>
              <button disabled={!currentUser || !!validationError} className="eq-btn-primary" style={{ marginTop: '0.5rem', opacity: (!!validationError) ? 0.5 : 1, cursor: (!!validationError) ? 'not-allowed' : 'pointer' }}>
                {t.equipment.createBookingBtn}
              </button>
              {currentUser && hasConflict && startsAt && endsAt && (
                <button
                  type="button"
                  disabled={waitlistBusy}
                  onClick={() => void submitWaitlist(singleMachine?.id || formMachineId, startsAt, endsAt)}
                  style={{
                    minHeight: '2.5rem',
                    borderRadius: '0.5rem',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    backgroundColor: 'rgba(56, 189, 248, 0.14)',
                    color: '#38bdf8',
                    fontWeight: 700,
                    fontSize: '0.8rem',
                    cursor: waitlistBusy ? 'not-allowed' : 'pointer',
                  }}
                >
                  {waitlistBusy
                    ? (language === "vi" ? "Đang đăng ký..." : "Joining...")
                    : (language === "vi" ? "🔔 Đăng ký Hàng chờ (Nhận tin khi trống ca)" : "🔔 Join Waitlist for This Slot")}
                </button>
              )}
            </form>
            {!currentUser && <p style={{ marginTop: '0.75rem', borderRadius: '0.375rem', backgroundColor: 'rgba(244, 63, 94, 0.1)', border: '1px solid rgba(244, 63, 94, 0.2)', padding: '0.5rem 0.75rem', fontSize: '0.75rem', color: '#fecdd3' }}>{t.equipment.guestBookingNotice}</p>}
          </section>

          <section className="eq-panel" style={{ borderColor: validationError ? 'rgba(239, 68, 68, 0.2)' : 'rgba(245, 158, 11, 0.2)', backgroundColor: validationError ? 'rgba(239, 68, 68, 0.05)' : 'rgba(245, 158, 11, 0.05)', color: validationError ? '#f87171' : '#fcd34d' }}>
            <h2 className="eq-panel-title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: validationError ? '#f87171' : '#fbbf24', fontSize: '0.875rem' }}>
              <Clock style={{ width: '1.25rem', height: '1.25rem' }} />
              {t.equipment.liveBookingChecks}
            </h2>
            {validationError ? (
              <p style={{ marginTop: '0.75rem', lineHeight: '1.5', fontSize: '0.75rem', fontWeight: 'bold' }}>
                {validationError}
              </p>
            ) : (
              <>
                <p style={{ marginTop: '0.75rem', lineHeight: '1.5', fontSize: '0.75rem' }}>{trainingOk ? t.equipment.trainingVerified : t.equipment.trainingMissingWarning}</p>
                <p style={{ marginTop: '0.5rem', lineHeight: '1.5', fontSize: '0.75rem' }}>{hasConflict ? t.equipment.slotConflictWarning : t.equipment.slotAvailable}</p>
                <p style={{ marginTop: '0.5rem', lineHeight: '1.5', fontSize: '0.75rem' }}>{t.equipment.earlyReleaseNotice}</p>
              </>
            )}
            {stockWarnings.map((warning) => (
              <p key={warning.consumable.id} style={{ marginTop: '0.5rem', lineHeight: '1.5', fontSize: '0.75rem', color: '#fca5a5' }}>{warning.message}</p>
            ))}
          </section>
        </aside>
      </div>

      {/* Quick Booking Modal */}
      {bookingModal && bookingModal.isOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            backgroundColor: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setBookingModal(null);
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '520px',
              maxHeight: '90dvh',
              overflowY: 'auto',
              backgroundColor: '#0f172a',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: '0.75rem',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7)',
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem',
            }}
          >
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid rgba(255, 255, 255, 0.08)', paddingBottom: '0.85rem' }}>
              <div>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: '#f8fafc', margin: 0 }}>
                  {language === "vi" ? "Đặt lịch sử dụng thiết bị" : "Reserve Equipment"}
                </h3>
                <p style={{ fontSize: '0.8rem', color: '#94a3b8', margin: '0.25rem 0 0 0' }}>
                  {modalTargetMachine?.name || (language === "vi" ? "Thiết bị" : "Machine")} &bull;{" "}
                  {bookingModal.day.toLocaleDateString(language === "vi" ? "vi-VN" : "en-US", {
                    weekday: "long",
                    year: "numeric",
                    month: "2-digit",
                    day: "2-digit",
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBookingModal(null)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#94a3b8',
                  cursor: 'pointer',
                  padding: '4px',
                  borderRadius: '4px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X style={{ width: '1.25rem', height: '1.25rem' }} />
              </button>
            </div>

            {/* Quick Duration Pills */}
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#94a3b8', marginBottom: '0.4rem' }}>
                {language === "vi" ? "Chọn nhanh thời lượng:" : "Quick duration:"}
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                {[1, 2, 3, 4].map((hours) => (
                  <button
                    key={hours}
                    type="button"
                    onClick={() => {
                      setBookingModal({
                        ...bookingModal,
                        endHour: Math.min(21, bookingModal.startHour + hours),
                        isMultiDay: false,
                        endDay: new Date(bookingModal.day),
                      });
                    }}
                    style={{
                      padding: '0.35rem 0.65rem',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      borderRadius: '4px',
                      border: '1px solid rgba(255, 255, 255, 0.12)',
                      backgroundColor: !bookingModal.isMultiDay && bookingModal.endHour - bookingModal.startHour === hours
                        ? 'rgba(56, 189, 248, 0.25)'
                        : 'rgba(255, 255, 255, 0.05)',
                      color: !bookingModal.isMultiDay && bookingModal.endHour - bookingModal.startHour === hours
                        ? '#38bdf8'
                        : '#e2e8f0',
                      cursor: 'pointer',
                    }}
                  >
                    {hours} {language === "vi" ? "tiếng" : "hrs"}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setBookingModal({
                      ...bookingModal,
                      startHour: 7,
                      endHour: 21,
                      isMultiDay: false,
                      endDay: new Date(bookingModal.day),
                    });
                  }}
                  style={{
                    padding: '0.35rem 0.65rem',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    borderRadius: '4px',
                    border: '1px solid #f97316',
                    backgroundColor: !bookingModal.isMultiDay && bookingModal.startHour === 7 && bookingModal.endHour === 21
                      ? 'rgba(249, 115, 22, 0.3)'
                      : 'rgba(249, 115, 22, 0.12)',
                    color: '#fb923c',
                    cursor: 'pointer',
                  }}
                >
                  {language === "vi" ? "Cả ngày (07:00 - 21:00)" : "Full day (07:00 - 21:00)"}
                </button>
              </div>
            </div>

            {/* Time selection grid */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#94a3b8', marginBottom: '0.35rem' }}>
                  {language === "vi" ? "Giờ bắt đầu:" : "Start Time:"}
                </label>
                <select
                  value={bookingModal.startHour}
                  onChange={(e) => {
                    const newStart = parseInt(e.target.value, 10);
                    setBookingModal({
                      ...bookingModal,
                      startHour: newStart,
                      endHour: Math.max(newStart + 1, bookingModal.endHour),
                    });
                  }}
                  className="eq-select"
                  style={{ width: '100%', backgroundColor: 'rgba(255, 255, 255, 0.05)', color: '#fff' }}
                >
                  {Array.from({ length: 14 }).map((_, i) => {
                    const h = i + 7;
                    return (
                      <option key={h} value={h} className="bg-[#1a1d2d]">
                        {String(h).padStart(2, "0")}:00
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#94a3b8', marginBottom: '0.35rem' }}>
                  {language === "vi" ? "Giờ kết thúc:" : "End Time:"}
                </label>
                <select
                  value={bookingModal.endHour}
                  onChange={(e) => {
                    const newEnd = parseInt(e.target.value, 10);
                    setBookingModal({
                      ...bookingModal,
                      endHour: newEnd,
                    });
                  }}
                  className="eq-select"
                  style={{ width: '100%', backgroundColor: 'rgba(255, 255, 255, 0.05)', color: '#fff' }}
                >
                  {Array.from({ length: 15 }).map((_, i) => {
                    const h = i + 7;
                    if (h <= bookingModal.startHour && !bookingModal.isMultiDay) return null;
                    return (
                      <option key={h} value={h} className="bg-[#1a1d2d]">
                        {String(h).padStart(2, "0")}:00
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {/* Multi-day Option */}
            <div style={{ padding: '0.75rem', backgroundColor: 'rgba(255, 255, 255, 0.03)', borderRadius: '0.5rem', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.8rem', color: '#e2e8f0', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={bookingModal.isMultiDay}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    const nextEndDay = new Date(bookingModal.day);
                    if (checked) {
                      nextEndDay.setDate(nextEndDay.getDate() + 1);
                    }
                    setBookingModal({
                      ...bookingModal,
                      isMultiDay: checked,
                      endDay: nextEndDay,
                    });
                  }}
                  className="eq-checkbox"
                />
                <span>{language === "vi" ? "Đặt liên tục nhiều ngày (Multi-day)" : "Book across multiple consecutive days"}</span>
              </label>

              {bookingModal.isMultiDay && (
                <div style={{ marginTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                      {language === "vi" ? "Đến ngày:" : "Until date:"}
                    </span>
                    <input
                      type="date"
                      min={bookingModal.day.toISOString().slice(0, 10)}
                      value={bookingModal.endDay.toISOString().slice(0, 10)}
                      onChange={(e) => {
                        const parsed = new Date(e.target.value);
                        if (!isNaN(parsed.getTime())) {
                          setBookingModal({
                            ...bookingModal,
                            endDay: parsed,
                          });
                        }
                      }}
                      className="eq-input"
                      style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem', width: 'auto' }}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {[
                      { label: language === "vi" ? "2 ngày" : "2 days", days: 1 },
                      { label: language === "vi" ? "3 ngày" : "3 days", days: 2 },
                      { label: language === "vi" ? "5 ngày" : "5 days", days: 4 },
                    ].map((item) => (
                      <button
                        key={item.days}
                        type="button"
                        onClick={() => {
                          const d = new Date(bookingModal.day);
                          d.setDate(d.getDate() + item.days);
                          setBookingModal({
                            ...bookingModal,
                            endDay: d,
                          });
                        }}
                        style={{
                          fontSize: '0.7rem',
                          padding: '0.2rem 0.5rem',
                          borderRadius: '4px',
                          backgroundColor: 'rgba(56, 189, 248, 0.12)',
                          border: '1px solid rgba(56, 189, 248, 0.3)',
                          color: '#38bdf8',
                          cursor: 'pointer',
                        }}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Validation & Conflict Alert */}
            <div
              style={{
                padding: '0.75rem',
                borderRadius: '0.5rem',
                backgroundColor: modalConflicts.hasConflict
                  ? 'rgba(239, 68, 68, 0.1)'
                  : 'rgba(16, 185, 129, 0.1)',
                border: modalConflicts.hasConflict
                  ? '1px solid rgba(239, 68, 68, 0.3)'
                  : '1px solid rgba(16, 185, 129, 0.3)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.5rem',
              }}
            >
              {modalConflicts.hasConflict ? (
                <AlertCircle style={{ width: '1.1rem', height: '1.1rem', color: '#f87171', flexShrink: 0, marginTop: '2px' }} />
              ) : (
                <Check style={{ width: '1.1rem', height: '1.1rem', color: '#34d399', flexShrink: 0, marginTop: '2px' }} />
              )}
              <div style={{ fontSize: '0.75rem', lineHeight: '1.4' }}>
                <div style={{ fontWeight: 700, color: modalConflicts.hasConflict ? '#f87171' : '#34d399' }}>
                  {modalConflicts.hasConflict
                    ? (language === "vi" ? "Trùng lịch đặt máy" : "Time Conflict Detected")
                    : (language === "vi" ? "Khung giờ hợp lệ & Sẵn sàng đặt" : "Time Slot Available")}
                </div>
                <div style={{ color: '#cbd5e1', marginTop: '2px' }}>
                  {modalConflicts.hasConflict
                    ? (language === "vi"
                        ? "Đã có người đặt máy trong khoảng thời gian này. Vui lòng chọn khung giờ hoặc ngày khác."
                        : "Another booking overlaps with this time range. Please choose another slot.")
                    : (language === "vi"
                        ? `Tổng thời lượng: ${modalTotalHours} giờ. Thiết bị hoàn toàn khả dụng.`
                        : `Total duration: ${modalTotalHours} hours. Equipment is completely free.`)}
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: '0.65rem', borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '0.85rem' }}>
              <button
                type="button"
                onClick={() => setBookingModal(null)}
                style={{
                  padding: '0.5rem 1rem',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  borderRadius: '0.375rem',
                  backgroundColor: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  color: '#94a3b8',
                  cursor: 'pointer',
                }}
              >
                {language === "vi" ? "Hủy" : "Cancel"}
              </button>
              {currentUser && modalConflicts.hasConflict && modalStartDateTime && modalEndDateTime && modalTargetMachine && (
                <button
                  type="button"
                  disabled={waitlistBusy}
                  onClick={() => void submitWaitlist(modalTargetMachine.id, toLocalIso(modalStartDateTime), toLocalIso(modalEndDateTime))}
                  style={{
                    padding: '0.5rem 1rem',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    borderRadius: '0.375rem',
                    backgroundColor: 'rgba(56, 189, 248, 0.18)',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    color: '#38bdf8',
                    cursor: waitlistBusy ? 'not-allowed' : 'pointer',
                  }}
                >
                  {waitlistBusy
                    ? (language === "vi" ? "Đang đăng ký..." : "Joining...")
                    : (language === "vi" ? "🔔 Đăng ký Hàng chờ" : "🔔 Join Waitlist")}
                </button>
              )}
              <button
                type="button"
                disabled={modalConflicts.hasConflict || modalTotalHours <= 0}
                onClick={handleConfirmModal}
                style={{
                  padding: '0.5rem 1.25rem',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  borderRadius: '0.375rem',
                  background: modalConflicts.hasConflict || modalTotalHours <= 0
                    ? 'rgba(255, 255, 255, 0.1)'
                    : 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)',
                  border: 'none',
                  color: '#ffffff',
                  cursor: modalConflicts.hasConflict || modalTotalHours <= 0 ? 'not-allowed' : 'pointer',
                  opacity: modalConflicts.hasConflict || modalTotalHours <= 0 ? 0.5 : 1,
                  boxShadow: modalConflicts.hasConflict || modalTotalHours <= 0 ? 'none' : '0 4px 14px rgba(249, 115, 22, 0.4)',
                }}
              >
                {language === "vi" ? "Xác nhận & Điền form" : "Confirm & Fill Form"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

"use client";

import { useState, useEffect, useMemo } from "react";
import styles from "./rooms.module.css";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import EventDetailsModal from "@/components/EventDetailsModal";
import SchedulingAssistant from "@/components/SchedulingAssistant";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  DoorOpen,
  Users,
  Clock,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Plus,
  Settings,
  Shield,
  Key,
  Coffee,
  Monitor,
  LayoutGrid,
  Columns,
  User,
  Info,
  Layers,
  Sparkles,
  CheckCircle2,
  AlertCircle
} from "lucide-react";

export default function AdminRoomsPage() {
  const { data: session, status } = useSession();
  const { t, language } = useLanguage();
  const router = useRouter();
  const locale = language === "vi" ? "vi-VN" : "en-US";

  const [rooms, setRooms] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string>("");
  const [currentDate, setCurrentDate] = useState(new Date());
  const [viewMode, setViewMode] = useState<"week" | "dayMatrix">("week");

  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [showScheduler, setShowScheduler] = useState(false);
  const [schedulerDate, setSchedulerDate] = useState<Date | undefined>(undefined);
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  // Room Settings Management States
  const [showRoomManager, setShowRoomManager] = useState(false);
  const [roster, setRoster] = useState<any[]>([]);
  const [editingRoom, setEditingRoom] = useState<any | null>(null);
  const [roomActionLoading, setRoomActionLoading] = useState(false);
  const [newRoomForm, setNewRoomForm] = useState({
    name: "",
    capacity: 10,
    keyPersonId: "",
    cateringPersonId: "",
    itPersonId: "",
    approverId: ""
  });

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/login");
    }
  }, [status, router]);

  const fetchData = async () => {
    try {
      const roomRes = await fetch("/api/calendar/rooms");
      const roomData = await roomRes.json();
      setRooms(Array.isArray(roomData) ? roomData : []);
      if (Array.isArray(roomData) && roomData.length > 0 && !selectedRoomId) {
        setSelectedRoomId(roomData[0].id);
      }

      const evRes = await fetch(`/api/calendar/events?allRooms=true&t=${Date.now()}`);
      const evData = await evRes.json();
      setEvents(Array.isArray(evData) ? evData : []);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    if (status === "authenticated") {
      fetchData();

      // Fetch directory members for dropdown selection
      fetch("/api/directory")
        .then((res) => res.json())
        .then((data) => {
          if (data && Array.isArray(data.members)) {
            setRoster(
              data.members.sort((a: any, b: any) =>
                (a.name || "").localeCompare(b.name || "")
              )
            );
          }
        })
        .catch((err) => console.error("Failed to load directory:", err));
    }
  }, [status]);

  const activeRoom = useMemo(() => {
    return rooms.find((r) => r.id === selectedRoomId) || rooms[0] || null;
  }, [rooms, selectedRoomId]);

  // Helper to check if a room is currently in use right now
  const getRoomLiveStatus = (roomId: string) => {
    const now = new Date();
    const activeMeeting = events.find((e) => {
      if (e.room?.id !== roomId) return false;
      if (e.approvalStatus === "CANCELLED") return false;
      const start = new Date(e.startTime);
      const end = new Date(e.endTime);
      return now >= start && now < end;
    });

    return {
      isInUse: !!activeMeeting,
      activeMeetingTitle: activeMeeting?.title || null,
      activeMeetingEnd: activeMeeting ? new Date(activeMeeting.endTime) : null
    };
  };

  const getWeekDays = (date: Date) => {
    const days: Date[] = [];
    const d = new Date(date);
    d.setDate(d.getDate() - d.getDay()); // Start on Sunday
    for (let i = 0; i < 7; i++) {
      days.push(new Date(d));
      d.setDate(d.getDate() + 1);
    }
    return days;
  };

  const weekDays = useMemo(() => getWeekDays(currentDate), [currentDate]);
  // Operating hours: 07:00 to 19:00 (13 hours)
  const hours = useMemo(() => Array.from({ length: 13 }, (_, i) => i + 7), []);

  const roomEvents = useMemo(() => {
    return events.filter((e) => e.room?.id === selectedRoomId);
  }, [events, selectedRoomId]);

  // Date Navigation handlers
  const prevPeriod = () => {
    if (viewMode === "week") {
      setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate() - 7));
    } else {
      setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate() - 1));
    }
  };

  const nextPeriod = () => {
    if (viewMode === "week") {
      setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate() + 7));
    } else {
      setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate() + 1));
    }
  };

  const today = () => setCurrentDate(new Date());

  // Room analytics calculation
  const getRoomStats = (roomId: string) => {
    let totalMinutesReserved = 0;
    let totalMeetings = 0;
    const hourCounts: Record<number, number> = {};

    const evs = events.filter((e) => e.room?.id === roomId && e.approvalStatus !== "CANCELLED");
    evs.forEach((e) => {
      const start = new Date(e.startTime);
      const end = new Date(e.endTime);
      if (start >= weekDays[0] && start < new Date(weekDays[6].getTime() + 86400000)) {
        totalMeetings++;
        const durationMs = end.getTime() - start.getTime();
        totalMinutesReserved += Math.round(durationMs / 60000);
        const hr = start.getHours();
        hourCounts[hr] = (hourCounts[hr] || 0) + 1;
      }
    });

    const peakHour =
      Object.keys(hourCounts).length > 0
        ? parseInt(
            Object.keys(hourCounts).reduce((a, b) =>
              hourCounts[parseInt(a)] > hourCounts[parseInt(b)] ? a : b
            )
          )
        : null;

    const totalHrs = Math.floor(totalMinutesReserved / 60);
    const totalMins = totalMinutesReserved % 60;

    return {
      totalMeetings,
      reservedTimeStr: `${totalHrs}h ${totalMins}m`,
      reservedHoursNum: totalHrs + totalMins / 60,
      peakUsageStr: peakHour !== null ? `${peakHour.toString().padStart(2, "0")}:00` : "--:--",
      availableSlotsStr: `${Math.max(0, 40 - totalHrs)}h`
    };
  };

  // Overall Weekly KPIs
  const overallKpi = useMemo(() => {
    let totalMeetings = 0;
    let totalMinutes = 0;
    const hourCounts: Record<number, number> = {};

    events.forEach((e) => {
      if (e.approvalStatus === "CANCELLED") return;
      const start = new Date(e.startTime);
      const end = new Date(e.endTime);
      if (start >= weekDays[0] && start < new Date(weekDays[6].getTime() + 86400000)) {
        totalMeetings++;
        const durationMs = end.getTime() - start.getTime();
        totalMinutes += Math.round(durationMs / 60000);
        const hr = start.getHours();
        hourCounts[hr] = (hourCounts[hr] || 0) + 1;
      }
    });

    const peakHour =
      Object.keys(hourCounts).length > 0
        ? parseInt(
            Object.keys(hourCounts).reduce((a, b) =>
              hourCounts[parseInt(a)] > hourCounts[parseInt(b)] ? a : b
            )
          )
        : null;

    const totalHrs = Math.floor(totalMinutes / 60);
    const totalMins = totalMinutes % 60;

    return {
      totalMeetings,
      totalHoursStr: `${totalHrs}h ${totalMins}m`,
      peakHourStr: peakHour !== null ? `${peakHour.toString().padStart(2, "0")}:00` : "--:--",
      activeRoomsCount: rooms.filter((r) => getRoomLiveStatus(r.id).isInUse).length
    };
  }, [events, weekDays, rooms]);

  // Overlap Layout Calculation for Events in a Day
  const getEventOverlapMap = (evList: any[]) => {
    const sorted = [...evList].sort(
      (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
    );
    const layout = new Map<string, { col: number; totalCols: number }>();
    const columns: any[][] = [];

    sorted.forEach((ev) => {
      const evStart = new Date(ev.startTime).getTime();
      let placed = false;
      for (let c = 0; c < columns.length; c++) {
        const lastInCol = columns[c][columns[c].length - 1];
        if (new Date(lastInCol.endTime).getTime() <= evStart) {
          columns[c].push(ev);
          layout.set(ev.id, { col: c, totalCols: 1 });
          placed = true;
          break;
        }
      }
      if (!placed) {
        columns.push([ev]);
        layout.set(ev.id, { col: columns.length - 1, totalCols: 1 });
      }
    });

    const totalCols = Math.max(1, columns.length);
    sorted.forEach((ev) => {
      const cur = layout.get(ev.id);
      if (cur) cur.totalCols = totalCols;
    });

    return layout;
  };

  // CRUD Handlers for Rooms
  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoomForm.name || newRoomForm.capacity <= 0) return;
    setRoomActionLoading(true);
    try {
      const res = await fetch("/api/calendar/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newRoomForm)
      });
      if (res.ok) {
        setNewRoomForm({
          name: "",
          capacity: 10,
          keyPersonId: "",
          cateringPersonId: "",
          itPersonId: "",
          approverId: ""
        });
        await fetchData();
      } else {
        const data = await res.json();
        alert(data.error || t.rooms.alerts?.createFailed || "Failed to create room");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setRoomActionLoading(false);
    }
  };

  const handleUpdateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRoom || !editingRoom.name || editingRoom.capacity <= 0) return;
    setRoomActionLoading(true);
    try {
      const res = await fetch("/api/calendar/rooms", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editingRoom)
      });
      if (res.ok) {
        setEditingRoom(null);
        await fetchData();
      } else {
        const data = await res.json();
        alert(data.error || t.rooms.alerts?.updateFailed || "Failed to update room");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setRoomActionLoading(false);
    }
  };

  const handleDeleteRoom = async (roomId: string) => {
    if (
      !confirm(
        t.rooms.alerts?.deleteConfirm ||
          "Bạn có chắc chắn muốn xóa phòng họp này không? Các cuộc họp hiện tại ở phòng này sẽ mất gán phòng nhưng không bị xóa."
      )
    )
      return;
    setRoomActionLoading(true);
    try {
      const res = await fetch(`/api/calendar/rooms?id=${roomId}`, {
        method: "DELETE"
      });
      if (res.ok) {
        if (selectedRoomId === roomId) {
          setSelectedRoomId(rooms.find((r) => r.id !== roomId)?.id || "");
        }
        await fetchData();
      } else {
        const data = await res.json();
        alert(data.error || t.rooms.alerts?.deleteFailed || "Failed to delete room");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setRoomActionLoading(false);
    }
  };

  if (status === "loading") {
    return <div style={{ padding: "2rem", color: "#cbd5e1" }}>{t.rooms.loadingAccess}</div>;
  }

  const activeRoomLive = activeRoom ? getRoomLiveStatus(activeRoom.id) : null;

  return (
    <div className={styles.page}>
      {/* Header Bar */}
      <div className={styles.header}>
        <div className={styles.title}>
          <DoorOpen className="w-7 h-7 text-blue-500" />
          <span>{t.rooms.title}</span>
          <span className={styles.titleBadge}>
            {rooms.length} {t.rooms.room || "Phòng"}
          </span>
        </div>

        <div className={styles.roomSelector}>
          {session?.user?.role === "Admin" && (
            <button
              onClick={() => setShowRoomManager(true)}
              style={{
                background: "rgba(249, 115, 22, 0.12)",
                color: "#f97316",
                border: "1px solid rgba(249, 115, 22, 0.4)",
                padding: "0.55rem 0.95rem",
                borderRadius: "8px",
                cursor: "pointer",
                fontWeight: 600,
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                fontSize: "0.88rem"
              }}
            >
              <Settings className="w-4 h-4" />
              <span>{t.rooms.settingsBtn}</span>
            </button>
          )}

          <button
            onClick={() => {
              setSchedulerDate(undefined);
              setShowScheduler(true);
            }}
            style={{
              background: "linear-gradient(135deg, #2563eb, #1d4ed8)",
              color: "white",
              border: "none",
              padding: "0.55rem 1.1rem",
              borderRadius: "8px",
              cursor: "pointer",
              fontWeight: 700,
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              boxShadow: "0 4px 12px rgba(37, 99, 235, 0.35)",
              fontSize: "0.88rem"
            }}
          >
            <Plus className="w-4 h-4" />
            <span>{t.rooms.newMeetingBtn}</span>
          </button>

          <select
            value={selectedRoomId}
            onChange={(e) => setSelectedRoomId(e.target.value)}
            className={styles.select}
            aria-label={t.rooms.room || "Phòng họp"}
          >
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({t.rooms.capacity || "Sức chứa"}: {r.capacity})
              </option>
            ))}
            {rooms.length === 0 && <option value="">{t.rooms.noRoomsConfigured}</option>}
          </select>
        </div>
      </div>

      {/* Quick Room Selection Chips */}
      {rooms.length > 0 && (
        <div className={styles.roomChipsBar}>
          {rooms.map((r) => {
            const live = getRoomLiveStatus(r.id);
            const isSelected = r.id === selectedRoomId;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedRoomId(r.id)}
                className={`${styles.roomChip} ${isSelected ? styles.roomChipActive : ""}`}
                title={`${r.name} - ${live.isInUse ? (t.rooms.inUse || "Đang có họp") : (t.rooms.available || "Đang trống")}`}
              >
                <span className={live.isInUse ? styles.statusDotBusy : styles.statusDotFree} />
                <span>{r.name}</span>
                <span style={{ fontSize: "0.75rem", opacity: 0.75 }}>
                  ({r.capacity} {language === "vi" ? "chỗ" : "seats"})
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Active Room Information Banner (In Week View) */}
      {viewMode === "week" && activeRoom && (
        <div className={styles.roomBanner}>
          <div className={styles.bannerMain}>
            <div className={styles.bannerRoomName}>
              <DoorOpen className="w-5 h-5 text-blue-400" />
              <span>{activeRoom.name}</span>
            </div>

            <div className={styles.bannerCapacityBadge}>
              <Users className="w-3.5 h-3.5 text-slate-400" />
              <span>
                {t.rooms.capacity || "Sức chứa"}: <strong>{activeRoom.capacity}</strong>
              </span>
            </div>

            {activeRoomLive?.isInUse ? (
              <div className={`${styles.bannerLiveStatus} ${styles.bannerLiveStatusBusy}`}>
                <span className={styles.statusDotBusy} />
                <span>
                  {t.rooms.inUse || "Đang có họp"}: {activeRoomLive.activeMeetingTitle} (
                  {activeRoomLive.activeMeetingEnd?.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})
                </span>
              </div>
            ) : (
              <div className={`${styles.bannerLiveStatus} ${styles.bannerLiveStatusFree}`}>
                <span className={styles.statusDotFree} />
                <span>{t.rooms.available || "Đang trống (sẵn sàng sử dụng)"}</span>
              </div>
            )}
          </div>

          <div className={styles.bannerMetaGrid}>
            {activeRoom.keyPerson && (
              <div className={styles.bannerMetaItem} title={t.rooms.keyKeeper || "Mở cửa / Chìa khóa"}>
                <Key className="w-3.5 h-3.5 text-amber-400" />
                <span>{activeRoom.keyPerson.name}</span>
              </div>
            )}

            {activeRoom.itPerson && (
              <div className={styles.bannerMetaItem} title={t.rooms.itSupport || "Hỗ trợ IT"}>
                <Monitor className="w-3.5 h-3.5 text-cyan-400" />
                <span>{activeRoom.itPerson.name}</span>
              </div>
            )}

            {activeRoom.cateringPerson && (
              <div className={styles.bannerMetaItem} title={t.rooms.cateringStaff || "Phục vụ"}>
                <Coffee className="w-3.5 h-3.5 text-rose-400" />
                <span>{activeRoom.cateringPerson.name}</span>
              </div>
            )}

            <div className={styles.bannerMetaItem} title={t.rooms.approver || "Phê duyệt"}>
              <Shield className="w-3.5 h-3.5 text-emerald-400" />
              <span>{activeRoom.approver?.name || t.rooms.autoApproved || "Tự động duyệt"}</span>
            </div>
          </div>
        </div>
      )}

      {/* Toolbar: Navigation, View Mode Switch, Status Legend */}
      <div className={styles.toolbar}>
        <div className={styles.navControls}>
          <button onClick={prevPeriod} className={styles.iconBtn} aria-label="Previous">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button onClick={today} className={styles.todayBtn}>
            {t.rooms.today}
          </button>
          <button onClick={nextPeriod} className={styles.iconBtn} aria-label="Next">
            <ChevronRight className="w-4 h-4" />
          </button>

          <div className={styles.dateRangeBadge}>
            {viewMode === "week"
              ? `${weekDays[0].toLocaleDateString(locale, { day: "numeric", month: "short" })} - ${weekDays[6].toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" })}`
              : currentDate.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </div>
        </div>

        {/* View Mode Switch */}
        <div className={styles.viewModeSwitch}>
          <button
            type="button"
            onClick={() => setViewMode("week")}
            className={`${styles.viewModeBtn} ${viewMode === "week" ? styles.viewModeBtnActive : ""}`}
          >
            <Columns className="w-3.5 h-3.5" />
            <span>{t.rooms.viewWeek || "Lịch tuần"}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("dayMatrix")}
            className={`${styles.viewModeBtn} ${viewMode === "dayMatrix" ? styles.viewModeBtnActive : ""}`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>{t.rooms.viewDayMatrix || "Tất cả phòng (Ngày)"}</span>
          </button>
        </div>

        {/* Status Legend */}
        <div className={styles.legendBar}>
          <div className={styles.legendItem}>
            <span className={styles.legendPill} style={{ background: "#3b82f6" }} />
            <span>{t.rooms.statusApproved || "Đã xác nhận"}</span>
          </div>
          <div className={styles.legendItem}>
            <span className={styles.legendPill} style={{ background: "#f59e0b" }} />
            <span>{t.rooms.statusPending || "Chờ phê duyệt"}</span>
          </div>
          <div className={styles.legendItem}>
            <span className={styles.legendPill} style={{ background: "#64748b" }} />
            <span>{t.rooms.statusPrivate || "Riêng tư"}</span>
          </div>
        </div>
      </div>

      {/* Main Calendar Grid */}
      <div className={styles.calendarContainer}>
        <div className={styles.calendarInner}>
          {viewMode === "week" ? (
            /* VIEW MODE 1: WEEKLY VIEW (Single Room) */
            <>
              <div className={styles.weekHeader}>
                <div className={styles.weekHeaderCell} style={{ color: "#64748b", fontSize: "0.75rem", fontWeight: 700 }}>
                  <Clock className="w-4 h-4 mx-auto mb-1 text-slate-500" />
                  <span>{language === "vi" ? "GIỜ" : "TIME"}</span>
                </div>
                {weekDays.map((day, i) => {
                  const isToday = day.toDateString() === now.toDateString();
                  return (
                    <div
                      key={i}
                      className={`${styles.weekHeaderCell} ${isToday ? styles.weekHeaderCellToday : ""}`}
                    >
                      <span style={{ fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                        {day.toLocaleDateString(locale, { weekday: "short" })}
                      </span>
                      {isToday ? (
                        <div className={styles.todayDateCircle}>{day.getDate()}</div>
                      ) : (
                        <strong style={{ fontSize: "1.15rem", color: "#f8fafc" }}>{day.getDate()}</strong>
                      )}
                      {isToday && <span className={styles.todayBadgeSmall}>{t.rooms.today}</span>}
                    </div>
                  );
                })}
              </div>

              <div className={styles.weekGrid}>
                {hours.map((hour) => (
                  <div key={hour} className={styles.hourRow}>
                    <div className={styles.timeLabel}>
                      {hour.toString().padStart(2, "0")}:00
                    </div>

                    {weekDays.map((day, dayIdx) => {
                      const isDayBeforeToday =
                        new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime() <
                        new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
                      const isToday = day.toDateString() === now.toDateString();
                      const isHourPast = isDayBeforeToday || (isToday && hour < now.getHours());
                      const isCurrentHourNow = isToday && now.getHours() === hour;
                      const nowMinutePercent = (now.getMinutes() / 60) * 100;

                      // Filter events for this day & this starting hour
                      const cellEvents = roomEvents.filter((e) => {
                        const s = new Date(e.startTime);
                        return (
                          s.getDate() === day.getDate() &&
                          s.getMonth() === day.getMonth() &&
                          s.getFullYear() === day.getFullYear() &&
                          s.getHours() === hour
                        );
                      });

                      const dayAllEvents = roomEvents.filter((e) => {
                        const s = new Date(e.startTime);
                        return (
                          s.getDate() === day.getDate() &&
                          s.getMonth() === day.getMonth() &&
                          s.getFullYear() === day.getFullYear()
                        );
                      });
                      const overlapMap = getEventOverlapMap(dayAllEvents);

                      return (
                        <div
                          key={dayIdx}
                          className={`${styles.dayCell} ${isToday ? styles.dayCellToday : ""} ${
                            isHourPast ? styles.dayCellPast : ""
                          }`}
                          onClick={() => {
                            if (isHourPast) return;
                            const d = new Date(day);
                            if (isCurrentHourNow) {
                              d.setHours(now.getHours(), now.getMinutes(), 0, 0);
                            } else {
                              d.setHours(hour, 0, 0, 0);
                            }
                            setSchedulerDate(d);
                            setShowScheduler(true);
                          }}
                          title={
                            isHourPast
                              ? (t.rooms.pastTimeBookingDisabled || "Thời gian đã qua - Không thể đặt phòng")
                              : `${t.rooms.clickToBook || "Nhấn để đặt phòng"}: ${day.toLocaleDateString(locale)} lúc ${hour}:00`
                          }
                        >
                          {!isHourPast && (
                            <span className={styles.slotHoverPrompt}>
                              + {hour.toString().padStart(2, "0")}:00
                            </span>
                          )}

                          {/* Current Time Indicator Line */}
                          {isCurrentHourNow && (
                            <div className={styles.currentTimeLine} style={{ top: `${nowMinutePercent}%` }}>
                              <div className={styles.currentTimeDot} />
                            </div>
                          )}

                          {/* Render Events */}
                          {cellEvents.map((e) => {
                            const s = new Date(e.startTime);
                            const d = new Date(e.endTime);
                            const durationHrs = Math.max(0.5, (d.getTime() - s.getTime()) / (1000 * 60 * 60));
                            const topOffset = (s.getMinutes() / 60) * 100;
                            const isPending =
                              e.approvalStatus === "PENDING_ROOM_APPROVAL" ||
                              e.approvalStatus === "PENDING_DOUBLE_BOOKING";

                            const overlapInfo = overlapMap.get(e.id) || { col: 0, totalCols: 1 };
                            const colWidth = 100 / overlapInfo.totalCols;
                            const leftPos = overlapInfo.col * colWidth;

                            return (
                              <div
                                key={e.id}
                                className={`${styles.eventCard} ${
                                  isPending ? styles.eventCardPending : e.isPrivate ? styles.eventCardPrivate : ""
                                }`}
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  setSelectedEventId(e.id);
                                }}
                                style={{
                                  top: `calc(${topOffset}% + 2px)`,
                                  height: `calc(${durationHrs * 100}% - 4px)`,
                                  left: `calc(${leftPos}% + 2px)`,
                                  width: `calc(${colWidth}% - 4px)`
                                }}
                                title={`${e.title}\n${s.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} - ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`}
                              >
                                <div className={styles.eventCardHeader}>
                                  <span className={styles.eventTime}>
                                    <Clock className="w-3 h-3" />
                                    {s.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} -{" "}
                                    {d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                                  </span>

                                  {isPending && (
                                    <span className={styles.statusChipSmall}>
                                      {t.rooms.awaitingApproval || "Chờ duyệt"}
                                    </span>
                                  )}
                                </div>

                                <div className={styles.eventTitle}>{e.title}</div>

                                {e.organizer && (
                                  <div className={styles.eventOrganizer}>
                                    <User className="w-3 h-3" />
                                    <span>{e.organizer.name}</span>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </>
          ) : (
            /* VIEW MODE 2: DAILY MATRIX (All Rooms Side-by-Side) */
            <>
              <div
                className={styles.matrixHeader}
                style={{ gridTemplateColumns: `75px repeat(${Math.max(1, rooms.length)}, minmax(130px, 1fr))`, minWidth: "max-content" }}
              >
                <div className={styles.matrixHeaderCell} style={{ color: "#64748b", fontSize: "0.75rem", fontWeight: 700 }}>
                  <Clock className="w-4 h-4 mx-auto mb-1 text-slate-500" />
                  <span>{language === "vi" ? "GIỜ" : "TIME"}</span>
                </div>

                {rooms.map((r) => {
                  const live = getRoomLiveStatus(r.id);
                  return (
                    <div key={r.id} className={styles.matrixHeaderCell}>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <span className={live.isInUse ? styles.statusDotBusy : styles.statusDotFree} />
                        <strong style={{ fontSize: "0.95rem", color: "#f8fafc" }}>{r.name}</strong>
                      </div>
                      <span style={{ fontSize: "0.72rem", color: "#94a3b8" }}>
                        {t.rooms.capacity || "Sức chứa"}: {r.capacity}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className={styles.weekGrid}>
                {hours.map((hour) => (
                  <div
                    key={hour}
                    className={styles.matrixHourRow}
                    style={{ gridTemplateColumns: `75px repeat(${Math.max(1, rooms.length)}, minmax(130px, 1fr))`, minWidth: "max-content" }}
                  >
                    <div className={styles.timeLabel}>
                      {hour.toString().padStart(2, "0")}:00
                    </div>

                    {rooms.map((r) => {
                      const isDayBeforeToday =
                        new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate()).getTime() <
                        new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
                      const isToday = currentDate.toDateString() === now.toDateString();
                      const isHourPast = isDayBeforeToday || (isToday && hour < now.getHours());
                      const isCurrentHourNow = isToday && now.getHours() === hour;
                      const nowMinutePercent = (now.getMinutes() / 60) * 100;

                      // Filter events for this specific room and hour on currentDate
                      const cellEvents = events.filter((e) => {
                        if (e.room?.id !== r.id) return false;
                        const s = new Date(e.startTime);
                        return (
                          s.getDate() === currentDate.getDate() &&
                          s.getMonth() === currentDate.getMonth() &&
                          s.getFullYear() === currentDate.getFullYear() &&
                          s.getHours() === hour
                        );
                      });

                      const dayRoomEvents = events.filter((e) => {
                        if (e.room?.id !== r.id) return false;
                        const s = new Date(e.startTime);
                        return (
                          s.getDate() === currentDate.getDate() &&
                          s.getMonth() === currentDate.getMonth() &&
                          s.getFullYear() === currentDate.getFullYear()
                        );
                      });
                      const overlapMap = getEventOverlapMap(dayRoomEvents);

                      return (
                        <div
                          key={r.id}
                          className={`${styles.dayCell} ${isToday ? styles.dayCellToday : ""} ${
                            isHourPast ? styles.dayCellPast : ""
                          }`}
                          onClick={() => {
                            if (isHourPast) return;
                            const d = new Date(currentDate);
                            if (isCurrentHourNow) {
                              d.setHours(now.getHours(), now.getMinutes(), 0, 0);
                            } else {
                              d.setHours(hour, 0, 0, 0);
                            }
                            setSelectedRoomId(r.id);
                            setSchedulerDate(d);
                            setShowScheduler(true);
                          }}
                          title={
                            isHourPast
                              ? (t.rooms.pastTimeBookingDisabled || "Thời gian đã qua - Không thể đặt phòng")
                              : `${t.rooms.clickToBook || "Nhấn để đặt phòng"}: ${r.name} lúc ${hour}:00`
                          }
                        >
                          {!isHourPast && (
                            <span className={styles.slotHoverPrompt}>
                              + {hour.toString().padStart(2, "0")}:00
                            </span>
                          )}

                          {isCurrentHourNow && (
                            <div className={styles.currentTimeLine} style={{ top: `${nowMinutePercent}%` }}>
                              <div className={styles.currentTimeDot} />
                            </div>
                          )}

                          {cellEvents.map((e) => {
                            const s = new Date(e.startTime);
                            const d = new Date(e.endTime);
                            const durationHrs = Math.max(0.5, (d.getTime() - s.getTime()) / (1000 * 60 * 60));
                            const topOffset = (s.getMinutes() / 60) * 100;
                            const isPending =
                              e.approvalStatus === "PENDING_ROOM_APPROVAL" ||
                              e.approvalStatus === "PENDING_DOUBLE_BOOKING";

                            const overlapInfo = overlapMap.get(e.id) || { col: 0, totalCols: 1 };
                            const colWidth = 100 / overlapInfo.totalCols;
                            const leftPos = overlapInfo.col * colWidth;

                            return (
                              <div
                                key={e.id}
                                className={`${styles.eventCard} ${
                                  isPending ? styles.eventCardPending : e.isPrivate ? styles.eventCardPrivate : ""
                                }`}
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  setSelectedEventId(e.id);
                                }}
                                style={{
                                  top: `calc(${topOffset}% + 2px)`,
                                  height: `calc(${durationHrs * 100}% - 4px)`,
                                  left: `calc(${leftPos}% + 2px)`,
                                  width: `calc(${colWidth}% - 4px)`
                                }}
                                title={`${e.title}\n${s.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} - ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`}
                              >
                                <div className={styles.eventCardHeader}>
                                  <span className={styles.eventTime}>
                                    <Clock className="w-3 h-3" />
                                    {s.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                                  </span>

                                  {isPending && (
                                    <span className={styles.statusChipSmall}>
                                      {t.rooms.awaitingApproval || "Chờ duyệt"}
                                    </span>
                                  )}
                                </div>

                                <div className={styles.eventTitle}>{e.title}</div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* KPI Overview Cards */}
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <div className={styles.kpiIconWrap} style={{ background: "rgba(37, 99, 235, 0.15)", color: "#60a5fa" }}>
            <Calendar className="w-5 h-5" />
          </div>
          <div className={styles.kpiContent}>
            <div className={styles.kpiTitle}>{t.rooms.kpiWeeklyMeetings || "Cuộc họp tuần này"}</div>
            <div className={styles.kpiValue}>{overallKpi.totalMeetings}</div>
            <div className={styles.kpiSub}>{language === "vi" ? "Tính trên toàn bộ phòng" : "Across all rooms"}</div>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiIconWrap} style={{ background: "rgba(245, 158, 11, 0.15)", color: "#fbbf24" }}>
            <Clock className="w-5 h-5" />
          </div>
          <div className={styles.kpiContent}>
            <div className={styles.kpiTitle}>{t.rooms.kpiWeeklyHours || "Thời gian sử dụng"}</div>
            <div className={styles.kpiValue}>{overallKpi.totalHoursStr}</div>
            <div className={styles.kpiSub}>{language === "vi" ? "Thời lượng đặt chỗ" : "Reserved meeting hours"}</div>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiIconWrap} style={{ background: "rgba(139, 92, 246, 0.15)", color: "#a78bfa" }}>
            <Layers className="w-5 h-5" />
          </div>
          <div className={styles.kpiContent}>
            <div className={styles.kpiTitle}>{t.rooms.kpiPeakTime || "Khung giờ cao điểm"}</div>
            <div className={styles.kpiValue}>{overallKpi.peakHourStr}</div>
            <div className={styles.kpiSub}>{language === "vi" ? "Mật độ họp đông nhất" : "Highest meeting density"}</div>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiIconWrap} style={{ background: "rgba(16, 185, 129, 0.15)", color: "#34d399" }}>
            <DoorOpen className="w-5 h-5" />
          </div>
          <div className={styles.kpiContent}>
            <div className={styles.kpiTitle}>{t.rooms.currentOccupancy || "Tình trạng phòng"}</div>
            <div className={styles.kpiValue}>
              {overallKpi.activeRoomsCount} / {rooms.length}
            </div>
            <div className={styles.kpiSub}>
              {language === "vi" ? "Phòng đang có cuộc họp" : "Rooms currently in use"}
            </div>
          </div>
        </div>
      </div>

      {/* Analytics Comparison Table */}
      <div style={{ marginTop: "0.5rem", flex: "0 0 auto", width: "100%" }}>
        <h3
          style={{
            borderBottom: "1px solid #334155",
            paddingBottom: "0.5rem",
            marginBottom: "1rem",
            color: "#cbd5e1",
            display: "flex",
            alignItems: "center",
            gap: "8px",
            fontSize: "1.1rem"
          }}
        >
          <Sparkles className="w-4 h-4 text-amber-400" />
          <span>{t.rooms.analyticsTitle}</span>
        </h3>
        <div
          style={{
            overflowX: "auto",
            overflowY: "auto",
            maxHeight: "500px",
            background: "#0f172a",
            borderRadius: "10px",
            border: "1px solid #1e293b",
            width: "100%"
          }}
        >
          <table
            className="dx-table"
            style={{ width: "100%", minWidth: "600px", borderCollapse: "collapse", textAlign: "left", fontSize: "0.88rem" }}
          >
            <thead>
              <tr style={{ background: "#1e293b", color: "#94a3b8", borderBottom: "1px solid #334155" }}>
                <th style={{ position: "sticky", top: 0, left: 0, zIndex: 20, background: "#1e293b", padding: "0.75rem 1rem" }}>
                  {t.rooms.colMeetingRoom}
                </th>
                <th style={{ position: "sticky", top: 0, zIndex: 10, background: "#1e293b", padding: "0.75rem 1rem" }}>
                  {t.rooms.colTotalMeetings}
                </th>
                <th style={{ position: "sticky", top: 0, zIndex: 10, background: "#1e293b", padding: "0.75rem 1rem" }}>
                  {t.rooms.colReservedTime}
                </th>
                <th style={{ position: "sticky", top: 0, zIndex: 10, background: "#1e293b", padding: "0.75rem 1rem" }}>
                  {t.rooms.colPeakUsage}
                </th>
                <th style={{ position: "sticky", top: 0, zIndex: 10, background: "#1e293b", padding: "0.75rem 1rem" }}>
                  {t.rooms.colAvailableSlots}
                </th>
              </tr>
            </thead>
            <tbody>
              {rooms.map((r) => {
                const stats = getRoomStats(r.id);
                return (
                  <tr key={r.id} style={{ borderBottom: "1px solid #1e293b", color: "#f8fafc" }}>
                    <td
                      style={{
                        position: "sticky",
                        left: 0,
                        zIndex: 10,
                        background: "#0f172a",
                        padding: "0.75rem 1rem",
                        fontWeight: "bold",
                        borderRight: "1px solid #1e293b"
                      }}
                    >
                      {r.name}
                    </td>
                    <td style={{ padding: "0.75rem 1rem" }}>{stats.totalMeetings}</td>
                    <td style={{ padding: "0.75rem 1rem", color: "#f59e0b" }}>{stats.reservedTimeStr}</td>
                    <td style={{ padding: "0.75rem 1rem", color: "#8b5cf6" }}>{stats.peakUsageStr}</td>
                    <td style={{ padding: "0.75rem 1rem", color: "#10b981" }}>{stats.availableSlotsStr}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Room Manager Settings Configuration Modal */}
      {showRoomManager && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            width: "100vw",
            height: "100vh",
            background: "rgba(0,0,0,0.85)",
            zIndex: 10000,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            backdropFilter: "blur(8px)"
          }}
        >
          <div
            style={{
              background: "#0f172a",
              border: "1px solid #334155",
              borderRadius: "12px",
              padding: "1.15rem",
              width: "95%",
              maxWidth: "800px",
              maxHeight: "90dvh",
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: "1.25rem",
              boxShadow: "0 20px 40px rgba(0,0,0,0.7)"
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                borderBottom: "1px solid #1e293b",
                paddingBottom: "1rem"
              }}
            >
              <h2
                style={{
                  margin: 0,
                  color: "#f8fafc",
                  fontSize: "1.35rem",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem"
                }}
              >
                <Settings className="w-5 h-5 text-orange-400" />
                <span>{t.rooms.configTitle}</span>
              </h2>
              <button
                onClick={() => {
                  setShowRoomManager(false);
                  setEditingRoom(null);
                }}
                style={{
                  background: "none",
                  border: "none",
                  color: "#94a3b8",
                  fontSize: "1.5rem",
                  cursor: "pointer",
                  lineHeight: 1
                }}
              >
                &times;
              </button>
            </div>

            {editingRoom ? (
              <form
                onSubmit={handleUpdateRoom}
                style={{
                  background: "rgba(59, 130, 246, 0.05)",
                  border: "1px solid rgba(59, 130, 246, 0.25)",
                  padding: "1.5rem",
                  borderRadius: "8px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "1rem"
                }}
              >
                <h3 style={{ margin: 0, color: "#60a5fa", fontSize: "1.1rem", fontWeight: "bold" }}>
                  {t.rooms.editRoomTitle.replace("{name}", editingRoom.name)}
                </h3>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem" }}>
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.8rem",
                        color: "#94a3b8",
                        marginBottom: "0.25rem",
                        fontWeight: "bold"
                      }}
                    >
                      {t.rooms.roomName}
                    </label>
                    <input
                      required
                      value={editingRoom.name}
                      onChange={(e) => setEditingRoom({ ...editingRoom, name: e.target.value })}
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "0.55rem",
                        background: "#1e293b",
                        border: "1px solid #334155",
                        color: "white",
                        borderRadius: "6px"
                      }}
                    />
                  </div>
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.8rem",
                        color: "#94a3b8",
                        marginBottom: "0.25rem",
                        fontWeight: "bold"
                      }}
                    >
                      {t.rooms.capacity}
                    </label>
                    <input
                      type="number"
                      required
                      min="1"
                      value={editingRoom.capacity}
                      onChange={(e) =>
                        setEditingRoom({ ...editingRoom, capacity: parseInt(e.target.value) || 0 })
                      }
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "0.55rem",
                        background: "#1e293b",
                        border: "1px solid #334155",
                        color: "white",
                        borderRadius: "6px"
                      }}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem" }}>
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.8rem",
                        color: "#94a3b8",
                        marginBottom: "0.25rem",
                        fontWeight: "bold"
                      }}
                    >
                      {t.rooms.approver}
                    </label>
                    <select
                      value={editingRoom.approverId || ""}
                      onChange={(e) => setEditingRoom({ ...editingRoom, approverId: e.target.value })}
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "0.55rem",
                        background: "#1e293b",
                        border: "1px solid #334155",
                        color: "white",
                        borderRadius: "6px"
                      }}
                    >
                      <option value="">{t.rooms.noApprovalRequired}</option>
                      {roster.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.email || t.rooms.noEmail || "Không có email"})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.8rem",
                        color: "#94a3b8",
                        marginBottom: "0.25rem",
                        fontWeight: "bold"
                      }}
                    >
                      {t.rooms.keyKeeper}
                    </label>
                    <select
                      value={editingRoom.keyPersonId || ""}
                      onChange={(e) => setEditingRoom({ ...editingRoom, keyPersonId: e.target.value })}
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "0.55rem",
                        background: "#1e293b",
                        border: "1px solid #334155",
                        color: "white",
                        borderRadius: "6px"
                      }}
                    >
                      <option value="">{t.rooms.none}</option>
                      {roster.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.email || t.rooms.noEmail || "Không có email"})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem" }}>
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.8rem",
                        color: "#94a3b8",
                        marginBottom: "0.25rem",
                        fontWeight: "bold"
                      }}
                    >
                      {t.rooms.cateringStaff}
                    </label>
                    <select
                      value={editingRoom.cateringPersonId || ""}
                      onChange={(e) =>
                        setEditingRoom({ ...editingRoom, cateringPersonId: e.target.value })
                      }
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "0.55rem",
                        background: "#1e293b",
                        border: "1px solid #334155",
                        color: "white",
                        borderRadius: "6px"
                      }}
                    >
                      <option value="">{t.rooms.none}</option>
                      {roster.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.email || t.rooms.noEmail || "Không có email"})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.8rem",
                        color: "#94a3b8",
                        marginBottom: "0.25rem",
                        fontWeight: "bold"
                      }}
                    >
                      {t.rooms.itSupport}
                    </label>
                    <select
                      value={editingRoom.itPersonId || ""}
                      onChange={(e) => setEditingRoom({ ...editingRoom, itPersonId: e.target.value })}
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "0.55rem",
                        background: "#1e293b",
                        border: "1px solid #334155",
                        color: "white",
                        borderRadius: "6px"
                      }}
                    >
                      <option value="">{t.rooms.none}</option>
                      {roster.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.email || t.rooms.noEmail || "Không có email"})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end", marginTop: "0.5rem" }}>
                  <button
                    type="button"
                    onClick={() => setEditingRoom(null)}
                    style={{
                      padding: "0.55rem 1.2rem",
                      background: "transparent",
                      border: "1px solid #334155",
                      color: "#94a3b8",
                      borderRadius: "6px",
                      cursor: "pointer",
                      fontWeight: "bold"
                    }}
                  >
                    {t.rooms.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={roomActionLoading}
                    style={{
                      padding: "0.55rem 1.2rem",
                      background: "#3b82f6",
                      color: "white",
                      border: "none",
                      borderRadius: "6px",
                      cursor: "pointer",
                      fontWeight: "bold"
                    }}
                  >
                    {roomActionLoading ? t.rooms.saving : t.rooms.saveChanges}
                  </button>
                </div>
              </form>
            ) : (
              <form
                onSubmit={handleCreateRoom}
                style={{
                  background: "rgba(249, 115, 22, 0.03)",
                  border: "1px solid rgba(249, 115, 22, 0.25)",
                  padding: "1.5rem",
                  borderRadius: "8px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "1rem"
                }}
              >
                <h3 style={{ margin: 0, color: "#f97316", fontSize: "1.1rem", fontWeight: "bold" }}>
                  {t.rooms.addNewRoom}
                </h3>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem" }}>
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.8rem",
                        color: "#94a3b8",
                        marginBottom: "0.25rem",
                        fontWeight: "bold"
                      }}
                    >
                      {t.rooms.roomName}
                    </label>
                    <input
                      required
                      placeholder={t.rooms.roomPlaceholder || "VD: Phòng 301"}
                      value={newRoomForm.name}
                      onChange={(e) => setNewRoomForm({ ...newRoomForm, name: e.target.value })}
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "0.55rem",
                        background: "#1e293b",
                        border: "1px solid #334155",
                        color: "white",
                        borderRadius: "6px"
                      }}
                    />
                  </div>
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.8rem",
                        color: "#94a3b8",
                        marginBottom: "0.25rem",
                        fontWeight: "bold"
                      }}
                    >
                      {t.rooms.capacity}
                    </label>
                    <input
                      type="number"
                      required
                      min="1"
                      value={newRoomForm.capacity}
                      onChange={(e) =>
                        setNewRoomForm({ ...newRoomForm, capacity: parseInt(e.target.value) || 10 })
                      }
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "0.55rem",
                        background: "#1e293b",
                        border: "1px solid #334155",
                        color: "white",
                        borderRadius: "6px"
                      }}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem" }}>
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.8rem",
                        color: "#94a3b8",
                        marginBottom: "0.25rem",
                        fontWeight: "bold"
                      }}
                    >
                      {t.rooms.approver}
                    </label>
                    <select
                      value={newRoomForm.approverId || ""}
                      onChange={(e) => setNewRoomForm({ ...newRoomForm, approverId: e.target.value })}
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "0.55rem",
                        background: "#1e293b",
                        border: "1px solid #334155",
                        color: "white",
                        borderRadius: "6px"
                      }}
                    >
                      <option value="">{t.rooms.noApprovalRequired}</option>
                      {roster.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.email || t.rooms.noEmail || "Không có email"})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.8rem",
                        color: "#94a3b8",
                        marginBottom: "0.25rem",
                        fontWeight: "bold"
                      }}
                    >
                      {t.rooms.keyKeeper}
                    </label>
                    <select
                      value={newRoomForm.keyPersonId || ""}
                      onChange={(e) => setNewRoomForm({ ...newRoomForm, keyPersonId: e.target.value })}
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "0.55rem",
                        background: "#1e293b",
                        border: "1px solid #334155",
                        color: "white",
                        borderRadius: "6px"
                      }}
                    >
                      <option value="">{t.rooms.none}</option>
                      {roster.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.email || t.rooms.noEmail || "Không có email"})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem" }}>
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.8rem",
                        color: "#94a3b8",
                        marginBottom: "0.25rem",
                        fontWeight: "bold"
                      }}
                    >
                      {t.rooms.cateringStaff}
                    </label>
                    <select
                      value={newRoomForm.cateringPersonId || ""}
                      onChange={(e) =>
                        setNewRoomForm({ ...newRoomForm, cateringPersonId: e.target.value })
                      }
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "0.55rem",
                        background: "#1e293b",
                        border: "1px solid #334155",
                        color: "white",
                        borderRadius: "6px"
                      }}
                    >
                      <option value="">{t.rooms.none}</option>
                      {roster.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.email || t.rooms.noEmail || "Không có email"})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.8rem",
                        color: "#94a3b8",
                        marginBottom: "0.25rem",
                        fontWeight: "bold"
                      }}
                    >
                      {t.rooms.itSupport}
                    </label>
                    <select
                      value={newRoomForm.itPersonId || ""}
                      onChange={(e) => setNewRoomForm({ ...newRoomForm, itPersonId: e.target.value })}
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "0.55rem",
                        background: "#1e293b",
                        border: "1px solid #334155",
                        color: "white",
                        borderRadius: "6px"
                      }}
                    >
                      <option value="">{t.rooms.none}</option>
                      {roster.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.email || t.rooms.noEmail || "Không có email"})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "0.5rem" }}>
                  <button
                    type="submit"
                    disabled={roomActionLoading}
                    style={{
                      padding: "0.6rem 1.4rem",
                      background: "#f97316",
                      color: "white",
                      border: "none",
                      borderRadius: "6px",
                      cursor: "pointer",
                      fontWeight: "bold"
                    }}
                  >
                    {roomActionLoading ? t.rooms.adding : t.rooms.createRoom}
                  </button>
                </div>
              </form>
            )}

            {/* List of Configured Rooms */}
            <div>
              <h3 style={{ borderBottom: "1px solid #334155", paddingBottom: "0.5rem", color: "#cbd5e1" }}>
                {t.rooms.configuredRooms}
              </h3>
              <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
                <table className="dx-table" style={{ width: "100%", minWidth: "620px", borderCollapse: "collapse", textAlign: "left", fontSize: "0.85rem" }}>
                  <thead>
                    <tr style={{ background: "#1e293b", color: "#94a3b8" }}>
                      <th style={{ padding: "0.5rem" }}>{t.rooms.roomName}</th>
                      <th style={{ padding: "0.5rem" }}>{t.rooms.colCap}</th>
                      <th style={{ padding: "0.5rem" }}>{t.rooms.colApprover}</th>
                      <th style={{ padding: "0.5rem" }}>{t.rooms.colKeyKeeper}</th>
                      <th style={{ padding: "0.5rem" }}>{t.rooms.colCatering}</th>
                      <th style={{ padding: "0.5rem" }}>{t.rooms.colItTech}</th>
                      <th style={{ padding: "0.5rem" }}>{t.rooms.colActions}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rooms.map((r) => (
                      <tr key={r.id} style={{ borderBottom: "1px solid #1e293b", color: "#f8fafc" }}>
                        <td style={{ padding: "0.5rem", fontWeight: "bold" }}>{r.name}</td>
                        <td style={{ padding: "0.5rem" }}>{r.capacity}</td>
                        <td style={{ padding: "0.5rem" }}>
                          {r.approver?.name || (
                            <span style={{ color: "#34d399", fontSize: "0.8rem" }}>
                              {t.rooms.autoApproved}
                            </span>
                          )}
                        </td>
                        <td style={{ padding: "0.5rem" }}>{r.keyPerson?.name || "--"}</td>
                        <td style={{ padding: "0.5rem" }}>{r.cateringPerson?.name || "--"}</td>
                        <td style={{ padding: "0.5rem" }}>{r.itPerson?.name || "--"}</td>
                        <td style={{ padding: "0.5rem", display: "flex", gap: "0.5rem" }}>
                          <button
                            onClick={() => setEditingRoom(r)}
                            style={{
                              background: "#3b82f6",
                              color: "white",
                              border: "none",
                              padding: "0.3rem 0.6rem",
                              borderRadius: "4px",
                              cursor: "pointer",
                              fontSize: "0.75rem"
                            }}
                          >
                            {t.rooms.edit}
                          </button>
                          <button
                            onClick={() => handleDeleteRoom(r.id)}
                            style={{
                              background: "#ef4444",
                              color: "white",
                              border: "none",
                              padding: "0.3rem 0.6rem",
                              borderRadius: "4px",
                              cursor: "pointer",
                              fontSize: "0.75rem"
                            }}
                          >
                            {t.rooms.delete}
                          </button>
                        </td>
                      </tr>
                    ))}
                    {rooms.length === 0 && (
                      <tr>
                        <td colSpan={7} style={{ textAlign: "center", padding: "1rem", color: "#64748b" }}>
                          {t.rooms.noRoomsConfiguredCreate}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Scheduling Assistant Modal */}
      {showScheduler && (
        <SchedulingAssistant
          initialRoomId={selectedRoomId}
          defaultDate={schedulerDate}
          onClose={() => {
            setShowScheduler(false);
            setSchedulerDate(undefined);
          }}
          onScheduled={() => {
            setShowScheduler(false);
            setSchedulerDate(undefined);
            fetchData();
          }}
        />
      )}

      {/* Event Details Modal */}
      {selectedEventId && (
        <EventDetailsModal
          eventId={selectedEventId}
          onClose={() => {
            setSelectedEventId(null);
            fetchData();
          }}
        />
      )}
    </div>
  );
}

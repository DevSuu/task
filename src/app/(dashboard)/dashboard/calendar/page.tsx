"use client";

import { useState, useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import styles from "./calendar.module.css";
import { useSession } from "next-auth/react";
import { useLanguage } from "@/lib/i18n/LanguageContext";

import TaskDetailsModal from "@/components/TaskDetailsModal";
import EventDetailsModal from "@/components/EventDetailsModal";
import SchedulingAssistant from "@/components/SchedulingAssistant";

type CalendarTask = {
  id: string;
  title: string;
  status: string;
  dueDate: string | null;
  originalDueDate: string | null;
  extensionStrikes: number;
  createdAt: string;
  updatedAt: string;
  assignees: { id: string; name: string; role: string }[];
};

export default function CalendarPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { t, language } = useLanguage();
  const locale = language === 'vi' ? 'vi-VN' : 'en-US';

  const getMonthName = (year: number, month: number) =>
    new Date(year, month, 1).toLocaleString(locale, { month: 'long', year: 'numeric' });

  const getDayName = (dayIndex: number) =>
    new Date(2023, 0, dayIndex + 1).toLocaleString(locale, { weekday: 'short' });
  const { data: session } = useSession();
  const [tasks, setTasks] = useState<CalendarTask[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [showScheduler, setShowScheduler] = useState(false);
  const [viewMode, setViewMode] = useState<"day" | "week" | "month">("month");
  const [weekSelectedDay, setWeekSelectedDay] = useState<Date>(new Date());
  const [monthSelectedDay, setMonthSelectedDay] = useState<Date | null>(null);
  const [integrationInfo, setIntegrationInfo] = useState<any>(null);
  const [showIntegrations, setShowIntegrations] = useState(false);

  useEffect(() => {
    const savedView = sessionStorage.getItem("calViewMode");
    if (savedView === "day" || savedView === "week" || savedView === "month") {
      setViewMode(savedView);
    }
    const savedDate = sessionStorage.getItem("calCurrentDate");
    if (savedDate) {
      setCurrentDate(new Date(savedDate));
    }
  }, []);

  useEffect(() => {
    sessionStorage.setItem("calViewMode", viewMode);
  }, [viewMode]);

  useEffect(() => {
    sessionStorage.setItem("calCurrentDate", currentDate.toISOString());
  }, [currentDate]);

  useEffect(() => {
     const scrollEl = document.getElementById("calendar-daily-scroll");
     if (scrollEl) {
        const savedScroll = sessionStorage.getItem("calScrollTop");
        if (savedScroll) scrollEl.scrollTop = parseInt(savedScroll, 10);
     }
  }, [viewMode, currentDate, monthSelectedDay, weekSelectedDay, events]);

  // Filters
  const [showTasks, setShowTasks] = useState(true);
  const [showMeetings, setShowMeetings] = useState(true);

  const refreshTasks = () => {
    fetch(`/api/calendar?t=${Date.now()}`)
      .then((res) => res.json())
      .then((data) => setTasks(Array.isArray(data) ? data : []));
      
    fetch(`/api/calendar/events?includeCancelled=true&t=${Date.now()}`)
      .then((res) => res.json())
      .then((data) => setEvents(Array.isArray(data) ? data : []));
  };

  useEffect(() => {
    refreshTasks();
    fetch("/api/calendar/integrations")
      .then((res) => res.ok ? res.json() : null)
      .then((data) => setIntegrationInfo(data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const eventId = searchParams.get("eventId");
    if (eventId) {
      if (eventId.startsWith("booking-")) {
        router.push(`/bookings/${eventId.replace("booking-", "")}`);
      } else {
        setSelectedEventId(eventId);
      }
    }
  }, [searchParams, router]);

  const copyCalendarFeed = async () => {
    const feedUrl = integrationInfo?.ics?.feedUrl;
    if (!feedUrl) return;
    await navigator.clipboard.writeText(feedUrl);
    alert(t.calendar.alerts?.feedCopied || "Calendar feed link copied.");
  };

  const syncExistingGoogleMeetings = async () => {
    const res = await fetch("/api/calendar/sync-google", { method: "POST" });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      alert(data?.error || t.calendar.alerts?.syncFailed || "Google sync failed.");
      return;
    }
    alert((t.calendar.alerts?.syncSuccess || "Google sync complete. Synced {synced}/{total} meetings.")
      .replace("{synced}", data.synced)
      .replace("{total}", data.total)
    );
  };

  const getDaysInMonth = (year: number, month: number) => {
    return new Date(year, month + 1, 0).getDate();
  };

  const getFirstDayOfMonth = (year: number, month: number) => {
    return new Date(year, month, 1).getDay();
  };

  const currentYear = currentDate.getFullYear();
  const currentMonth = currentDate.getMonth();

  const prevPeriod = () => {
    if (viewMode === "month") setCurrentDate(new Date(currentYear, currentMonth - 1, 1));
    if (viewMode === "week") setCurrentDate(new Date(currentYear, currentMonth, currentDate.getDate() - 7));
    if (viewMode === "day") setCurrentDate(new Date(currentYear, currentMonth, currentDate.getDate() - 1));
  };

  const nextPeriod = () => {
    if (viewMode === "month") setCurrentDate(new Date(currentYear, currentMonth + 1, 1));
    if (viewMode === "week") setCurrentDate(new Date(currentYear, currentMonth, currentDate.getDate() + 7));
    if (viewMode === "day") setCurrentDate(new Date(currentYear, currentMonth, currentDate.getDate() + 1));
  };



  const getTasksForDate = (cellDate: Date) => {
    if (!showTasks) return [];
    
    cellDate.setHours(0,0,0,0);
    
    return tasks.filter(t => {
      if (t.status === "Done") {
        const doneDate = new Date(t.updatedAt || t.dueDate || t.createdAt);
        doneDate.setHours(0,0,0,0);
        return cellDate.getTime() === doneDate.getTime();
      }
      
      if (t.status === "In Progress") {
        const start = new Date(t.createdAt);
        start.setHours(0,0,0,0);
        const end = t.dueDate ? new Date(t.dueDate) : new Date();
        end.setHours(0,0,0,0);
        if (end < start) return cellDate.getTime() === end.getTime();
        return cellDate >= start && cellDate <= end;
      }
      
      if (!t.dueDate) return false;
      
      const due = new Date(t.dueDate);
      due.setHours(0,0,0,0);
      return cellDate.getTime() === due.getTime();
    });
  };

  const getEventsForDate = (cellDate: Date) => {
    if (!showMeetings) return [];
    
    cellDate.setHours(0,0,0,0);
    return events.filter(e => {
        const start = new Date(e.startTime);
        start.setHours(0,0,0,0);
        return start.getTime() === cellDate.getTime();
    });
  };

  const getTaskUrgency = (task: any) => {
     if (!task.dueDate) return { color: '#10b981', bg: 'rgba(16, 185, 129, 0.15)' }; 
     const now = new Date();
     now.setHours(0,0,0,0);
     const due = new Date(task.dueDate);
     due.setHours(0,0,0,0);
     
     const created = new Date(task.createdAt || new Date());
     created.setHours(0,0,0,0);
     
     const totalDuration = due.getTime() - created.getTime();
     if (totalDuration <= 0 || now.getTime() >= due.getTime()) {
         return { color: '#ef4444', bg: 'rgba(239, 68, 68, 0.15)' }; // Overdue or due today
     }
     
     const elapsed = now.getTime() - created.getTime();
     const percentElapsed = elapsed / totalDuration;
     
     if (percentElapsed >= 0.9) return { color: '#f97316', bg: 'rgba(249, 115, 22, 0.15)' }; // 90%+ elapsed
     if (percentElapsed >= 0.75) return { color: '#eab308', bg: 'rgba(234, 179, 8, 0.15)' }; // 75%+ elapsed
     if (percentElapsed >= 0.5) return { color: '#84cc16', bg: 'rgba(132, 204, 22, 0.15)' }; // 50%+ elapsed
     return { color: '#10b981', bg: 'rgba(16, 185, 129, 0.15)' }; // <50% elapsed
  };

  const renderBadge = (task: any) => {
      let badgeContent;
      let customStyle: React.CSSProperties = { borderRadius: '6px', padding: '0.35rem 0.6rem', boxShadow: '0 2px 4px rgba(0,0,0,0.2)' };
      let extraClass = '';
      
      const isOverdue = task.status !== "Done" && task.dueDate && new Date(task.dueDate).setHours(23,59,59,999) < new Date().getTime();
      const alertIcon = isOverdue ? <span style={{marginRight: '4px', color: '#ef4444', fontWeight: 'bold'}} title={t.calendar.deadlinePassed || "Deadline Passed!"}>[!]</span> : null;

      if (task.status === "Done") {
        let isLate = task.extensionStrikes > 0;
        if (!isLate) {
           const targetDate = task.originalDueDate || task.dueDate;
           if (targetDate) {
              const doneD = new Date(task.updatedAt || task.createdAt);
              const origD = new Date(targetDate);
              doneD.setHours(0,0,0,0);
              origD.setHours(0,0,0,0);
              if (doneD > origD) isLate = true;
           }
        }
        
        badgeContent = <span className={styles.taskTitle}>{task.title}</span>;
        extraClass = isLate ? styles.DoneLate : styles.Done;
      } else {
        const urgency = getTaskUrgency(task);
        const isBlocked = task.status === "Blocked";
        
        customStyle = {
          ...customStyle,
          background: urgency.bg,
          borderLeft: `4px solid ${urgency.color}`,
          borderTop: '1px solid rgba(255,255,255,0.05)',
          borderRight: '1px solid rgba(255,255,255,0.05)',
          borderBottom: '1px solid rgba(255,255,255,0.05)',
        };
        
        const prefixIcon = isBlocked ? <span style={{marginRight: '4px', color: '#ef4444', fontWeight: 'bold'}} title={t.calendar.statusBlocked || "Blocked"}>[!]</span> : alertIcon;
        
        badgeContent = (
          <div style={{ display: 'flex', alignItems: 'center', width: '100%' }}>
            {prefixIcon}
            <span className={styles.taskTitle} style={{ color: 'white', flex: 1 }}>{task.title}</span>
            <span className={styles.taskAssignee} style={{ marginLeft: '6px', background: urgency.color, color: 'white', padding: '2px 6px', borderRadius: '4px', fontSize: '0.65rem', fontWeight: 'bold' }}>
               {task.assignees?.[0]?.name.charAt(0) || "?"}
            </span>
          </div>
        );
      }

      return (
        <div key={task.id} className={`${styles.taskBadge} ${extraClass}`} style={customStyle} title={task.title} onClick={() => setSelectedTaskId(task.taskId || task.id)}>
          {badgeContent}
        </div>
      );
  };


  const renderMonthView = () => {
     const daysInMonth = getDaysInMonth(currentYear, currentMonth);
     const firstDay = getFirstDayOfMonth(currentYear, currentMonth);
     const today = new Date();

     return (
       <div style={{ display: 'flex', flexDirection: 'column', flex: 1, gap: '0.75rem' }}>

         {/* ── Compact calendar grid ─────────────────── */}
         <div style={{ background: '#0f172a', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.07)' }}>
           {/* Day-of-week header row */}
           <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', background: '#0d1526' }}>
             {Array.from({ length: 7 }, (_, i) => getDayName(i)).map((d, i) => (
               <div key={i} style={{ padding: '0.5rem 0', textAlign: 'center', fontSize: '0.65rem', fontWeight: 700, textTransform: 'uppercase', color: '#475569', letterSpacing: '0.04em' }}>{d}</div>
             ))}
           </div>

           {/* Date cells grid */}
           <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: '1px', background: 'rgba(255,255,255,0.04)' }}>
             {Array.from({ length: firstDay }).map((_, i) => (
               <div key={`e-${i}`} style={{ background: '#0c1220', minHeight: '48px' }} />
             ))}
             {Array.from({ length: daysInMonth }).map((_, i) => {
               const day = i + 1;
               const cellDate = new Date(currentYear, currentMonth, day);
               const dayTasks = getTasksForDate(new Date(cellDate));
               const dayEvents = getEventsForDate(new Date(cellDate));
               const total = dayTasks.length + dayEvents.length;
               const isToday = currentYear === today.getFullYear() && currentMonth === today.getMonth() && day === today.getDate();
               const isSelected = monthSelectedDay?.getDate() === day && monthSelectedDay?.getMonth() === currentMonth && monthSelectedDay?.getFullYear() === currentYear;


               return (
                 <div
                   key={day}
                   onClick={() => setMonthSelectedDay(isSelected ? null : cellDate)}
                   style={{
                     background: isSelected ? '#1b2f4a' : isToday ? '#1a2540' : '#111827',
                     minHeight: '48px',
                     display: 'flex',
                     flexDirection: 'column',
                     alignItems: 'center',
                     justifyContent: 'flex-start',
                     paddingTop: '6px',
                     paddingBottom: '6px',
                     gap: '4px',
                     cursor: 'pointer',
                     outline: isSelected ? '2px solid #f97316' : isToday ? '1px solid rgba(249, 115, 22,0.4)' : 'none',
                     outlineOffset: '-1px',
                     transition: 'background 0.15s',
                   }}
                 >
                   <span style={{
                     fontSize: '0.82rem',
                     fontWeight: isToday ? 800 : 500,
                     color: isToday ? 'white' : isSelected ? '#fdba74' : '#94a3b8',
                     background: isToday ? '#f97316' : 'transparent',
                     borderRadius: '50%',
                     width: '24px',
                     height: '24px',
                     display: 'flex',
                     alignItems: 'center',
                     justifyContent: 'center',
                     flexShrink: 0,
                   }}>{day}</span>
                   <div style={{ display: 'flex', gap: '2px', flexWrap: 'wrap', justifyContent: 'center' }}>
                     {dayTasks.length > 0 && (
                       <span style={{ fontSize: '0.6rem', fontWeight: 700, color: 'white', background: '#f97316', borderRadius: '4px', padding: '1px 4px', lineHeight: 1.2 }}>
                         {dayTasks.length}
                       </span>
                     )}
                     {dayEvents.length > 0 && (
                       <span style={{ fontSize: '0.6rem', fontWeight: 700, color: 'white', background: '#10b981', borderRadius: '4px', padding: '1px 4px', lineHeight: 1.2 }}>
                         {dayEvents.length}
                       </span>
                     )}
                   </div>
                 </div>
               );
             })}
           </div>
         </div>

         {/* ── Selected day schedule ───────────────────── */}
         {monthSelectedDay ? (
           <div style={{ flex: 1, minHeight: 0 }}>
             <div style={{ marginBottom: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
               <span style={{ color: '#fdba74', fontWeight: 700, fontSize: '0.95rem' }}>
                 {monthSelectedDay.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}
               </span>
               <button onClick={() => setMonthSelectedDay(null)} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: '1rem' }}>X</button>
             </div>
             {renderDailySchedule(monthSelectedDay)}
           </div>
         ) : (
           <p style={{ textAlign: 'center', color: '#334155', fontSize: '0.85rem', marginTop: '0.25rem' }}>{t.calendar.tapDate}</p>
         )}
       </div>
     );
  };


  const renderDailySchedule = (targetDate: Date) => {
      const dayTasks = getTasksForDate(targetDate);
      const dayEvents = getEventsForDate(targetDate);
      const ROW_H = 64; // px per hour
      const GUTTER = 54; // width of time label column
      const hours = Array.from({ length: 24 }).map((_, i) => i);

      const fmtHour = (h: number) =>
        language === 'vi'
          ? `${h.toString().padStart(2, '0')}:00`
          : (h === 0 ? '12 AM' : h < 12 ? `${h} AM` : h === 12 ? '12 PM' : `${h - 12} PM`);

      // Deduplicate events strictly by ID (in case API returns duplicates)
      const uniqueEvents: any[] = [];
      const seen = new Set();
      for (const ev of dayEvents) {
          if (!seen.has(ev.id)) {
             seen.add(ev.id);
             uniqueEvents.push(ev);
          }
      }

      // ── Robust Cluster-based Layout ──
      const getT = (d: any) => new Date(d).getTime();
      const doOverlap = (a: any, b: any) => {
        const aS = getT(a.startTime), aE = getT(a.endTime);
        const bS = getT(b.startTime), bE = getT(b.endTime);
        return aS < bE && bS < aE;
      };

      const evts = [...uniqueEvents].sort((a: any, b: any) => getT(a.startTime) - getT(b.startTime) || (a.id||"").localeCompare(b.id||""));
      const eventLayout: Record<string, { left: string; width: string; debug: string }> = {};
      const visited = new Set<string>();

      for (let i = 0; i < evts.length; i++) {
        if (visited.has(evts[i].id)) continue;
        const cluster: any[] = [];
        const queue = [evts[i]];
        visited.add(evts[i].id);
        while (queue.length > 0) {
          const cur = queue.shift()!;
          cluster.push(cur);
          for (const pot of evts) {
            if (!visited.has(pot.id) && doOverlap(cur, pot)) {
              visited.add(pot.id);
              queue.push(pot);
            }
          }
        }
        cluster.sort((a, b) => getT(a.startTime) - getT(b.startTime));
        const columns: any[][] = [];
        for (const ev of cluster) {
          let placed = false;
          for (const col of columns) {
            if (getT(col[col.length-1].endTime) <= getT(ev.startTime)) {
              col.push(ev);
              placed = true;
              break;
            }
          }
          if (!placed) columns.push([ev]);
        }
        const colCount = columns.length;
        columns.forEach((col, idx) => {
          col.forEach(ev => {
            const pct = 100 / colCount;
            eventLayout[ev.id] = {
              left: `${idx * pct}%`,
              width: `${pct}%`,
              debug: `cols:${colCount} idx:${idx}`
            };
          });
        });
      }

      return (
         <div style={{ background: '#1e293b', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', overflow: 'hidden', display: 'flex', flexDirection: 'column', flex: 1 }}>

            {/* ── Kanban tasks header ───────────────────── */}
            <div style={{ padding: '0.85rem 1rem', background: '#0f172a', borderBottom: '1px solid rgba(255,255,255,0.06)', flexShrink: 0 }}>
               <h4 style={{ color: '#64748b', fontSize: '0.7rem', textTransform: 'uppercase', marginBottom: '0.5rem', letterSpacing: '0.05em' }}>{t.calendar.kanbanItems}</h4>
               {dayTasks.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                     {dayTasks.map(renderBadge)}
                  </div>
               ) : (
                  <p style={{ color: '#334155', fontStyle: 'italic', fontSize: '0.8rem', margin: 0 }}>{t.calendar.noDeadlines}</p>
               )}
            </div>

            {/* ── 24‑hour timeline  ─────────────────────── */}
            <div 
               id="calendar-daily-scroll"
               className={styles.dailyScroll}
               style={{ flex: 1, overflowY: 'auto', background: '#0f1829' }}
               onScroll={(e) => sessionStorage.setItem("calScrollTop", e.currentTarget.scrollTop.toString())}
            >
               {/* Two-column layout: time-gutter | event area */}
               <div style={{ display: 'flex', position: 'relative', minHeight: `${24 * ROW_H}px` }}>

                  {/* Left: time gutter */}
                  <div style={{ width: `${GUTTER}px`, flexShrink: 0, position: 'relative' }}>
                     {hours.map(hour => (
                        <div key={hour} style={{ height: `${ROW_H}px`, display: 'flex', alignItems: 'flex-start', paddingTop: '4px', paddingRight: '8px', boxSizing: 'border-box', borderTop: hour === 0 ? 'none' : '1px solid rgba(255,255,255,0.04)' }}>
                           <span style={{ fontSize: '0.68rem', color: '#475569', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', lineHeight: 1 }}>
                              {fmtHour(hour)}
                           </span>
                        </div>
                     ))}
                  </div>

                  {/* Right: event column */}
                  <div style={{ flex: 1, position: 'relative', borderLeft: '1px solid rgba(255,255,255,0.06)' }}>
                     {hours.map(hour => (
                        <div key={hour} style={{ position: 'absolute', top: `${hour * ROW_H}px`, left: 0, right: 0, height: `${ROW_H}px`, borderTop: hour === 0 ? 'none' : '1px solid rgba(255,255,255,0.04)', boxSizing: 'border-box' }} />
                     ))}

                     {/* Current-time indicator */}
                     {(() => {
                        const now = new Date();
                        if (now.toDateString() !== targetDate.toDateString()) return null;
                        const nowMin = now.getHours() * 60 + now.getMinutes();
                        return (
                           <div style={{ position: 'absolute', top: `${(nowMin / 60) * ROW_H}px`, left: 0, right: 0, height: '2px', background: '#ef4444', zIndex: 100, borderRadius: '1px' }}>
                              <div style={{ position: 'absolute', left: '-5px', top: '-4px', width: '10px', height: '10px', borderRadius: '50%', background: '#ef4444' }} />
                           </div>
                        );
                     })()}

                     {/* Events */}
                     {evts.map((event: any) => {
                         const start = new Date(event.startTime);
                         const end   = new Date(event.endTime);
                         const isCancelled = event.approvalStatus === "CANCELLED";
                         
                         // Fix: Use total minutes for height to support crossing midnight
                         const startMin = start.getHours() * 60 + start.getMinutes();
                         const topPx    = (startMin / 60) * ROW_H;
                         
                         const durationMin = (end.getTime() - start.getTime()) / 60000;
                         const heightPx    = Math.max((durationMin / 60) * ROW_H, 30);

                         const layout = eventLayout[event.id] || { left: '0%', width: '100%', debug: 'none' };
                         const isAttending =
                           event.organizerId === session?.user?.id ||
                           (event.attendees && event.attendees.some((a: any) => a.id === session?.user?.id)) ||
                           (event.attendeeGroups && event.attendeeGroups.some((g: any) => g.members?.some((m: any) => m.id === session?.user?.id)));
                         const opacity = isCancelled ? 0.45 : isAttending ? 1 : 0.5;

                         return (
                            <div
                               key={`ev-${event.id}`}
                               data-debug={layout.debug}
                               onClick={() => {
                                  if (event.isMachineBooking) {
                                     router.push(`/bookings/${event.bookingId}`);
                                  } else {
                                     setSelectedEventId(event.id);
                                  }
                               }}
                               style={{
                                  position: 'absolute',
                                  top: `${topPx}px`,
                                  height: `${heightPx}px`,
                                  left: `calc(${layout.left} + 2px)`,
                                  width: `calc(${layout.width} - 4px)`,
                                  boxSizing: 'border-box',
                                  opacity,
                                  background: isCancelled ? 'rgba(71,85,105,0.75)' : event.isPrivate ? 'rgba(71,85,105,0.9)' : event.isMachineBooking ? 'linear-gradient(135deg, rgba(139, 92, 246, 0.95), rgba(236, 72, 153, 0.95))' : 'linear-gradient(135deg,rgba(30,64,175,0.95),rgba(249, 115, 22,0.95))',
                                  color: 'white',
                                  borderRadius: '6px',
                                  borderLeft: `5px solid ${isCancelled ? '#94a3b8' : event.isPrivate ? '#94a3b8' : event.isMachineBooking ? '#ec4899' : '#fb923c'}`,
                                  padding: '6px 8px',
                                  fontSize: '0.8rem',
                                  boxShadow: '0 6px 16px rgba(0,0,0,0.4)',
                                  overflow: 'hidden',
                                  cursor: 'pointer',
                                  zIndex: 10,
                                  transition: 'all 0.2s',
                                  border: '1px solid rgba(255,255,255,0.1)',
                                  textDecoration: isCancelled ? 'line-through' : 'none'
                               }}
                               title={`${isCancelled ? (t.calendar.cancelledTag || '[Đã hủy] ') : ''}${event.title}\n${start.toLocaleTimeString()} - ${end.toLocaleTimeString()}`}
                            >
                               <strong style={{ fontSize: '0.82rem', display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginBottom: '2px' }}>
                                 {event.title}
                               </strong>
                               <div style={{ fontSize: '0.7rem', opacity: 0.9, whiteSpace: 'nowrap' }}>
                                  {start.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})} – {end.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}
                               </div>
                            </div>
                         );
                     })}
                  </div>
               </div>
            </div>
         </div>
      );
  };



  const renderWeekView = () => {
      const startOfWeek = new Date(currentDate);
      startOfWeek.setDate(currentDate.getDate() - currentDate.getDay());
      startOfWeek.setHours(0,0,0,0);

      const weekDays = Array.from({ length: 7 }).map((_, i) => {
          const d = new Date(startOfWeek);
          d.setDate(startOfWeek.getDate() + i);
          return d;
      });

      const today = new Date();

      // Ensure weekSelectedDay is within this week
      const activeDay = weekDays.find(d =>
        d.toDateString() === weekSelectedDay.toDateString()
      ) || weekDays.find(d => d.toDateString() === today.toDateString()) || weekDays[0];

      return (
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, gap: '0.75rem' }}>
          {/* Day-picker strip — compact, same density as month cells */}
          <div style={{ background: '#0f172a', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.07)' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: '1px', background: 'rgba(255,255,255,0.04)' }}>
              {weekDays.map(d => {
                const isToday = d.toDateString() === today.toDateString();
                const isActive = d.toDateString() === activeDay.toDateString();
                const dayTasks = getTasksForDate(new Date(d));
                const dayEvents = getEventsForDate(new Date(d));
                return (
                  <div
                    key={d.getTime()}
                    onClick={() => setWeekSelectedDay(new Date(d))}
                    style={{
                      background: isActive ? '#1b2f4a' : isToday ? '#1a2540' : '#111827',
                      minHeight: '56px',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'flex-start',
                      paddingTop: '5px',
                      paddingBottom: '5px',
                      gap: '3px',
                      cursor: 'pointer',
                      outline: isActive ? '2px solid #f97316' : isToday ? '1px solid rgba(249, 115, 22,0.4)' : 'none',
                      outlineOffset: '-1px',
                      transition: 'background 0.15s',
                    }}
                  >
                    {/* Weekday label */}
                    <span style={{ fontSize: '0.6rem', fontWeight: 700, textTransform: 'uppercase', color: isToday ? '#fb923c' : '#475569', letterSpacing: '0.04em' }}>
                      {d.toLocaleDateString(locale, { weekday: 'short' })}
                    </span>
                    {/* Date number circle */}
                    <span style={{
                      fontSize: '0.82rem',
                      fontWeight: isToday ? 800 : 500,
                      color: isToday ? 'white' : isActive ? '#fdba74' : '#94a3b8',
                      background: isToday ? '#f97316' : 'transparent',
                      borderRadius: '50%',
                      width: '24px',
                      height: '24px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}>{d.getDate()}</span>
                    {/* Count badge */}
                    <div style={{ display: 'flex', gap: '2px', flexWrap: 'wrap', justifyContent: 'center' }}>
                      {dayTasks.length > 0 && (
                        <span style={{ fontSize: '0.6rem', fontWeight: 700, color: 'white', background: '#f97316', borderRadius: '4px', padding: '1px 4px', lineHeight: 1.2 }}>
                          {dayTasks.length}
                        </span>
                      )}
                      {dayEvents.length > 0 && (
                        <span style={{ fontSize: '0.6rem', fontWeight: 700, color: 'white', background: '#10b981', borderRadius: '4px', padding: '1px 4px', lineHeight: 1.2 }}>
                          {dayEvents.length}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Day schedule — identical to Day mode */}
          {renderDailySchedule(activeDay)}
        </div>
      );
  };


  return (
    <div className={styles.calendarContainer}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
             <span>{t.calendar.title}</span>
          </h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.4rem' }}>
             <button onClick={() => setShowScheduler(true)} style={{ background: 'linear-gradient(90deg, #f97316, #ea580c)', border: 'none', color: 'white', padding: '0.4rem 1rem', borderRadius: '24px', fontSize: '0.85rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.5rem', boxShadow: '0 4px 6px -1px rgba(234, 88, 12, 0.5)' }}>
                {t.calendar.outlookAssistant}
             </button>
             <button onClick={() => setShowIntegrations(prev => !prev)} style={{ background: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.4)', color: '#6ee7b7', padding: '0.4rem 1rem', borderRadius: '24px', fontSize: '0.85rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                {t.calendar.syncCalendarBtn || "Đồng bộ lịch"}
             </button>
          </div>
          <p className={styles.subtitle}>
            {t.calendar.viewingAs} <strong>{session?.user?.role}</strong> - {
              session?.user?.role === "Admin" ? t.calendar.allSchedules : 
              session?.user?.role === "Manager" ? t.calendar.deptSchedule : t.calendar.yourSchedule
            }
          </p>
        </div>
        
        <div className={styles.controlsGroup}>
           {/* Display Toggles */}
           <div className={styles.filterToggleGroup} style={{ display: 'flex', gap: '1rem', marginRight: '1.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
             <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#f97316', fontSize: '0.85rem', cursor: 'pointer', fontWeight: 'bold' }}>
               <input type="checkbox" checked={showTasks} onChange={e => setShowTasks(e.target.checked)} style={{ accentColor: '#f97316', width: '16px', height: '16px' }} />
               {t.calendar.tasksFilter}
             </label>
             <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#10b981', fontSize: '0.85rem', cursor: 'pointer', fontWeight: 'bold' }}>
               <input type="checkbox" checked={showMeetings} onChange={e => setShowMeetings(e.target.checked)} style={{ accentColor: '#10b981', width: '16px', height: '16px' }} />
               {t.calendar.meetingsFilter}
             </label>
           </div>

           {/* Date Navigation & Magic Jumper */}
           <div className={styles.controls} style={{ background: 'rgba(0,0,0,0.4)', borderRadius: '24px', padding: '6px 14px', border: '1px solid rgba(255,255,255,0.05)' }}>
             <button onClick={prevPeriod} className={styles.navBtn}>&larr;</button>
             
             <div style={{ position: 'relative', margin: '0 0.5rem', display: 'flex', alignItems: 'center' }}>
                <span className={styles.currentMonth} style={{ whiteSpace: 'nowrap', cursor: 'pointer' }}>
                   {viewMode === "month" ? getMonthName(currentYear, currentMonth) : 
                    viewMode === "day" ? currentDate.toLocaleDateString(locale, {weekday: 'long', month:'short', day:'numeric', year:'numeric'}) :
                    `${t.calendar.weekOf} ${new Date(currentDate.getTime() - (currentDate.getDay() * 86400000)).toLocaleDateString(locale, {month:'short', day:'numeric'})}`
                   }
                </span>
                {/* Invisible native picker overlay */}
                <input 
                   type="date" 
                   value={`${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(currentDate.getDate()).padStart(2, '0')}`}
                   onChange={(e) => {
                      if (e.target.value) {
                         const parts = e.target.value.split('-');
                         setCurrentDate(new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2])));
                      }
                   }}
                   style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }}
                />
             </div>

             <button onClick={nextPeriod} className={styles.navBtn}>&rarr;</button>
           </div>

           {/* View Mode Segmented Control */}
           <div className={styles.viewSwitchGroup} style={{ display: 'flex', background: 'rgba(0,0,0,0.4)', borderRadius: '24px', padding: '4px', marginLeft: '1.5rem', border: '1px solid rgba(255,255,255,0.05)' }}>
             <button onClick={() => setViewMode("day")} style={{ border: 'none', background: viewMode === "day" ? '#f97316' : 'transparent', color: viewMode === "day" ? 'white' : '#94a3b8', padding: '6px 16px', borderRadius: '24px', cursor: 'pointer', transition: 'all 0.2s', fontWeight: 'bold' }}>{t.calendar.dayMode}</button>
             <button onClick={() => setViewMode("week")} style={{ border: 'none', background: viewMode === "week" ? '#f97316' : 'transparent', color: viewMode === "week" ? 'white' : '#94a3b8', padding: '6px 16px', borderRadius: '24px', cursor: 'pointer', transition: 'all 0.2s', fontWeight: 'bold' }}>{t.calendar.weekMode}</button>
             <button onClick={() => setViewMode("month")} style={{ border: 'none', background: viewMode === "month" ? '#f97316' : 'transparent', color: viewMode === "month" ? 'white' : '#94a3b8', padding: '6px 16px', borderRadius: '24px', cursor: 'pointer', transition: 'all 0.2s', fontWeight: 'bold' }}>{t.calendar.monthMode}</button>
           </div>
        </div>
      </header>

      {showIntegrations && (
        <div style={{ marginBottom: '1rem', background: '#0f172a', border: '1px solid rgba(16,185,129,0.25)', borderRadius: '10px', padding: '1rem', display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', color: '#cbd5e1' }}>
          <strong style={{ color: '#6ee7b7', marginRight: '0.5rem' }}>{t.calendar.syncTitle}</strong>
          <button type="button" onClick={copyCalendarFeed} disabled={!integrationInfo?.ics?.feedUrl} style={{ background: '#334155', color: 'white', border: 'none', borderRadius: '6px', padding: '0.5rem 0.8rem', cursor: integrationInfo?.ics?.feedUrl ? 'pointer' : 'not-allowed' }}>
            {t.calendar.copyIcs}
          </button>
          <button type="button" onClick={() => integrationInfo?.ics?.googleSubscribeUrl && window.open(integrationInfo.ics.googleSubscribeUrl, '_blank')} disabled={!integrationInfo?.ics?.googleSubscribeUrl} style={{ background: '#10b981', color: 'white', border: 'none', borderRadius: '6px', padding: '0.5rem 0.8rem', cursor: integrationInfo?.ics?.googleSubscribeUrl ? 'pointer' : 'not-allowed' }}>
            {t.calendar.addToGoogle}
          </button>
          <button type="button" onClick={() => alert("Chức năng đang hoàn thiện.")} style={{ background: '#2563eb', color: 'white', border: 'none', borderRadius: '6px', padding: '0.5rem 0.8rem', cursor: 'pointer' }}>
            {t.calendar.connectGoogle}
          </button>
          <button type="button" onClick={() => alert("Chức năng đang hoàn thiện.")} style={{ background: '#7c3aed', color: 'white', border: 'none', borderRadius: '6px', padding: '0.5rem 0.8rem', cursor: 'pointer' }}>
            {t.calendar.syncExisting}
          </button>
          <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
            {t.calendar.syncFooter}
          </span>
        </div>
      )}

      {/* Dynamic View Router */}
      {viewMode === "month" && renderMonthView()}
      {viewMode === "week" && renderWeekView()}
      {viewMode === "day" && renderDailySchedule(currentDate)}

      {selectedTaskId && (() => {
        const found = tasks.find(t => t.id === selectedTaskId);
        if (found) {
          return (
            <TaskDetailsModal
              task={found as any}
              accessContext="calendar"
              onClose={() => setSelectedTaskId(null)}
              onUpdate={refreshTasks}
            />
          );
        }
        // Fallback: task not in local array (e.g. subtask click where parent task isn't in calendar view)
        return (
          <CalendarTaskFetcher
            taskId={selectedTaskId}
            onClose={() => setSelectedTaskId(null)}
            onUpdate={refreshTasks}
          />
        );
      })()}

      {selectedEventId && (
        <EventDetailsModal
           eventId={selectedEventId}
           onClose={() => setSelectedEventId(null)}
        />
      )}

      {showScheduler && (
         <SchedulingAssistant 
            onClose={() => setShowScheduler(false)}
            onScheduled={() => {
               setShowScheduler(false);
                refreshTasks();
             }}
          />
       )}
     </div>
   );
}

/** Fallback: fetch a task by ID when it's not already in the local calendar array */
function CalendarTaskFetcher({ taskId, onClose, onUpdate }: { taskId: string; onClose: () => void; onUpdate: () => void }) {
  const { t } = useLanguage();
  const [task, setTask] = useState<any>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetch(`/api/tasks/${taskId}?context=calendar`)
      .then(res => {
        if (!res.ok) throw new Error("Not found");
        return res.json();
      })
      .then(data => setTask(data))
      .catch(() => setError(true));
  }, [taskId]);

  if (error) {
    return (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={onClose}>
        <div style={{ background: '#1e293b', padding: '2rem', borderRadius: '12px', color: '#f87171', maxWidth: '400px', textAlign: 'center', border: '1px solid rgba(255,255,255,0.1)' }} onClick={e => e.stopPropagation()}>
          <p style={{ marginBottom: '1rem' }}>{t.calendar.cannotLoadTask || "Không thể tải thông tin nhiệm vụ này."}</p>
          <button onClick={onClose} style={{ background: '#f97316', color: 'white', border: 'none', padding: '0.5rem 1.5rem', borderRadius: '8px', cursor: 'pointer' }}>{t.calendar.closeBtn || "Đóng"}</button>
        </div>
      </div>
    );
  }

  if (!task) {
    return (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ background: '#1e293b', padding: '2rem 3rem', borderRadius: '12px', color: '#94a3b8', display: 'flex', alignItems: 'center', gap: '0.75rem', border: '1px solid rgba(255,255,255,0.1)' }}>
          <div style={{ width: '1.25rem', height: '1.25rem', border: '2px solid #f97316', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
          {t.trash?.loading || "Đang tải..."}
          <style dangerouslySetInnerHTML={{__html: `@keyframes spin { to { transform: rotate(360deg); } }`}} />
        </div>
      </div>
    );
  }

  return (
    <TaskDetailsModal
      task={task}
      accessContext="calendar"
      onClose={onClose}
      onUpdate={onUpdate}
    />
  );
}

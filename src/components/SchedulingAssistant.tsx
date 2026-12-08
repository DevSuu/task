"use client";

import React, { useState, useEffect, useMemo, useDeferredValue, useCallback } from "react";
import styles from "./modal.module.css";
import { useSession } from "next-auth/react";
import { normalizeSearch } from "@/lib/stringUtils";
import { useLanguage } from "@/lib/i18n/LanguageContext";

interface SchedulingAssistantProps {
  onClose: () => void;
  onScheduled: () => void;
  defaultDate?: Date;
  initialRoomId?: string;
}

type RecurrenceMode = "none" | "weekly_days" | "interval_days";

const WEEKDAY_ORDER = [0, 1, 2, 3, 4, 5, 6] as const;

export default function SchedulingAssistant({ onClose, onScheduled, defaultDate, initialRoomId }: SchedulingAssistantProps) {
  const { t } = useLanguage();
  const recurrenceText = {
    weekdayLabels: t.scheduler.weekdaysShort || ["CN", "T2", "T3", "T4", "T5", "T6", "T7"],
    invalidTimeRange: t.scheduler.invalidTimeRange || "Giờ kết thúc phải sau giờ bắt đầu.",
    invalidRepeatRange: t.scheduler.invalidRepeatRange || "Ngày kết thúc lặp lại phải bằng hoặc sau ngày bắt đầu.",
    pickRepeatDay: t.scheduler.pickRepeatDay || "Vui lòng chọn ít nhất một ngày trong tuần để lặp lại.",
    invalidRepeatInterval: t.scheduler.invalidRepeatInterval || "Khoảng thời gian lặp lại phải từ 1 đến 30 ngày.",
    repeatSchedule: t.scheduler.repeatSchedule || "Lịch Lặp Lại",
    noRepeat: t.scheduler.noRepeat || "Không lặp lại",
    repeatByWeekday: t.scheduler.repeatByWeekday || "Lặp theo ngày trong tuần",
    repeatEveryXDays: t.scheduler.repeatEveryXDays || "Lặp lại mỗi X ngày",
    repeatIntervalDays: t.scheduler.repeatIntervalDays || "Mỗi X ngày",
    repeatStart: t.scheduler.repeatStart || "Bắt đầu lặp",
    repeatEnd: t.scheduler.repeatEnd || "Kết thúc lặp",
    repeatWeekdays: t.scheduler.repeatWeekdays || "Các ngày trong tuần",
  };
  const { data: session } = useSession();
  
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const formatTime = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const formatDateInput = (d: Date) => {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d);
    const get = (type: string) => parts.find((part) => part.type === type)?.value || "";
    return `${get('year')}-${get('month')}-${get('day')}`;
  };
  
  const todayStr = formatDateInput(new Date());
  const initialDateObj = defaultDate && defaultDate.getTime() > Date.now()
    ? defaultDate
    : new Date(Math.ceil(Date.now() / (15 * 60000)) * (15 * 60000));
  
  const [meetingDate, setMeetingDate] = useState(formatDateInput(initialDateObj));
  const [startTimeStr, setStartTimeStr] = useState(formatTime(initialDateObj));
  const [endTimeStr, setEndTimeStr] = useState(formatTime(new Date(initialDateObj.getTime() + 120 * 60000)));
  const [meetingLink, setMeetingLink] = useState("");
  const [chair, setChair] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [recurrenceMode, setRecurrenceMode] = useState<RecurrenceMode>("none");
  const [recurrenceStartDate, setRecurrenceStartDate] = useState(formatDateInput(initialDateObj));
  const [recurrenceEndDate, setRecurrenceEndDate] = useState(formatDateInput(initialDateObj));
  const [recurrenceWeekdays, setRecurrenceWeekdays] = useState<number[]>([defaultDate ? defaultDate.getDay() : new Date().getDay()]);
  const [recurrenceIntervalDays, setRecurrenceIntervalDays] = useState<number>(7);
  const [meetingType, setMeetingType] = useState<"online" | "in_person">(initialRoomId ? "in_person" : "online");
  const [participantCount, setParticipantCount] = useState<number>(2);
  const [selectedRoomId, setSelectedRoomId] = useState<string>(initialRoomId || "");
  const [availableRooms, setAvailableRooms] = useState<any[]>([]);
  const [suggestedRoom, setSuggestedRoom] = useState<any | null>(null);
  const [roomTakenAlternative, setRoomTakenAlternative] = useState<any | null>(null);
  const [capacityWarning, setCapacityWarning] = useState<boolean>(false);
  const [swapProposal, setSwapProposal] = useState<any | null>(null);
  const [requestingSwap, setRequestingSwap] = useState(false);
  
  const [selectedUsers, setSelectedUsers] = useState<{id: string, name: string, required: boolean}[]>([]);
  const [selectedGroups, setSelectedGroups] = useState<{id: string, name: string, members: {id: string, name: string, required: boolean}[]}[]>([]);
  const [search, setSearch] = useState("");
  const [isFocused, setIsFocused] = useState(false);
  const [showConfirmQuit, setShowConfirmQuit] = useState(false);
  
  const [roster, setRoster] = useState<{ id: string; name: string; orgUnit?: any }[]>([]);
  const [orgs, setOrgs] = useState<any[]>([]);
  
  const [freeBusyMatrix, setFreeBusyMatrix] = useState<{ [userId: string]: any[] }>({});
  const [loadingSchedule, setLoadingSchedule] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const organizerName = roster.find(u => u.id === session?.user?.id)?.name || session?.user?.name || session?.user?.email || "";
  const organizerTimelineLabel = organizerName ? `${t.scheduler.organizer} - ${organizerName}` : t.scheduler.organizer;
  const deferredSearch = useDeferredValue(search);
  const normalizedSearch = useMemo(() => normalizeSearch(deferredSearch), [deferredSearch]);
  
  // Smart Suggestions
  const [suggestions, setSuggestions] = useState<number[]>([]);
  const isRecurring = recurrenceMode !== "none";
  const weekdayLabels = recurrenceText.weekdayLabels;

  useEffect(() => {
     fetch(`/api/directory`)
      .then(res => res.json())
      .then(data => {
         if (data.members) setRoster(data.members);
         if (data.orgs) setOrgs(data.orgs);
      });
     fetch(`/api/calendar/rooms`)
      .then(res => res.json())
      .then(data => {
         if (Array.isArray(data)) setAvailableRooms(data);
      });
  }, []);

  const getAllTrackedUserIds = () => {
      const ids = new Set<string>();
      selectedUsers.forEach(u => ids.add(u.id));
      selectedGroups.forEach(g => g.members.forEach(m => ids.add(m.id)));
      if (session?.user?.id) ids.add(session.user.id); // ALWAYS track the organizer
      return Array.from(ids);
  };

  const loadFreeBusy = async () => {
     const trackIds = getAllTrackedUserIds();
     if (trackIds.length <= 1) { // Just organizer
        setFreeBusyMatrix({});
        return;
     }

     setLoadingSchedule(true);
     const matrix: any = {};
     
     const targetDate = new Date(meetingDate);
     const startOfDay = new Date(targetDate.setHours(0,0,0,0)).toISOString();
     const endOfDay = new Date(targetDate.setHours(23,59,59,999)).toISOString();

     await Promise.all(trackIds.map(async (uId) => {
        try {
           const res = await fetch(`/api/calendar/events?start=${startOfDay}&end=${endOfDay}&targetUserId=${uId}`);
           if (res.ok) {
              const events = await res.json();
              matrix[uId] = events;
           }
        } catch(e) {}
     }));

     setFreeBusyMatrix(matrix);
     setLoadingSchedule(false);
     calculateSmartSuggestions(matrix);
  };

  // Re-calculate math whenever tracking changes
  useEffect(() => {
     loadFreeBusy();
  }, [selectedUsers, selectedGroups, meetingDate]);

  useEffect(() => {
      // Keep participant count roughly in sync if they don't manually set a huge number
      const trackIds = getAllTrackedUserIds();
      if (trackIds.length > participantCount) {
          setParticipantCount(trackIds.length);
      }
  }, [selectedUsers, selectedGroups]);

  useEffect(() => {
      if (meetingType === "in_person" && participantCount > 0) {
          const startDate = new Date(`${meetingDate}T${startTimeStr}`);
          const endDate = new Date(`${meetingDate}T${endTimeStr}`);
          fetch('/api/calendar/rooms', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                  startTime: startDate.toISOString(),
                  endTime: endDate.toISOString(),
                  participantCount,
                  selectedRoomId
              })
          }).then(res => res.json()).then(data => {
              if (data.capacityWarning !== undefined) setCapacityWarning(data.capacityWarning);
              if (data.swapProposal !== undefined) setSwapProposal(data.swapProposal);
              else setSwapProposal(null);
              
              if (data.suggestedRoom) {
                  setSuggestedRoom(data.suggestedRoom);
                  setRoomTakenAlternative(null);
                  if (!selectedRoomId) setSelectedRoomId(data.suggestedRoom.id);
              } else if (data.alternativeRoom) {
                  // Room is taken
                  setRoomTakenAlternative(data.alternativeRoom);
                  setSuggestedRoom(null);
              } else {
                  setSuggestedRoom(null);
                  setRoomTakenAlternative(null);
                  setCapacityWarning(false);
              }
          }).catch(() => {});
      }
  }, [meetingType, meetingDate, startTimeStr, endTimeStr, participantCount, selectedRoomId]);



  const hours = useMemo(() => [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18], []);
  const filteredOrgs = useMemo(
      () => orgs.filter((org) => normalizeSearch(org.name).includes(normalizedSearch)),
      [orgs, normalizedSearch]
  );
  const filteredRoster = useMemo(
      () => roster.filter((user) => user.id !== session?.user?.id && normalizeSearch(user.name).includes(normalizedSearch)),
      [roster, session?.user?.id, normalizedSearch]
  );

  const calculateSmartSuggestions = (matrixSnapshot: any) => {
      const trackIds = getAllTrackedUserIds();
      if (trackIds.length <= 1) return;
      
      const organizerId = session?.user?.id;
      
      const requiredIds = new Set<string>();
      if (organizerId) requiredIds.add(organizerId); // Organizer MUST be free
      selectedUsers.filter(u => u.required).forEach(u => requiredIds.add(u.id));
      selectedGroups.forEach(g => g.members.filter(m => m.required).forEach(m => requiredIds.add(m.id)));

      // Step 2: Rate each hour block
      const scores = hours.map(h => {
          let score = 0;
          let isOrganizerOrRequiredBlocked = false;
          let availableCount = 0;
          let totalCount = trackIds.length;

          const hourStart = new Date(`${meetingDate}T${h.toString().padStart(2, '0')}:00`);
          const hourEnd = new Date(`${meetingDate}T${(h+1).toString().padStart(2, '0')}:00`);

          trackIds.forEach(uId => {
              const uEvents = matrixSnapshot[uId] || [];
              let isBlocked = false;
              uEvents.forEach((ev: any) => {
                  const evStart = new Date(ev.startTime);
                  const evEnd = new Date(ev.endTime);
                  if (evStart < hourEnd && evEnd > hourStart) isBlocked = true;
              });

              if (isBlocked) {
                  if (requiredIds.has(uId)) isOrganizerOrRequiredBlocked = true;
              } else {
                  availableCount++;
              }
          });

          if (isOrganizerOrRequiredBlocked) {
              score = -1; // Veto'd hour
          } else {
              score = availableCount; // Higher attendance = better score
          }

          return { hour: h, score };
      });

      // Filter valid slots, sort by max attendance, top 3
      const validSlots = scores.filter(s => s.score > 0).sort((a,b) => b.score - a.score).slice(0, 3);
      setSuggestions(validSlots.map(s => s.hour));
  };

  const handleSendInvite = async (e: React.FormEvent) => {
     e.preventDefault();
     if (!title) return;
     if (isSubmitting) return;
     
     setIsSubmitting(true);
     
     const startDate = new Date(`${meetingDate}T${startTimeStr}`);
     const endDate = new Date(`${meetingDate}T${endTimeStr}`);
     if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
        setIsSubmitting(false);
        alert(recurrenceText.invalidTimeRange);
        return;
     }

     const nowTime = new Date();
     if (startDate.getTime() < nowTime.getTime()) {
        setIsSubmitting(false);
        alert(t.scheduler.pastTimeNotAllowed || "Không thể đặt phòng hoặc lịch họp cho thời gian đã qua.");
        return;
     }

     if (isRecurring) {
        const repeatStart = new Date(`${recurrenceStartDate}T00:00:00`);
        const repeatEnd = new Date(`${recurrenceEndDate}T23:59:59`);
        if (Number.isNaN(repeatStart.getTime()) || Number.isNaN(repeatEnd.getTime()) || repeatEnd < repeatStart) {
           setIsSubmitting(false);
           alert(recurrenceText.invalidRepeatRange);
           return;
        }
        if (recurrenceMode === "weekly_days" && recurrenceWeekdays.length === 0) {
           setIsSubmitting(false);
           alert(recurrenceText.pickRepeatDay);
           return;
        }
        if (recurrenceMode === "interval_days" && (recurrenceIntervalDays < 1 || recurrenceIntervalDays > 30)) {
           setIsSubmitting(false);
           alert(recurrenceText.invalidRepeatInterval);
           return;
        }
     }
     
     const payload = {
        title,
        description,
        startTime: startDate.toISOString(),
        endTime: endDate.toISOString(),
        meetingLink: meetingType === "online" ? meetingLink : undefined,
        roomId: meetingType === "in_person" ? selectedRoomId : undefined,
        isPrivate,
        chair,
        attendeeIds: selectedUsers.filter(u => u.id !== session?.user?.id).map(u => u.id), // Organizer is implicit
        attendeeGroupIds: selectedGroups.map(g => g.id), // Send group objects
        recurrence: isRecurring ? {
          mode: recurrenceMode,
          repeatStartDate: recurrenceStartDate,
          repeatEndDate: recurrenceEndDate,
          weekdays: recurrenceMode === "weekly_days" ? recurrenceWeekdays : undefined,
          intervalDays: recurrenceMode === "interval_days" ? recurrenceIntervalDays : undefined,
        } : undefined,
     };

     const res = await fetch(`/api/calendar/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
     });

     if (res.ok) {
        const eventData = await res.json();
        
        if (!isRecurring && requestingSwap && swapProposal) {
           await fetch('/api/calendar/swaps', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                 largeEventId: eventData.id,
                 smallEventId: swapProposal.smallEventId,
                 targetRoomId: swapProposal.targetRoom.id,
                 fallbackRoomId: swapProposal.fallbackRoom.id
              })
           });
        }
        
        onScheduled();
     } else {
         setIsSubmitting(false);
         const errorData = await res.json().catch(() => ({ error: "Unknown error" }));
         alert((t.scheduler.failedSchedule || "Không thể lên lịch cuộc họp: ") + errorData.error);
     }
  };
  
  const handleAddSearch = (item: any, type: "user" | "group") => {
     if (type === "user") {
        if (item.id === session?.user?.id) {
            setSearch("");
            return;
        }
        if (!selectedUsers.find(u => u.id === item.id)) {
            // Check if user is ALREADY inside a selected group
            let inGroup = false;
            selectedGroups.forEach(g => { if (g.members.find(m => m.id === item.id)) inGroup = true; });
            
            if (!inGroup) {
               setSelectedUsers([...selectedUsers, { id: item.id, name: item.name, required: false }]);
            }
        }
     } else {
        if (!selectedGroups.find(g => g.id === item.id)) {
           const childOrgIds = new Set(orgs.filter(o => o.parentId === item.id).map(o => o.id));
           const usersInGroup = roster.filter(u =>
              u.id !== session?.user?.id &&
              (u.orgUnit?.id === item.id || u.orgUnit?.parent?.id === item.id || childOrgIds.has(u.orgUnit?.id))
           );
           setSelectedGroups([...selectedGroups, {
               id: item.id, 
               name: item.name, 
               members: usersInGroup.map(u => ({ id: u.id, name: u.name, required: false }))
           }]);

           // Auto-remove individuals locally if they are pulled under this group umbrella
           setSelectedUsers(prev => prev.filter(pu => !usersInGroup.find(ug => ug.id === pu.id)));
        }
     }
     setSearch("");
  };

  const removeUser = useCallback((id: string) => {
      setSelectedUsers((prev) => prev.filter((user) => user.id !== id));
  }, []);
  const removeGroup = useCallback((id: string) => {
      setSelectedGroups((prev) => prev.filter((group) => group.id !== id));
  }, []);

  const toggleRequiredUser = useCallback((id: string) => {
      setSelectedUsers(prev => prev.map(u => u.id === id ? { ...u, required: !u.required } : u));
  }, []);
  const toggleRequiredGroupMember = useCallback((groupId: string, memberId: string) => {
      setSelectedGroups(prev => prev.map(g => {
          if (g.id === groupId) {
              return { ...g, members: g.members.map(m => m.id === memberId ? { ...m, required: !m.required } : m) };
          }
          return g;
      }));
  }, []);

  const applySuggestedHour = useCallback((h: number) => {
      setStartTimeStr(`${h.toString().padStart(2, '0')}:00`);
      setEndTimeStr(`${(h+1).toString().padStart(2, '0')}:00`);
  }, []);

  const toggleRecurrenceWeekday = (day: number) => {
      setRecurrenceWeekdays((prev) =>
        prev.includes(day) ? prev.filter((value) => value !== day) : [...prev, day].sort((a, b) => a - b)
      );
  };

  const renderTimelineRow = useCallback((uId: string, uName: string, isGroupHeader: boolean = false, indent: boolean = false, requiredControl?: React.ReactNode) => {
      if (isGroupHeader) {
          return (
             <div key={uId} style={{ display: 'grid', gridTemplateColumns: '130px repeat(11, 52px)', minWidth: '702px', background: '#1e293b', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                <div style={{ position: 'sticky', left: 0, zIndex: 2, background: '#1e293b', padding: '0.4rem', fontSize: '0.85rem', fontWeight: 'bold', color: '#d8b4fe', display: 'flex', alignItems: 'center' }}>
                   {uName}
                </div>
                {hours.map(h => <div key={h} style={{ borderLeft: '1px solid rgba(255,255,255,0.02)' }} />)}
             </div>
          );
      }

      return (
          <div key={uId} style={{ display: 'grid', gridTemplateColumns: '130px repeat(11, 52px)', minWidth: '702px', background: 'rgba(0,0,0,0.2)', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
             <div style={{ position: 'sticky', left: 0, zIndex: 2, background: '#0f172a', padding: indent ? '0.4rem 0.4rem 0.4rem 1rem' : '0.4rem', fontSize: '0.82rem', whiteSpace: 'normal', overflowWrap: 'anywhere', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '4px', borderLeft: indent ? '2px solid #f97316' : 'none' }}>
                <span style={{ fontWeight: 'bold' }}>{uName}</span>
                {requiredControl}
             </div>
             {hours.map(h => {
                let isBlocked = false;
                let title = "";
                const uEvents = freeBusyMatrix[uId] || [];
                
                const hourStart = new Date(`${meetingDate}T${h.toString().padStart(2, '0')}:00`);
                const hourEnd = new Date(`${meetingDate}T${(h+1).toString().padStart(2, '0')}:00`);
                
                uEvents.forEach((ev: any) => {
                   const evStart = new Date(ev.startTime);
                   const evEnd = new Date(ev.endTime);
                   if (evStart < hourEnd && evEnd > hourStart) {
                      isBlocked = true;
                      title = ev.title;
                   }
                });

                return (
                   <div key={h} title={isBlocked ? `${t.scheduler.busy || 'Bận'}: ${title}` : (t.scheduler.free || 'Rảnh')} style={{ padding: '0.2rem', borderLeft: '1px solid rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {isBlocked ? (
                         <div style={{ width: '100%', height: '100%', background: '#b91c1c', borderRadius: '4px', opacity: 0.8 }} />
                      ) : (
                         <div style={{ width: '100%', height: '100%', background: 'rgba(34, 197, 94, 0.1)', borderRadius: '4px' }} />
                      )}
                   </div>
                )
             })}
          </div>
      );
  }, [freeBusyMatrix, hours, meetingDate, t.scheduler.busy, t.scheduler.free]);

  const timelineContent = useMemo(() => {
      if (selectedUsers.length === 0 && selectedGroups.length === 0) {
          return (
             <div style={{ textAlign: 'center', padding: '2rem', background: 'rgba(0,0,0,0.2)', border: '1px dashed #334155', borderRadius: '8px', color: '#64748b' }}>
                {t.scheduler.initMatrixPrompt}
             </div>
          );
      }

      return (
         <div className={styles.scrollableTimeline}>
            <div style={{ display: 'grid', gridTemplateColumns: '130px repeat(11, 52px)', minWidth: '702px', background: '#0f172a', borderBottom: '1px solid #334155' }}>
               <div style={{ position: 'sticky', left: 0, zIndex: 2, background: '#0f172a', padding: '0.5rem', color: '#94a3b8', fontSize: '0.75rem', fontWeight: 'bold' }}>{t.scheduler.targetName}</div>
               {hours.map(h => (
                  <div key={h} style={{ padding: '0.5rem', textAlign: 'center', fontSize: '0.75rem', color: '#94a3b8', borderLeft: '1px solid rgba(255,255,255,0.05)' }}>
                     {h}:00
                  </div>
               ))}
            </div>

            {session?.user?.id && renderTimelineRow(session.user.id, organizerTimelineLabel, false, false)}

            {selectedUsers.map((user) => {
                const checker = (
                    <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.7rem', color: '#94a3b8', cursor: 'pointer' }} title={t.scheduler.reqTooltip}>
                       <input type="checkbox" checked={user.required} onChange={() => toggleRequiredUser(user.id)} /> {t.scheduler.req}
                    </label>
                );
                return renderTimelineRow(user.id, user.name, false, false, checker);
            })}

            {selectedGroups.map((group) => (
                <React.Fragment key={group.id}>
                    {renderTimelineRow(group.id, group.name, true)}
                    {group.members.map((member) => {
                        const checker = (
                          <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.7rem', color: '#94a3b8', cursor: 'pointer' }} title={t.scheduler.reqTooltip}>
                             <input type="checkbox" checked={member.required} onChange={() => toggleRequiredGroupMember(group.id, member.id)} /> {t.scheduler.req}
                          </label>
                        );
                        return renderTimelineRow(member.id, member.name, false, true, checker);
                    })}
                </React.Fragment>
            ))}
         </div>
      );
  }, [
      hours,
      organizerTimelineLabel,
      renderTimelineRow,
      selectedGroups,
      selectedUsers,
      session?.user?.id,
      t.scheduler.initMatrixPrompt,
      t.scheduler.req,
      t.scheduler.reqTooltip,
      t.scheduler.targetName,
      toggleRequiredGroupMember,
      toggleRequiredUser,
  ]);

// Add state to the top of the component:
// const [showConfirmQuit, setShowConfirmQuit] = useState(false);

  // Safety trigger
  const handleAttemptClose = () => {
      if (title || description || selectedUsers.length > 0 || selectedGroups.length > 0 || meetingLink) {
          setShowConfirmQuit(true);
      } else {
          onClose(); // Safe to close directly if totally empty
      }
  };

  return (
    <div className={styles.overlay} onClick={(e) => { if (e.target === e.currentTarget) handleAttemptClose(); }}>
      {showConfirmQuit && (
          <div style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', background: 'rgba(0,0,0,0.8)', zIndex: 9999, display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '1rem', boxSizing: 'border-box' }}>
             <div style={{ background: '#1e293b', border: '1px solid #ef4444', padding: '1.35rem', width: '100%', maxWidth: '400px', borderRadius: '10px', textAlign: 'center', boxShadow: '0 10px 25px rgba(0,0,0,0.5)' }}>
                <h3 style={{ color: '#f87171', fontSize: '1.15rem', marginBottom: '0.75rem' }}>{t.scheduler.unsavedTitle}</h3>
                <p style={{ color: '#cbd5e1', fontSize: '0.9rem', marginBottom: '1.5rem' }}>{t.scheduler.unsavedDesc}</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', justifyContent: 'center' }}>
                   <button type="button" onClick={() => setShowConfirmQuit(false)} style={{ padding: '0.5rem 1rem', background: '#334155', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>{t.scheduler.returnEditing}</button>
                   <button type="button" onClick={onClose} style={{ padding: '0.5rem 1rem', background: '#ef4444', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}>{t.scheduler.discardInv}</button>
                </div>
             </div>
          </div>
      )}

      <div className={styles.modalContent} style={{ maxWidth: '1000px', width: '95vw' }}>
        <div className={styles.header}>
          <h2 style={{ fontSize: '1.4rem', margin: 0, color: '#f8fafc' }}>{t.scheduler.modalTitle}</h2>
          <button type="button" onClick={handleAttemptClose} className={styles.closeBtn}>×</button>
        </div>

        <form onSubmit={handleSendInvite} className={styles.form}>
          
          <div className={styles.responsiveFormGrid}>
             
             <div className={styles.sectionZone} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <input required value={title} onChange={e => setTitle(e.target.value)} placeholder={t.scheduler.meetingTitle} style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', fontSize: '1.4rem', fontWeight: 'bold', background: 'transparent', border: 'none', borderBottom: '2px solid rgba(255,255,255,0.1)', color: 'white', outline: 'none', padding: '0.5rem 0' }} />
                
                <div style={{ display: 'flex', gap: '1rem', marginTop: '0.5rem' }}>
                   <div style={{ flex: 1, minWidth: 0 }}>
                      <input value={chair} onChange={e => setChair(e.target.value)} placeholder={t.scheduler.chairPlaceholder || "Chủ trì cuộc họp (VD: Nguyễn Văn A hoặc Phòng Nhân sự)"} style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', background: 'rgba(0,0,0,0.3)', border: '1px solid #334155', color: 'white', padding: '0.75rem', borderRadius: '4px', fontSize: '0.95rem' }} />
                      <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.25rem' }}>{t.scheduler.chairHelp || "Để trống nếu không có, hoặc nhập tên cá nhân/đơn vị"}</div>
                   </div>
                </div>

                 <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
                    <div style={{ flex: '1 1 120px', minWidth: 0 }}>
                       <label style={{ fontSize: '0.8rem', color: '#64748b', display: 'block', marginBottom: '0.3rem' }}>{t.scheduler.date}</label>
                       <input type="date" min={todayStr} value={meetingDate} onChange={e => setMeetingDate(e.target.value)} required style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', background: 'rgba(0,0,0,0.3)', border: '1px solid #334155', color: 'white', padding: '0.5rem', borderRadius: '4px' }} />
                    </div>
                    <div style={{ flex: '1 1 120px', minWidth: 0 }}>
                       <label style={{ fontSize: '0.8rem', color: '#64748b', display: 'block', marginBottom: '0.3rem' }}>{t.scheduler.startTime}</label>
                       <input type="time" value={startTimeStr} onChange={e => setStartTimeStr(e.target.value)} required style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', background: 'rgba(0,0,0,0.3)', border: '1px solid #334155', color: 'white', padding: '0.5rem', borderRadius: '4px' }} />
                    </div>
                    <div style={{ flex: '1 1 120px', minWidth: 0 }}>
                       <label style={{ fontSize: '0.8rem', color: '#64748b', display: 'block', marginBottom: '0.3rem' }}>{t.scheduler.endTime}</label>
                       <input type="time" value={endTimeStr} onChange={e => setEndTimeStr(e.target.value)} required style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', background: 'rgba(0,0,0,0.3)', border: '1px solid #334155', color: 'white', padding: '0.5rem', borderRadius: '4px' }} />
                   </div>
                </div>

                 <div style={{ background: 'rgba(59, 130, 246, 0.08)', border: '1px solid rgba(59, 130, 246, 0.35)', borderRadius: '6px', padding: '0.9rem' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'flex-end' }}>
                       <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                          <label style={{ fontSize: '0.8rem', color: '#93c5fd', display: 'block', marginBottom: '0.3rem' }}>{recurrenceText.repeatSchedule}</label>
                          <select value={recurrenceMode} onChange={e => setRecurrenceMode(e.target.value as RecurrenceMode)} style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', background: 'rgba(0,0,0,0.3)', border: '1px solid #334155', color: 'white', padding: '0.55rem', borderRadius: '4px' }}>
                             <option value="none">{recurrenceText.noRepeat}</option>
                             <option value="weekly_days">{recurrenceText.repeatByWeekday}</option>
                             <option value="interval_days">{recurrenceText.repeatEveryXDays}</option>
                          </select>
                       </div>
                       {recurrenceMode === "interval_days" && (
                         <div style={{ flex: '0 1 160px', minWidth: 0 }}>
                            <label style={{ fontSize: '0.8rem', color: '#93c5fd', display: 'block', marginBottom: '0.3rem' }}>{recurrenceText.repeatIntervalDays}</label>
                            <input type="number" min="1" max="30" value={recurrenceIntervalDays} onChange={e => setRecurrenceIntervalDays(Math.min(30, Math.max(1, parseInt(e.target.value || "1", 10) || 1)))} style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', background: 'rgba(0,0,0,0.3)', border: '1px solid #334155', color: 'white', padding: '0.55rem', borderRadius: '4px' }} />
                         </div>
                       )}
                    </div>

                    {isRecurring && (
                      <>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', marginTop: '0.9rem' }}>
                           <div style={{ flex: '1 1 180px', minWidth: 0 }}>
                              <label style={{ fontSize: '0.8rem', color: '#93c5fd', display: 'block', marginBottom: '0.3rem' }}>{recurrenceText.repeatStart}</label>
                              <input type="date" min={todayStr} value={recurrenceStartDate} onChange={e => setRecurrenceStartDate(e.target.value)} required style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', background: 'rgba(0,0,0,0.3)', border: '1px solid #334155', color: 'white', padding: '0.55rem', borderRadius: '4px' }} />
                           </div>
                           <div style={{ flex: '1 1 180px', minWidth: 0 }}>
                              <label style={{ fontSize: '0.8rem', color: '#93c5fd', display: 'block', marginBottom: '0.3rem' }}>{recurrenceText.repeatEnd}</label>
                              <input type="date" min={recurrenceStartDate || todayStr} value={recurrenceEndDate} onChange={e => setRecurrenceEndDate(e.target.value)} required style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', background: 'rgba(0,0,0,0.3)', border: '1px solid #334155', color: 'white', padding: '0.55rem', borderRadius: '4px' }} />
                           </div>
                        </div>

                        {recurrenceMode === "weekly_days" && (
                          <div style={{ marginTop: '0.9rem' }}>
                             <label style={{ fontSize: '0.8rem', color: '#93c5fd', display: 'block', marginBottom: '0.45rem' }}>{recurrenceText.repeatWeekdays}</label>
                             <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                                {WEEKDAY_ORDER.map((day) => {
                                  const active = recurrenceWeekdays.includes(day);
                                  return (
                                    <button
                                      key={day}
                                      type="button"
                                      onClick={() => toggleRecurrenceWeekday(day)}
                                      style={{
                                        background: active ? '#2563eb' : 'rgba(15, 23, 42, 0.9)',
                                        color: active ? 'white' : '#cbd5e1',
                                        border: active ? '1px solid #60a5fa' : '1px solid #334155',
                                        borderRadius: '999px',
                                        padding: '0.35rem 0.75rem',
                                        cursor: 'pointer',
                                        fontSize: '0.8rem',
                                      }}
                                    >
                                      {weekdayLabels[day]}
                                    </button>
                                  );
                                })}
                             </div>
                          </div>
                        )}
                      </>
                    )}
                 </div>

                 <div style={{ background: 'rgba(249, 115, 22, 0.1)', border: '1px solid #f97316', borderRadius: '4px', padding: '0.5rem 1rem' }}>
                    <h4 style={{ color: '#fed7aa', fontSize: '0.85rem', marginBottom: '0.25rem' }}>{t.scheduler.smartSuggester}</h4>
                   {loadingSchedule ? <p style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>{t.scheduler.calculating}</p> : 
                    suggestions.length > 0 ? (
                       <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                          {suggestions.map(h => (
                             <button key={h} type="button" onClick={() => applySuggestedHour(h)} style={{ background: '#f97316', color: 'white', border: 'none', borderRadius: '12px', padding: '0.2rem 0.8rem', fontSize: '0.8rem', cursor: 'pointer', boxShadow: '0 2px 4px rgba(0,0,0,0.3)' }}>
                                {h}:00 - {t.scheduler.optimal}
                             </button>
                          ))}
                       </div>
                    ) : (
                       <p style={{ fontSize: '0.8rem', color: '#94a3b8' }}>{t.scheduler.addTargetsPrompt}</p>
                    )}
                </div>

                <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
                   <div style={{ flex: '1 1 200px', minWidth: 0, display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'rgba(255,255,255,0.05)', padding: '0.5rem', borderRadius: '4px', boxSizing: 'border-box' }}>
                      <input value={meetingLink} onChange={e => setMeetingLink(e.target.value)} placeholder={t.scheduler.addUrl} style={{ flex: 1, minWidth: 0, background: 'transparent', border: 'none', color: 'white', outline: 'none' }} />
                   </div>
                   <div style={{ flex: '1 1 120px', minWidth: 0 }}>
                      <select value={meetingType} onChange={e => setMeetingType(e.target.value as "online" | "in_person")} style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(0,0,0,0.3)', border: '1px solid #f97316', color: 'white', padding: '0.6rem', borderRadius: '4px', cursor: 'pointer' }}>
                         <option value="online">{t.scheduler.online || 'Trực tuyến'}</option>
                         <option value="in_person">{t.scheduler.inPerson || 'Trực tiếp'}</option>
                      </select>
                   </div>

                   {meetingType === "in_person" && (
                      <div style={{ display: 'flex', gap: '1rem', flex: '1 1 100%', flexWrap: 'wrap', marginTop: '1rem' }}>
                         <div style={{ flex: '1 1 120px', minWidth: 0 }}>
                            <label style={{ fontSize: '0.8rem', color: '#64748b', display: 'block', marginBottom: '0.3rem' }}>{t.scheduler.estimatedParticipants || 'Số người tham gia'}</label>
                            <input type="number" min="1" value={participantCount || ''} onChange={e => setParticipantCount(parseInt(e.target.value) || 0)} style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(0,0,0,0.3)', border: '1px solid #334155', color: 'white', padding: '0.55rem', borderRadius: '4px' }} />
                         </div>
                         <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                            <label style={{ fontSize: '0.8rem', color: '#64748b', display: 'block', marginBottom: '0.3rem' }}>{t.rooms?.room || t.scheduler.room || 'Phòng họp'}</label>
                            <select value={selectedRoomId} onChange={e => setSelectedRoomId(e.target.value)} required style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(0,0,0,0.3)', border: '1px solid #334155', color: 'white', padding: '0.6rem', borderRadius: '4px' }}>
                               <option value="" disabled>{t.scheduler.selectRoomManual || '-- Chọn phòng họp --'}</option>
                               {availableRooms.map(r => (
                                  <option key={r.id} value={r.id}>{r.name} ({t.rooms?.capacity || "Sức chứa"}: {r.capacity})</option>
                               ))}
                            </select>
                            
                            {suggestedRoom && suggestedRoom.id !== selectedRoomId && (
                               <div style={{ marginTop: '0.5rem', fontSize: '0.8rem', color: capacityWarning ? '#f59e0b' : '#10b981' }}>
                                  {capacityWarning ? (t.scheduler.allRoomsTooSmall || 'Cả phòng lớn nhất cũng không đủ chỗ: ') : (t.scheduler.smartSuggestRoom || 'Gợi ý phòng thông minh: ')} <button type="button" onClick={() => setSelectedRoomId(suggestedRoom.id)} style={{ background: 'none', border: 'none', color: capacityWarning ? '#fbbf24' : '#34d399', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}>{suggestedRoom.name}</button>
                               </div>
                            )}

                            {swapProposal && !requestingSwap && !isRecurring && (
                               <div style={{ marginTop: '0.5rem', fontSize: '0.8rem', background: 'rgba(59, 130, 246, 0.1)', border: '1px solid #3b82f6', color: '#60a5fa', padding: '0.5rem', borderRadius: '4px' }}>
                                  {swapProposal.targetRoom.name} {t.scheduler.swapNotice || "đang được nhóm nhỏ hơn sử dụng."} 
                                  <button type="button" onClick={() => { setRequestingSwap(true); setSelectedRoomId(swapProposal.targetRoom.id); }} style={{ marginLeft: '0.5rem', background: '#3b82f6', color: 'white', border: 'none', padding: '0.2rem 0.5rem', borderRadius: '4px', cursor: 'pointer' }}>{t.scheduler.requestSwap || "Yêu cầu đổi phòng"}</button>
                               </div>
                            )}

                            {requestingSwap && swapProposal && selectedRoomId === swapProposal.targetRoom.id && !isRecurring && (
                               <div style={{ marginTop: '0.5rem', fontSize: '0.8rem', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid #10b981', color: '#34d399', padding: '0.5rem', borderRadius: '4px' }}>
                                  {t.scheduler.swapRequestNotice || "Yêu cầu đổi phòng sẽ được gửi tới Quản trị viên và người tổ chức ban đầu."}
                                  <button type="button" onClick={() => setRequestingSwap(false)} style={{ marginLeft: '0.5rem', background: 'none', border: 'none', color: '#10b981', textDecoration: 'underline', cursor: 'pointer' }}>{t.scheduler.cancel || "Hủy"}</button>
                               </div>
                            )}

                            {roomTakenAlternative && (!requestingSwap || selectedRoomId !== swapProposal?.targetRoom.id) && (
                               <div style={{ marginTop: '0.5rem', fontSize: '0.8rem', background: capacityWarning ? 'rgba(245, 158, 11, 0.1)' : 'rgba(239, 68, 68, 0.1)', border: capacityWarning ? '1px solid #f59e0b' : '1px solid #ef4444', color: capacityWarning ? '#fbbf24' : '#f87171', padding: '0.5rem', borderRadius: '4px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                  {capacityWarning ? (t.scheduler.roomTakenAndTooSmall || 'Đã có người đặt và các phòng khác quá nhỏ! Chuyển sang:') : (t.scheduler.roomTaken || 'Phòng đã bị đặt! Chuyển sang:')} 
                                  <button type="button" onClick={() => setSelectedRoomId(roomTakenAlternative.id)} style={{ background: capacityWarning ? '#f59e0b' : '#ef4444', color: 'white', border: 'none', padding: '0.2rem 0.5rem', borderRadius: '4px', cursor: 'pointer' }}>{roomTakenAlternative.name}</button>
                               </div>
                            )}
                         </div>
                      </div>
                   )}
                </div>
                
                <textarea value={description} onChange={e => setDescription(e.target.value)} placeholder={t.scheduler.agendaDesc} rows={3} style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(0,0,0,0.2)', border: '1px solid #334155', color: 'white', padding: '0.75rem', borderRadius: '4px', resize: 'vertical' }} />
             </div>

             <div className={styles.sectionZone}>
                <h3 style={{ border: 'none' }}>{t.scheduler.searchNetwork}</h3>
                
                <div style={{ position: 'relative', marginBottom: '1rem' }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setIsFocused(false); }}>
                   <input 
                      placeholder={t.scheduler.searchPlaceholder} 
                      value={search} 
                      onChange={e => setSearch(e.target.value)}
                      onFocus={() => setIsFocused(true)}
                      style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', background: 'rgba(0,0,0,0.4)', border: '1px solid #f97316', color: 'white', padding: '0.4rem', borderRadius: '4px' }}
                   />
                   
                   {(search || isFocused) && (
                      <div style={{ width: '100%', background: '#1e293b', border: '1px solid #f97316', borderRadius: '4px', zIndex: 50, maxHeight: '200px', overflowY: 'auto' }}>
                         {filteredOrgs.map(o => (
                            <button type="button" key={`g-${o.id}`} onClick={() => { handleAddSearch(o, "group"); setIsFocused(false); }} style={{ width: '100%', textAlign: 'left', background: 'transparent', border: 'none', padding: '0.55rem 0.65rem', cursor: 'pointer', borderBottom: '1px solid rgba(255,255,255,0.05)', color: '#d8b4fe', fontWeight: 'bold' }}>
                                {o.name}
                            </button>
                         ))}
                         {filteredRoster.map(u => (
                            <button type="button" key={`u-${u.id}`} onClick={() => { handleAddSearch(u, "user"); setIsFocused(false); }} style={{ width: '100%', textAlign: 'left', background: 'transparent', border: 'none', padding: '0.55rem 0.65rem', cursor: 'pointer', borderBottom: '1px solid rgba(255,255,255,0.05)', color: 'white' }}>
                               {u.name} <span style={{ color: '#64748b', fontSize: '0.8rem' }}>{u.orgUnit?.name}</span>
                            </button>
                         ))}
                      </div>
                   )}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                   {selectedGroups.map(g => (
                      <span key={g.id} style={{ background: 'rgba(168, 85, 247, 0.2)', padding: '2px 8px', borderRadius: '12px', fontSize: '0.8rem', color: '#d8b4fe', display: 'flex', alignItems: 'center', gap: '4px' }}>
                         {g.name} <button type="button" onClick={() => removeGroup(g.id)} style={{ background: 'none', border: 'none', color: '#e9d5ff', cursor: 'pointer' }}>×</button>
                      </span>
                   ))}
                   {selectedUsers.map(u => (
                      <span key={u.id} style={{ background: 'rgba(249, 115, 22, 0.2)', padding: '2px 8px', borderRadius: '12px', fontSize: '0.8rem', color: '#fdba74', display: 'flex', alignItems: 'center', gap: '4px' }}>
                         {u.name} <button type="button" onClick={() => removeUser(u.id)} style={{ background: 'none', border: 'none', color: '#fed7aa', cursor: 'pointer' }}>×</button>
                      </span>
                   ))}
                </div>
             </div>
          </div>

          <hr style={{ border: 'none', borderTop: '1px solid rgba(255,255,255,0.1)' }} />

          {/* Bottom Panel: Visual Scheduling Assistant Matrix */}
          <div className={styles.sectionZone}>
             <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <h3 style={{ margin: 0, border: 'none' }}>{t.scheduler.collisionAnalyzer}</h3>
             </div>
             
             {timelineContent}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
             <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.9rem', color: '#ef4444' }}>
                <input type="checkbox" checked={isPrivate} onChange={e => setIsPrivate(e.target.checked)} />
                {t.scheduler.makePrivate}
             </label>
             <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', flex: 1, justifyContent: 'flex-end', minWidth: 'min-content' }}>
                 <button type="button" onClick={handleAttemptClose} disabled={isSubmitting} style={{ padding: '0.75rem 1.5rem', background: 'transparent', color: '#94a3b8', border: '1px solid #334155', borderRadius: '4px', cursor: 'pointer', textAlign: 'center', whiteSpace: 'nowrap' }}>{t.scheduler.cancel}</button>
                 <button type="submit" disabled={isSubmitting} className={styles.submitBtn} style={{ fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', whiteSpace: 'nowrap', opacity: isSubmitting ? 0.5 : 1, cursor: isSubmitting ? 'wait' : 'pointer' }}>
                    {isSubmitting ? (t.scheduler.launching || "Đang khởi tạo...") : t.scheduler.launchInv}
                 </button>
             </div>
          </div>
        </form>
      </div>
    </div>
  );
}

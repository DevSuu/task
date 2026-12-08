"use client";

import { useEffect, useState } from "react";
import styles from "./modal.module.css";
import { useSession } from "next-auth/react";
import { useLanguage } from "@/lib/i18n/LanguageContext";

interface EventUser {
   id: string;
   name: string;
   email?: string;
   orgUnitId?: string | null;
}

interface EventDetails {
  id: string;
  title: string;
  description: string | null;
  startTime: string;
  endTime: string;
  isPrivate: boolean;
  meetingLink?: string | null;
  organizer: EventUser;
  attendees: EventUser[];
  attendeeGroups: { id: string; name: string; members?: { id: string }[] }[];
  room?: {
    id: string;
    name: string;
    keyPersonId: string | null;
    cateringPersonId?: string | null;
    itPersonId?: string | null;
    approverId?: string | null;
    keyPerson?: { name: string; email: string };
    cateringPerson?: { name: string; email: string };
    itPerson?: { name: string; email: string };
    approver?: { name: string; email: string };
  };
  chair?: string | null;
  approvalStatus?: string;
  rsvps?: { userId: string; status: string }[];
}

export default function EventDetailsModal({ eventId, onClose }: { eventId: string, onClose: () => void }) {
  const { t } = useLanguage();
  const [eventData, setEventData] = useState<EventDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editForm, setEditForm] = useState({
    title: "",
    description: "",
    startTime: "",
    endTime: "",
    meetingLink: "",
    chair: "",
  });
  const [editAttendeeIds, setEditAttendeeIds] = useState<string[]>([]);
  const [editGroupIds, setEditGroupIds] = useState<string[]>([]);
  const [directoryUsers, setDirectoryUsers] = useState<{ id: string; name: string }[]>([]);
  const [directoryOrgs, setDirectoryOrgs] = useState<{ id: string; name: string }[]>([]);
  const [attendeeQuery, setAttendeeQuery] = useState("");

  const toLocalInputValue = (value: string) => {
    const date = new Date(value);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };

  useEffect(() => {
    fetch(`/api/calendar/events/${eventId}`)
      .then(res => res.ok ? res.json() : null)
      .then(data => {
         setEventData(data);
         if (data) {
           setEditForm({
             title: data.title || "",
             description: data.description || "",
             startTime: toLocalInputValue(data.startTime),
             endTime: toLocalInputValue(data.endTime),
             meetingLink: data.meetingLink || "",
             chair: data.chair || "",
           });
           setEditAttendeeIds((data.attendees || []).map((a: any) => a.id));
           setEditGroupIds((data.attendeeGroups || []).map((g: any) => g.id));
         }
         setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [eventId]);

  // Lazy-load the directory the first time the user enters edit mode. Use /api/directory which
  // returns the full member list (meetings often need people outside the caller's org unit) plus
  // visible org groups. Groups are still auth-scoped server-side; users are intentionally broad.
  useEffect(() => {
    if (!isEditing) return;
    if (directoryUsers.length > 0 || directoryOrgs.length > 0) return;
    fetch("/api/directory")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        const members = Array.isArray(data.members) ? data.members : [];
        const orgs = Array.isArray(data.orgs) ? data.orgs : [];
        setDirectoryUsers(members.map((m: any) => ({ id: m.id, name: m.name || m.email || m.id })));
        setDirectoryOrgs(orgs.map((o: any) => ({ id: o.id, name: o.name })));
      })
      .catch(() => { /* keep empty list, picker shows "no matches" */ });
  }, [isEditing, directoryUsers.length, directoryOrgs.length]);

  const { data: session } = useSession();

  const getDuration = (start: string, end: string) => {
    const diffMs = new Date(end).getTime() - new Date(start).getTime();
    const diffHrs = Math.floor(diffMs / 3600000);
    const diffMins = Math.round((diffMs % 3600000) / 60000);
    if (diffHrs > 0 && diffMins > 0) return `${diffHrs}h ${diffMins}m`;
    if (diffHrs > 0) return `${diffHrs}h`;
    return `${diffMins}m`;
  };

  const handleDelete = async () => {
    const reason = prompt(t.eventModal.cancelPrompt || "Hủy cuộc họp này? Tùy chọn: nhập lý do (sẽ hiển thị cho người tham gia):", "");
    if (reason === null) return; // user pressed Cancel
    try {
      const res = await fetch(`/api/calendar/events/${eventId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() || null }),
      });
      if (res.ok) {
        onClose();
        window.location.reload();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const [announcementDraft, setAnnouncementDraft] = useState("");
  const [isAnnouncing, setIsAnnouncing] = useState(false);
  const handleAnnouncement = async () => {
    const text = announcementDraft.trim();
    if (!text || isAnnouncing) return;
    setIsAnnouncing(true);
    try {
      const res = await fetch(`/api/calendar/events/${eventId}/announcement`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      if (res.ok) {
        setAnnouncementDraft("");
        alert(t.eventModal.announcementSent || "Đã gửi thông báo.");
      } else {
        const data = await res.json().catch(() => null);
        alert(data?.error || t.eventModal.announcementFailed || "Gửi thông báo thất bại.");
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsAnnouncing(false);
    }
  };

  const handleRSVP = async (status: string) => {
    try {
      const res = await fetch(`/api/calendar/events/${eventId}/rsvp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
      });
      if (res.ok) {
         // Refresh local data
         const updated = await fetch(`/api/calendar/events/${eventId}`).then(r => r.json());
         setEventData(updated);
      } else {
         const data = await res.json().catch(() => null);
         alert(data?.error || t.eventModal.rsvpFailed || "Cập nhật phản hồi thất bại.");
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleSaveEdit = async () => {
    if (!eventData || isSaving) return;
    setIsSaving(true);
    try {
      const res = await fetch(`/api/calendar/events/${eventId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editForm.title,
          description: editForm.description,
          startTime: new Date(editForm.startTime).toISOString(),
          endTime: new Date(editForm.endTime).toISOString(),
          meetingLink: editForm.meetingLink || null,
          chair: editForm.chair || null,
          attendeeIds: editAttendeeIds,
          attendeeGroupIds: editGroupIds,
        }),
      });
      if (res.ok) {
        const updated = await fetch(`/api/calendar/events/${eventId}`).then(r => r.json());
        setEventData(updated);
        setIsEditing(false);
      } else {
        const data = await res.json().catch(() => null);
        alert(data?.error || t.eventModal.updateFailed || "Cập nhật cuộc họp thất bại.");
      }
    } finally {
      setIsSaving(false);
    }
  };

  const isAdmin = session?.user?.role === "Admin";
  const isCreator = eventData?.organizer?.id === session?.user?.id;
  const currentAttendee = eventData?.attendees?.find(a => a.id === session?.user?.id);
  const isGroupInvited = eventData?.attendeeGroups?.some(g => g.members?.some(m => m.id === session?.user?.id));
  // Invitees can RSVP if they are in the attendees list
  const isInvited = Boolean(currentAttendee || isGroupInvited);
  
  // Get my current RSVP status
  const myRSVP = eventData?.rsvps?.find((r: any) => r.userId === session?.user?.id)?.status || "PENDING";
  const isCancelled = eventData?.approvalStatus === "CANCELLED";

  const getStatusLabel = (status: string) => {
     switch(status) {
        case 'ACCEPTED': return { label: t.eventModal.accepted || 'Đã đồng ý', color: '#10b981', bg: 'rgba(16, 185, 129, 0.2)' };
        case 'DECLINED': return { label: t.eventModal.declined || 'Từ chối', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.2)' };
        case 'TENTATIVE': return { label: t.eventModal.tentative || 'Có thể', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.2)' };
        default: return { label: t.eventModal.pending || 'Chờ phản hồi', color: '#94a3b8', bg: 'rgba(148, 163, 184, 0.1)' };
     }
  };
  const acceptedStyle = getStatusLabel('ACCEPTED');

  return (
    <div className={styles.overlay} onClick={onClose} style={{ zIndex: 100000 }}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()} style={{ maxWidth: '500px', background: '#0f172a', border: '1px solid #334155', display: 'flex', flexDirection: 'column' }}>
        <div className={styles.header} style={{ borderBottom: '1px solid #1e293b', paddingBottom: '1rem' }}>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {eventData?.title || t.eventModal.defaultTitle}
          </h2>
          <button onClick={onClose} className={styles.closeBtn}>&times;</button>
        </div>

        {loading ? (
             <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>{t.eventModal.loading}</div>
        ) : !eventData ? (
             <div style={{ padding: '2rem', textAlign: 'center', color: '#ef4444' }}>{t.eventModal.errorNotFound}</div>
        ) : isEditing && !isCancelled && (isCreator || isAdmin) ? (
           <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.8rem', flex: 1, minHeight: 0, overflowY: 'auto' }}>
              <input value={editForm.title} onChange={e => setEditForm({ ...editForm, title: e.target.value })} placeholder={t.eventModal.meetingTitlePlaceholder || "Tiêu đề cuộc họp"} style={{ background: '#1e293b', border: '1px solid #334155', color: 'white', borderRadius: '6px', padding: '0.7rem', flexShrink: 0 }} />
              <input value={editForm.chair} onChange={e => setEditForm({ ...editForm, chair: e.target.value })} placeholder={t.eventModal.meetingChairPlaceholder || "Chủ trì cuộc họp"} style={{ background: '#1e293b', border: '1px solid #334155', color: 'white', borderRadius: '6px', padding: '0.7rem', flexShrink: 0 }} />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem', flexShrink: 0 }}>
                <input type="datetime-local" value={editForm.startTime} onChange={e => setEditForm({ ...editForm, startTime: e.target.value })} style={{ background: '#1e293b', border: '1px solid #334155', color: 'white', borderRadius: '6px', padding: '0.7rem' }} />
                <input type="datetime-local" value={editForm.endTime} onChange={e => setEditForm({ ...editForm, endTime: e.target.value })} style={{ background: '#1e293b', border: '1px solid #334155', color: 'white', borderRadius: '6px', padding: '0.7rem' }} />
              </div>
              <input value={editForm.meetingLink} onChange={e => setEditForm({ ...editForm, meetingLink: e.target.value })} placeholder={t.eventModal.meetingLinkPlaceholder || "Đường dẫn cuộc họp"} style={{ background: '#1e293b', border: '1px solid #334155', color: 'white', borderRadius: '6px', padding: '0.7rem', flexShrink: 0 }} />
              <textarea value={editForm.description} onChange={e => setEditForm({ ...editForm, description: e.target.value })} placeholder={t.eventModal.descLabel || "Mô tả cuộc họp"} rows={4} style={{ background: '#1e293b', border: '1px solid #334155', color: 'white', borderRadius: '6px', padding: '0.7rem', resize: 'vertical', minHeight: '120px', flexShrink: 0 }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', borderTop: '1px solid #1e293b', paddingTop: '0.75rem' }}>
                <span style={{ color: '#94a3b8', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t.eventModal.attendees || "Người tham gia"}</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', minHeight: '34px' }}>
                  {editGroupIds.length === 0 && editAttendeeIds.length === 0 && (
                    <span style={{ color: '#64748b', fontSize: '0.8rem', fontStyle: 'italic' }}>{t.eventModal.noParticipantsYet || "Chưa có người tham gia — thêm từ danh sách bên dưới."}</span>
                  )}
                  {editGroupIds.map((gid) => {
                    const g = directoryOrgs.find((o) => o.id === gid) || (eventData?.attendeeGroups || []).find((o) => o.id === gid);
                    const label = g?.name || gid;
                    return (
                      <span key={`g-edit-${gid}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(168,85,247,0.1)', border: '1px solid rgba(168,85,247,0.3)', color: '#d8b4fe', padding: '3px 8px', borderRadius: '12px', fontSize: '0.75rem' }}>
                        {label}
                        <button type="button" onClick={() => setEditGroupIds(editGroupIds.filter((x) => x !== gid))} style={{ background: 'transparent', border: 'none', color: '#d8b4fe', cursor: 'pointer', padding: 0, lineHeight: 1 }} aria-label="Remove group">×</button>
                      </span>
                    );
                  })}
                  {editAttendeeIds.filter((uid) => uid !== eventData?.organizer?.id).map((uid) => {
                    const u = directoryUsers.find((x) => x.id === uid) || (eventData?.attendees || []).find((x) => x.id === uid);
                    const label = u?.name || uid;
                    return (
                      <span key={`a-edit-${uid}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: '#fdba74', padding: '3px 8px', borderRadius: '12px', fontSize: '0.75rem' }}>
                        {label}
                        <button type="button" onClick={() => setEditAttendeeIds(editAttendeeIds.filter((x) => x !== uid))} style={{ background: 'transparent', border: 'none', color: '#fdba74', cursor: 'pointer', padding: 0, lineHeight: 1 }} aria-label="Remove attendee">×</button>
                      </span>
                    );
                  })}
                </div>
                <input
                  value={attendeeQuery}
                  onChange={(e) => setAttendeeQuery(e.target.value)}
                  placeholder={t.eventModal.searchPlaceholder || "Tìm kiếm để thêm thành viên hoặc nhóm..."}
                  style={{ background: '#1e293b', border: '1px solid #334155', color: 'white', borderRadius: '6px', padding: '0.6rem' }}
                />
                {attendeeQuery.trim().length > 0 && (
                  <div style={{ maxHeight: '180px', overflowY: 'auto', background: 'rgba(0,0,0,0.25)', border: '1px solid #1e293b', borderRadius: '6px' }}>
                    {(() => {
                      const q = attendeeQuery.trim().toLowerCase();
                      const groupHits = directoryOrgs.filter((g) => !editGroupIds.includes(g.id) && g.name.toLowerCase().includes(q)).slice(0, 6);
                      const userHits = directoryUsers.filter((u) => !editAttendeeIds.includes(u.id) && u.id !== eventData?.organizer?.id && u.name.toLowerCase().includes(q)).slice(0, 6);
                      if (groupHits.length === 0 && userHits.length === 0) {
                        return <div style={{ padding: '0.6rem', color: '#64748b', fontSize: '0.8rem' }}>{t.eventModal.noMatches || "Không tìm thấy kết quả phù hợp."}</div>;
                      }
                      return [
                        ...groupHits.map((g) => (
                          <button key={`add-g-${g.id}`} type="button" onClick={() => { setEditGroupIds([...editGroupIds, g.id]); setAttendeeQuery(""); }} style={{ display: 'block', width: '100%', textAlign: 'left', background: 'transparent', border: 'none', color: '#d8b4fe', padding: '0.5rem 0.75rem', cursor: 'pointer', fontSize: '0.85rem' }}>{g.name}</button>
                        )),
                        ...userHits.map((u) => (
                          <button key={`add-u-${u.id}`} type="button" onClick={() => { setEditAttendeeIds([...editAttendeeIds, u.id]); setAttendeeQuery(""); }} style={{ display: 'block', width: '100%', textAlign: 'left', background: 'transparent', border: 'none', color: '#fdba74', padding: '0.5rem 0.75rem', cursor: 'pointer', fontSize: '0.85rem' }}>{u.name}</button>
                        )),
                      ];
                    })()}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                <button onClick={() => setIsEditing(false)} disabled={isSaving} style={{ background: 'transparent', color: '#94a3b8', border: '1px solid #334155', padding: '0.6rem 1rem', borderRadius: '6px', cursor: 'pointer' }}>{t.eventModal.cancel || "Hủy"}</button>
                <button onClick={handleSaveEdit} disabled={isSaving || !editForm.title || !editForm.startTime || !editForm.endTime} style={{ background: '#10b981', color: 'white', border: 'none', padding: '0.6rem 1rem', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}>{isSaving ? (t.eventModal.saving || 'Đang lưu...') : (t.eventModal.saveAndSync || 'Lưu & Đồng bộ')}</button>
              </div>
           </div>
        ) : (
           <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.2rem', flex: 1, minHeight: 0, overflowY: 'auto' }}>
              
              <div style={{ background: '#1e293b', padding: '1.2rem', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '10px', border: '1px solid #334155' }}>
                 
                 <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span style={{ color: '#64748b', fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t.eventModal.meetingTitleLabel || "Tiêu đề cuộc họp"}</span>
                    <strong style={{ fontSize: '1.05rem', color: isCancelled ? '#94a3b8' : '#f8fafc', textDecoration: isCancelled ? 'line-through' : 'none' }}>{eventData.title}</strong>
                 </div>

                 {isCancelled && (
                   <div style={{ border: '1px solid rgba(148, 163, 184, 0.35)', background: 'rgba(148, 163, 184, 0.12)', color: '#cbd5e1', borderRadius: '6px', padding: '0.55rem 0.7rem', fontSize: '0.82rem', fontWeight: 700 }}>
                     {t.eventModal.cancelledKeptTracking || "Đã hủy - lưu vết theo dõi trên lịch"}
                   </div>
                 )}

                 {eventData.approvalStatus === "PENDING_ROOM_APPROVAL" && (
                    <div style={{ border: '1px solid rgba(245, 158, 11, 0.35)', background: 'rgba(245, 158, 11, 0.12)', color: '#fdba74', borderRadius: '6px', padding: '0.55rem 0.7rem', fontSize: '0.82rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {t.eventModal.awaitingRoomApproval || "Chờ phê duyệt phòng họp"}
                    </div>
                  )}
                  {eventData.approvalStatus === "PENDING_DOUBLE_BOOKING" && (
                    <div style={{ border: '1px solid rgba(239, 68, 68, 0.35)', background: 'rgba(239, 68, 68, 0.12)', color: '#fca5a5', borderRadius: '6px', padding: '0.55rem 0.7rem', fontSize: '0.82rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {t.eventModal.doubleBooked || "Trùng lịch đặt phòng"}
                    </div>
                  )}

                 <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span style={{ color: '#64748b', fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t.eventModal.chairLabel || "Chủ trì cuộc họp"}</span>
                    <span style={{ color: '#f97316', fontWeight: 'bold' }}>{eventData.chair || eventData.organizer?.name}</span>
                 </div>

                 <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span style={{ color: '#64748b', fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t.eventModal.createdByLabel || "Người tạo"}</span>
                    <span style={{ color: '#f8fafc', fontWeight: 'bold' }}>{eventData.organizer?.name || 'Unknown'}</span>
                 </div>

                 <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                       <span style={{ color: '#64748b', fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t.eventModal.dateTimeLabel || "Thời gian"}</span>
                       <span style={{ color: '#cbd5e1', fontSize: '0.9rem' }}>{new Date(eventData.startTime).toLocaleString()}</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                       <span style={{ color: '#64748b', fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t.eventModal.durationLabel || "Thời lượng"}</span>
                       <span style={{ color: '#cbd5e1', fontSize: '0.9rem' }}>{getDuration(eventData.startTime, eventData.endTime)}</span>
                    </div>
                 </div>

                 <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span style={{ color: '#64748b', fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t.eventModal.roomLabel || "Phòng họp"}</span>
                    <span style={{ color: eventData.room ? '#10b981' : '#3b82f6', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem' }}>
                       {eventData.room ? eventData.room.name : (t.eventModal.onlineMeeting || "Họp trực tuyến")}
                    </span>
                    {eventData.room && (
                       <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '8px', padding: '10px', background: 'rgba(255,255,255,0.02)', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.04)', fontSize: '0.8rem', color: '#94a3b8' }}>
                         {eventData.room.approver && <div><strong>{t.eventModal.approverLabel || "Phê duyệt:"}</strong> {eventData.room.approver.name}</div>}
                         {eventData.room.keyPerson && <div><strong>{t.eventModal.keyPersonLabel || "Mở cửa/Hậu cần:"}</strong> {eventData.room.keyPerson.name}</div>}
                         {eventData.room.cateringPerson && <div><strong>{t.eventModal.cateringLabel || "Trà nước/Phục vụ:"}</strong> {eventData.room.cateringPerson.name}</div>}
                         {eventData.room.itPerson && <div><strong>{t.eventModal.itLabel || "Hỗ trợ IT/Mạng:"}</strong> {eventData.room.itPerson.name}</div>}
                       </div>
                     )}
                 </div>
              </div>

              <div>
                 <h4 style={{ color: '#94a3b8', marginBottom: '0.4rem', textTransform: 'uppercase', fontSize: '0.75rem', letterSpacing: '0.05em' }}>{t.eventModal.descLabel || "Mô tả cuộc họp"}</h4>
                 <div style={{ background: 'rgba(0,0,0,0.2)', padding: '0.8rem', borderRadius: '8px', fontSize: '0.9rem', lineHeight: '1.4', color: '#f8fafc', whiteSpace: 'pre-wrap', minHeight: '50px' }}>
                    {eventData.description || <span style={{ color: '#64748b', fontStyle: 'italic' }}>{t.eventModal.noDesc || "Không có mô tả nào được cung cấp."}</span>}
                 </div>
              </div>

              <div>
                 <h4 style={{ color: '#94a3b8', marginBottom: '0.6rem', textTransform: 'uppercase', fontSize: '0.75rem', letterSpacing: '0.05em' }}>{t.eventModal.attendees || "Người tham gia"}</h4>
                 <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                     {eventData.organizer && (
                       <div key={`organizer-${eventData.organizer.id}`} style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'rgba(16,185,129,0.08)', padding: '3px 8px', borderRadius: '12px', border: '1px solid rgba(16,185,129,0.2)' }}>
                          <span style={{ fontSize: '0.75rem', color: '#6ee7b7' }}>{t.eventModal.creatorLabel || "Người tạo"}: {eventData.organizer.name}</span>
                          <span style={{ fontSize: '0.65rem', padding: '1px 5px', borderRadius: '4px', background: acceptedStyle.bg, color: acceptedStyle.color }}>{acceptedStyle.label}</span>
                       </div>
                     )}
                     {eventData.attendeeGroups?.map(g => (
                         <div key={`g-${g.id}`} style={{ background: 'rgba(168, 85, 247, 0.1)', border: '1px solid rgba(168, 85, 247, 0.3)', color: '#d8b4fe', padding: '3px 8px', borderRadius: '12px', fontSize: '0.75rem' }}>
                            {t.eventModal.team} {g.name}
                         </div>
                     ))}
                     {eventData.attendees?.filter(a => a.id !== eventData.organizer?.id).map(a => {
                        const rsvp = eventData.rsvps?.find((r: any) => r.userId === a.id);
                        const style = getStatusLabel(rsvp?.status || 'PENDING');
                        return (
                          <div key={`a-${a.id}`} style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'rgba(255,255,255,0.03)', padding: '3px 8px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.05)' }}>
                             <span style={{ fontSize: '0.75rem', color: '#fdba74' }}>{a.name}</span>
                             <span style={{ fontSize: '0.65rem', padding: '1px 5px', borderRadius: '4px', background: style.bg, color: style.color }}>{style.label}</span>
                          </div>
                        );
                     })}
                 </div>
              </div>

              {/* RSVP Actions for Invitees */}
              {isInvited && !isCreator && !isCancelled && (
                <div style={{ borderTop: '1px solid #1e293b', paddingTop: '1rem', marginTop: '0.5rem' }}>
                   <span style={{ display: 'block', color: '#64748b', fontSize: '0.7rem', textTransform: 'uppercase', marginBottom: '0.35rem', textAlign: 'center' }}>{t.eventModal.respondPrompt || "Phản hồi lời mời này"}</span>
                   <div style={{ textAlign: 'center', color: getStatusLabel(myRSVP).color, fontSize: '0.78rem', marginBottom: '0.65rem', fontWeight: 700 }}>
                     {t.eventModal.currentResponse || "Phản hồi hiện tại"}: {getStatusLabel(myRSVP).label}
                     {myRSVP === 'DECLINED' && <span style={{ display: 'block', color: '#94a3b8', fontWeight: 400, marginTop: '0.2rem' }}>{t.eventModal.canChangeRsvp || "Bạn có thể đổi lại Đồng ý hoặc Có thể bất cứ lúc nào."}</span>}
                   </div>
                   <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                      <button onClick={() => handleRSVP('ACCEPTED')} style={{ padding: '6px', borderRadius: '6px', fontSize: '0.75rem', cursor: 'pointer', border: '1px solid #10b981', background: myRSVP === 'ACCEPTED' ? '#10b981' : 'transparent', color: myRSVP === 'ACCEPTED' ? 'white' : '#10b981' }}>{t.eventModal.acceptBtn || "Đồng ý"}</button>
                      <button onClick={() => handleRSVP('DECLINED')} style={{ padding: '6px', borderRadius: '6px', fontSize: '0.75rem', cursor: 'pointer', border: '1px solid #ef4444', background: myRSVP === 'DECLINED' ? '#ef4444' : 'transparent', color: myRSVP === 'DECLINED' ? 'white' : '#ef4444' }}>{t.eventModal.declineBtn || "Từ chối"}</button>
                      <button onClick={() => handleRSVP('TENTATIVE')} style={{ padding: '6px', borderRadius: '6px', fontSize: '0.75rem', cursor: 'pointer', border: '1px solid #f59e0b', background: myRSVP === 'TENTATIVE' ? '#f59e0b' : 'transparent', color: myRSVP === 'TENTATIVE' ? 'white' : '#f59e0b' }}>{t.eventModal.maybeBtn || "Có thể"}</button>
                   </div>
                </div>
              )}
              {/* Room Approver / Admin Actions for Pending Room Approvals */}
              {eventData.approvalStatus === "PENDING_ROOM_APPROVAL" && (eventData.room?.approverId === session?.user?.id || isAdmin) && (
                <div style={{ marginTop: '0.5rem', paddingTop: '1rem', borderTop: '1px solid #eab308', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                   <span style={{ color: '#eab308', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 'bold' }}>{t.eventModal.roomApprovalControls || "Kiểm soát phê duyệt phòng họp"}</span>
                   <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                      <button 
                        onClick={async () => {
                          if (!confirm(t.eventModal.approveConfirm || "Phê duyệt yêu cầu đặt phòng họp này?")) return;
                          try {
                            const res = await fetch(`/api/calendar/events/${eventId}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ approvalStatus: "APPROVED" })
                            });
                            if (res.ok) {
                              const updated = await fetch(`/api/calendar/events/${eventId}`).then(r => r.json());
                              setEventData(updated);
                            } else {
                              alert(t.eventModal.approveFailed || "Phê duyệt đặt phòng thất bại.");
                            }
                          } catch (err) {
                            console.error(err);
                          }
                        }} 
                        style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', border: '1px solid #10b981', padding: '0.6rem', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.85rem' }}
                      >
                         {t.eventModal.approveBooking || "Phê duyệt đặt phòng"}
                      </button>
                      <button 
                        onClick={async () => {
                          const reason = prompt(t.eventModal.denyPrompt || "Từ chối phê duyệt phòng họp? Nhập lý do từ chối:", "");
                          if (reason === null) return;
                          try {
                            const res = await fetch(`/api/calendar/events/${eventId}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ approvalStatus: "CANCELLED", reason })
                            });
                            if (res.ok) {
                              onClose();
                              window.location.reload();
                            } else {
                              alert(t.eventModal.denyFailed || "Từ chối đặt phòng thất bại.");
                            }
                          } catch (err) {
                            console.error(err);
                          }
                        }} 
                        style={{ background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', border: '1px solid #ef4444', padding: '0.6rem', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.85rem' }}
                      >
                         {t.eventModal.denyBooking || "Từ chối đặt phòng"}
                      </button>
                   </div>
                </div>
              )}

              {/* Management Actions for Creator/Admin */}
              {(isCreator || isAdmin) && !isCancelled && (
                <div style={{ marginTop: '0.5rem', paddingTop: '1rem', borderTop: '1px solid #334155', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                   <button onClick={() => setIsEditing(true)} style={{ background: 'rgba(16, 185, 129, 0.1)', color: '#34d399', border: '1px solid #10b981', padding: '0.6rem', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.85rem' }}>
                      {t.eventModal.editMeeting || "Chỉnh sửa cuộc họp"}
                   </button>
                   <button onClick={handleDelete} style={{ background: 'rgba(239, 68, 68, 0.1)', color: '#ef4444', border: '1px solid #ef4444', padding: '0.6rem', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.85rem' }}>
                      {t.eventModal.cancelMeeting || "Hủy cuộc họp"}
                   </button>
                </div>
              )}

              {/* Announcement composer for organizer / admin */}
              {(isCreator || isAdmin) && !isCancelled && (
                <div style={{ marginTop: '0.25rem', paddingTop: '1rem', borderTop: '1px solid #334155', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <span style={{ color: '#94a3b8', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t.eventModal.sendAnnouncement || "Gửi thông báo"}</span>
                  <textarea value={announcementDraft} onChange={(e) => setAnnouncementDraft(e.target.value)} placeholder={t.eventModal.announcementPlaceholder || "VD: Lùi cuộc họp 30 phút, hoãn sang chiều mai..."} rows={2} style={{ background: '#1e293b', border: '1px solid #334155', color: 'white', borderRadius: '6px', padding: '0.6rem', resize: 'vertical' }} />
                  <button type="button" onClick={handleAnnouncement} disabled={isAnnouncing || !announcementDraft.trim()} style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#93c5fd', border: '1px solid #3b82f6', padding: '0.5rem', borderRadius: '6px', cursor: announcementDraft.trim() ? 'pointer' : 'not-allowed', fontWeight: 'bold', fontSize: '0.85rem', alignSelf: 'flex-end' }}>{isAnnouncing ? (t.eventModal.sending || "Đang gửi...") : (t.eventModal.sendToAll || "Gửi tới tất cả người tham gia")}</button>
                </div>
              )}

           </div>
        )}
      </div>
    </div>
  );
}

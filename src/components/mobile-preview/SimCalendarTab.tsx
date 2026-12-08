"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Calendar as CalendarIcon, ExternalLink, MapPin, Plus, Sparkles } from "lucide-react";
import styles from "./iphone-simulator.module.css";
import { formatTimeOnly, mobileRequest, toLocalDateKey, type ApiTrace } from "./api";
import type { CalendarEventItem, RoomItem } from "./types";

interface Props {
  token: string;
  onTrace: (trace: ApiTrace) => void;
  onUnauthorized: () => void;
  onToast: (msg: string, tone?: "success" | "error") => void;
}

const WEEKDAYS_VI = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

export function SimCalendarTab({ token, onTrace, onUnauthorized, onToast }: Props) {
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [rooms, setRooms] = useState<RoomItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDay, setSelectedDay] = useState<string>(() => toLocalDateKey(new Date().toISOString()));

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startTime, setStartTime] = useState(() => {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() + 1);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [endTime, setEndTime] = useState(() => {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() + 2);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [participantCount, setParticipantCount] = useState(8);
  const [roomId, setRoomId] = useState("");
  const [meetingLink, setMeetingLink] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [roomHint, setRoomHint] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const daysStrip = useMemo(() => {
    const list: Array<{ key: string; weekday: string; dayNum: number }> = [];
    const base = new Date();
    for (let i = 0; i < 14; i++) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      list.push({
        key: toLocalDateKey(d.toISOString()),
        weekday: WEEKDAYS_VI[d.getDay()],
        dayNum: d.getDate(),
      });
    }
    return list;
  }, []);

  const loadCalendar = useCallback(async () => {
    setLoading(true);
    try {
      const start = new Date();
      start.setDate(start.getDate() - 1);
      const end = new Date();
      end.setDate(end.getDate() + 14);
      const [evData, roomData] = await Promise.all([
        mobileRequest<CalendarEventItem[]>(
          `/api/calendar/events?start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`,
          { token, onTrace, onUnauthorized },
        ),
        mobileRequest<RoomItem[]>("/api/calendar/rooms", {
          token,
          onTrace,
          onUnauthorized,
        }),
      ]);
      setEvents(Array.isArray(evData) ? evData : []);
      setRooms(Array.isArray(roomData) ? roomData : []);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Không tải được lịch họp", "error");
    } finally {
      setLoading(false);
    }
  }, [token, onTrace, onUnauthorized, onToast]);

  useEffect(() => {
    void loadCalendar();
  }, [loadCalendar]);

  const dayEvents = useMemo(() => {
    return events
      .filter((ev) => toLocalDateKey(ev.startTime) === selectedDay)
      .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  }, [events, selectedDay]);

  const handleSuggestRoom = async () => {
    try {
      const res = await mobileRequest<{
        suggestedRoom?: RoomItem | null;
        alternativeRoom?: RoomItem | null;
        capacityWarning?: string | null;
      }>("/api/calendar/rooms", {
        method: "POST",
        token,
        body: {
          startTime: new Date(startTime).toISOString(),
          endTime: new Date(endTime).toISOString(),
          participantCount,
          selectedRoomId: roomId || undefined,
        },
        onTrace,
        onUnauthorized,
      });
      if (res.suggestedRoom) {
        setRoomId(res.suggestedRoom.id);
        setRoomHint(
          `Gợi ý: ${res.suggestedRoom.name} (${res.suggestedRoom.capacity ?? "?"} chỗ)${
            res.capacityWarning ? ` • ${res.capacityWarning}` : ""
          }`,
        );
      } else {
        setRoomHint(res.capacityWarning || "Không còn phòng trống khung giờ này.");
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Lỗi gợi ý phòng", "error");
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      await mobileRequest("/api/calendar/events", {
        method: "POST",
        token,
        body: {
          title: title.trim(),
          description: description.trim() || undefined,
          startTime: new Date(startTime).toISOString(),
          endTime: new Date(endTime).toISOString(),
          isPrivate,
          meetingLink: meetingLink.trim() || undefined,
          roomId: roomId || undefined,
          attendeeIds: [],
        },
        onTrace,
        onUnauthorized,
      });
      setShowCreate(false);
      setTitle("");
      setDescription("");
      setRoomHint("");
      onToast("Đã tạo lịch họp thành công", "success");
      await loadCalendar();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Không tạo được lịch họp", "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className={styles.navHeader}>
        <div className={styles.navTitle}>Lịch họp</div>
        <button type="button" className={styles.navActionBtn} onClick={() => setShowCreate(true)}>
          <Plus size={15} /> Đặt lịch
        </button>
      </div>

      <div className={styles.viewport}>
        <div className={styles.chipRow}>
          {daysStrip.map((d) => {
            const active = selectedDay === d.key;
            return (
              <button
                key={d.key}
                type="button"
                onClick={() => setSelectedDay(d.key)}
                style={{
                  minWidth: 48,
                  padding: "8px 6px",
                  borderRadius: 14,
                  border: active ? "1px solid #f97316" : "1px solid rgba(255,255,255,0.08)",
                  background: active ? "#f97316" : "#161b2d",
                  color: "#ffffff",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 2,
                  cursor: "pointer",
                  flexShrink: 0,
                }}
              >
                <span style={{ fontSize: 10, opacity: active ? 0.95 : 0.65 }}>{d.weekday}</span>
                <span style={{ fontSize: 15, fontWeight: 800 }}>{d.dayNum}</span>
              </button>
            );
          })}
        </div>

        {loading ? (
          <div style={{ textAlign: "center", padding: 30, color: "#94a3b8", fontSize: 13 }}>
            Đang đồng bộ lịch họp...
          </div>
        ) : dayEvents.length === 0 ? (
          <div className={styles.card} style={{ textAlign: "center", padding: 24 }}>
            <CalendarIcon size={28} color="#38BDF8" style={{ margin: "0 auto 8px" }} />
            <div style={{ fontSize: 13.5, fontWeight: 700, color: "#f8fafc" }}>
              Không có lịch họp ngày này
            </div>
            <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 4 }}>
              Chạm &ldquo;Đặt lịch&rdquo; ở góc trên để tạo sự kiện hoặc lịch phòng họp.
            </div>
          </div>
        ) : (
          dayEvents.map((ev) => (
            <div key={ev.id} className={styles.card}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#38BDF8" }}>
                  {formatTimeOnly(ev.startTime)} – {formatTimeOnly(ev.endTime)}
                </span>
                {ev.isMachineBooking && (
                  <span
                    className={styles.pill}
                    style={{ background: "rgba(249,115,22,0.18)", color: "#fb923c" }}
                  >
                    Thiết bị QR
                  </span>
                )}
              </div>
              <div style={{ fontSize: 14.5, fontWeight: 700, color: "#fff" }}>{ev.title}</div>
              {ev.room && (
                <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "#34D399", marginTop: 6 }}>
                  <MapPin size={13} /> {ev.room.name}
                </div>
              )}
              {ev.description && (
                <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 5 }}>{ev.description}</div>
              )}
              {ev.meetingLink && (
                <a
                  href={ev.meetingLink}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    marginTop: 7,
                    fontSize: 12,
                    color: "#38BDF8",
                    textDecoration: "none",
                  }}
                >
                  Tham gia họp trực tuyến <ExternalLink size={12} />
                </a>
              )}
            </div>
          ))
        )}
      </div>

      {showCreate && (
        <div className={styles.sheetOverlay} onClick={() => setShowCreate(false)}>
          <div className={styles.sheetBody} onClick={(e) => e.stopPropagation()}>
            <div className={styles.sheetHandle} />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 16, fontWeight: 800 }}>Tạo lịch họp mới</span>
              <button
                type="button"
                className={styles.navBackBtn}
                onClick={() => setShowCreate(false)}
              >
                Đóng
              </button>
            </div>
            <form onSubmit={handleCreateEvent} style={{ display: "flex", flexDirection: "column", gap: 9 }}>
              <input
                className={styles.input}
                placeholder="Tiêu đề cuộc họp *"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <input
                  type="datetime-local"
                  className={styles.input}
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
                <input
                  type="datetime-local"
                  className={styles.input}
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "92px 1fr", gap: 8 }}>
                <input
                  type="number"
                  min={1}
                  className={styles.input}
                  value={participantCount}
                  onChange={(e) => setParticipantCount(Number(e.target.value) || 1)}
                  title="Số người tham dự"
                />
                <select
                  className={styles.input}
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value)}
                >
                  <option value="">-- Không chọn phòng --</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.capacity ?? "?"} chỗ)
                    </option>
                  ))}
                </select>
              </div>
              <button type="button" className={styles.secondaryBtn} onClick={() => void handleSuggestRoom()}>
                <Sparkles size={14} color="#FBBF24" /> Gợi ý phòng họp thông minh
              </button>
              {roomHint && (
                <div style={{ fontSize: 12, color: "#34D399" }}>{roomHint}</div>
              )}
              <input
                className={styles.input}
                placeholder="Link họp online (Google Meet / Zoom)"
                value={meetingLink}
                onChange={(e) => setMeetingLink(e.target.value)}
              />
              <textarea
                className={styles.input}
                placeholder="Ghi chú..."
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#cbd5e1" }}>
                <input
                  type="checkbox"
                  checked={isPrivate}
                  onChange={(e) => setIsPrivate(e.target.checked)}
                />
                Lịch cá nhân riêng tư
              </label>
              <button type="submit" className={styles.primaryBtn} disabled={submitting}>
                {submitting ? "Đang tạo..." : "Xác nhận tạo lịch"}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

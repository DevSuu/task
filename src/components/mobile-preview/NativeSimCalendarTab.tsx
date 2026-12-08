"use client";

import { Building2, CalendarCheck, Plus, RefreshCw, Users } from "lucide-react";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { fmtDateTime, isPrivilegedRole, simRequest } from "./api";
import styles from "./iphone-simulator.module.css";
import { SimApiTraceItem, SimEvent, SimRoom, SimRoomSuggestResponse, SimSimpleUser, SimUser } from "./types";

interface Props {
  token: string;
  currentUser: SimUser;
  onTrace: (t: SimApiTraceItem) => void;
}

function dayGroupLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Không rõ ngày";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(d);
  target.setHours(0, 0, 0, 0);
  const diff = Math.round((target.getTime() - today.getTime()) / 86400000);
  const formatted = d.toLocaleDateString("vi-VN", { weekday: "short", day: "2-digit", month: "2-digit" });
  if (diff === 0) return `Hôm nay • ${formatted}`;
  if (diff === 1) return `Ngày mai • ${formatted}`;
  return formatted;
}

function shortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--:--";
  return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", hour12: false });
}

export function NativeSimCalendarTab({ token, currentUser, onTrace }: Props) {
  const [subTab, setSubTab] = useState<"events" | "rooms">("events");
  const [daysWindow, setDaysWindow] = useState<number>(7);
  const [events, setEvents] = useState<SimEvent[]>([]);
  const [rooms, setRooms] = useState<SimRoom[]>([]);
  const [members, setMembers] = useState<SimSimpleUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [detailEvent, setDetailEvent] = useState<SimEvent | null>(null);
  const [announceMsg, setAnnounceMsg] = useState("");

  const [sheet, setSheet] = useState<null | "createEvent" | "createRoom" | "icsSync">(null);
  const [icsFeedUrl, setIcsFeedUrl] = useState("");

  const [evTitle, setEvTitle] = useState("");
  const [evDesc, setEvDesc] = useState("");
  const [evStart, setEvStart] = useState(() => new Date(Date.now() + 3600000).toISOString().slice(0, 16));
  const [evEnd, setEvEnd] = useState(() => new Date(Date.now() + 7200000).toISOString().slice(0, 16));
  const [evChair, setEvChair] = useState("");
  const [evRoomId, setEvRoomId] = useState("");
  const [evAttendees, setEvAttendees] = useState<string[]>([]);
  const [suggestRes, setSuggestRes] = useState<SimRoomSuggestResponse | null>(null);
  const [proposeSwap, setProposeSwap] = useState(false);

  const [editingRoom, setEditingRoom] = useState<SimRoom | null>(null);
  const [rName, setRName] = useState("");
  const [rCap, setRCap] = useState("20");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      const end = new Date(Date.now() + daysWindow * 86400000);
      const qs = `start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`;
      const [evList, roomList, dir] = await Promise.all([
        simRequest<SimEvent[]>(`/api/calendar/events?${qs}`, { token, onTrace }),
        simRequest<SimRoom[]>("/api/calendar/rooms", { token, onTrace }),
        simRequest<{ members: SimSimpleUser[] }>("/api/directory", { token, onTrace }),
      ]);
      setEvents(Array.isArray(evList) ? evList : []);
      setRooms(Array.isArray(roomList) ? roomList : []);
      setMembers(dir.members || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi tải lịch");
    } finally {
      setLoading(false);
    }
  }, [token, daysWindow, onTrace]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const groupedAgenda = useMemo(() => {
    const sorted = [...events].sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
    const map = new Map<string, SimEvent[]>();
    for (const ev of sorted) {
      const lbl = dayGroupLabel(ev.startTime);
      const list = map.get(lbl) || [];
      list.push(ev);
      map.set(lbl, list);
    }
    return Array.from(map.entries());
  }, [events]);

  const sendQuickRsvp = async (eventId: string, status: "ACCEPTED" | "TENTATIVE" | "DECLINED") => {
    await simRequest(`/api/calendar/events/${eventId}/rsvp`, { method: "POST", token, body: { status }, onTrace });
    setFeedback(status === "ACCEPTED" ? "Đã xác nhận tham gia." : status === "TENTATIVE" ? "Đã phản hồi: Có thể." : "Đã báo vắng mặt.");
    await loadAll();
  };

  const runRoomSuggest = async () => {
    const res = await simRequest<SimRoomSuggestResponse>("/api/calendar/rooms", {
      method: "POST",
      token,
      body: {
        startTime: new Date(evStart).toISOString(),
        endTime: new Date(evEnd).toISOString(),
        participantCount: Math.max(2, evAttendees.length + 1),
        selectedRoomId: evRoomId || undefined,
      },
      onTrace,
    });
    setSuggestRes(res);
    setProposeSwap(Boolean(res.swapProposal));
    if (res.suggestedRoom) setEvRoomId(res.suggestedRoom.id);
    else if (res.alternativeRoom) setEvRoomId(res.alternativeRoom.id);
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) return;
    const created = await simRequest<SimEvent>("/api/calendar/events", {
      method: "POST",
      token,
      body: {
        title: evTitle.trim(),
        description: evDesc.trim() || undefined,
        startTime: new Date(evStart).toISOString(),
        endTime: new Date(evEnd).toISOString(),
        chair: evChair.trim() || undefined,
        isPrivate: false,
        roomId: evRoomId || undefined,
        attendeeIds: evAttendees,
      },
      onTrace,
    });
    if (proposeSwap && suggestRes?.swapProposal && created?.id) {
      const sp = suggestRes.swapProposal;
      await simRequest("/api/calendar/swaps", {
        method: "POST",
        token,
        body: {
          largeEventId: created.id,
          smallEventId: sp.smallEventId,
          targetRoomId: sp.targetRoom.id,
          fallbackRoomId: sp.fallbackRoom.id,
        },
        onTrace,
      }).catch(() => undefined);
    }
    setEvTitle("");
    setEvDesc("");
    setProposeSwap(false);
    setSheet(null);
    setFeedback("Đã tạo lịch họp mới.");
    await loadAll();
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rName.trim()) return;
    await simRequest("/api/calendar/rooms", {
      method: editingRoom ? "PATCH" : "POST",
      token,
      body: { id: editingRoom?.id, name: rName.trim(), capacity: Number(rCap) || 20 },
      onTrace,
    });
    setEditingRoom(null);
    setSheet(null);
    await loadAll();
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", position: "relative" }}>
      <div className={styles.navHeader}>
        <h3 className={styles.navTitle}>Lịch & Phòng họp</h3>
        <button
          type="button"
          className={styles.iconBtn}
          onClick={async () => {
            setSheet("icsSync");
            const res = await simRequest<{ icsUrl?: string }>("/api/calendar/integrations", { token, onTrace }).catch(() => ({ icsUrl: "" }));
            setIcsFeedUrl(res.icsUrl || `${window.location.origin}/api/calendar/ics`);
          }}
        >
          <RefreshCw size={13} />
          <span>ICS</span>
        </button>
      </div>

      <div className={styles.segmentedBar}>
        <button type="button" className={`${styles.segBtn} ${subTab === "events" ? styles.segBtnActive : ""}`} onClick={() => setSubTab("events")}>
          Lịch biểu ({events.length})
        </button>
        <button type="button" className={`${styles.segBtn} ${subTab === "rooms" ? styles.segBtnActive : ""}`} onClick={() => setSubTab("rooms")}>
          Phòng họp ({rooms.length})
        </button>
      </div>

      {subTab === "events" && (
        <div className={styles.chipRow}>
          {[1, 7, 30].map((d) => (
            <button
              key={d}
              type="button"
              className={`${styles.stagePill} ${daysWindow === d ? styles.stagePillActive : ""}`}
              onClick={() => setDaysWindow(d)}
            >
              {d === 1 ? "Hôm nay" : `${d} ngày tới`}
            </button>
          ))}
        </div>
      )}

      {feedback && <div style={{ padding: "4px 12px", fontSize: 11, color: "#34d399", fontWeight: 700 }}>{feedback}</div>}
      {error && <div style={{ padding: "4px 12px", fontSize: 11, color: "#f87171" }}>{error}</div>}

      <div className={styles.scrollBody}>
        {subTab === "events" ? (
          loading && events.length === 0 ? (
            <div style={{ textAlign: "center", padding: 30, color: "#94a3b8", fontSize: 13 }}>Đang tải lịch biểu...</div>
          ) : groupedAgenda.length === 0 ? (
            <div style={{ textAlign: "center", padding: 36, color: "#94a3b8", fontSize: 13 }}>
              Không có lịch họp trong khung thời gian này.
            </div>
          ) : (
            groupedAgenda.map(([dayLabel, dayEvents]) => (
              <div key={dayLabel} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div className={styles.dayHeader}>{dayLabel}</div>
                {dayEvents.map((ev) => {
                  const myRsvp = ev.rsvps?.find((r) => r.userId === currentUser.id)?.status;
                  return (
                    <div
                      key={ev.id}
                      role="button"
                      tabIndex={0}
                      className={`${styles.card} ${styles.cardInteractive}`}
                      onClick={() => setDetailEvent(ev)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") setDetailEvent(ev);
                      }}
                    >
                      <div className={styles.timelineCard}>
                        <div style={{ borderRight: "2px solid rgba(56,189,248,0.35)", paddingRight: 8 }}>
                          <div style={{ fontSize: 13, fontWeight: 800, color: "#38bdf8" }}>{shortTime(ev.startTime)}</div>
                          <div style={{ fontSize: 11, color: "#64748b" }}>{shortTime(ev.endTime)}</div>
                        </div>

                        <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
                          <strong style={{ fontSize: 14, color: "#ffffff", lineHeight: 1.3 }}>{ev.title}</strong>
                          <div style={{ fontSize: 11, color: "#94a3b8", display: "flex", alignItems: "center", gap: 5 }}>
                            <Building2 size={12} color="#38bdf8" />
                            <span>{ev.room?.name || ev.location || "Trực tuyến / Chưa gắn phòng"}</span>
                          </div>
                          {ev.chair && (
                            <div style={{ fontSize: 11, color: "#cbd5e1" }}>Chủ trì: {ev.chair}</div>
                          )}
                          {ev.approvalStatus && ev.approvalStatus !== "APPROVED" && (
                            <span className={styles.pill} style={{ alignSelf: "flex-start", background: "rgba(251,191,36,0.2)", color: "#fbbf24" }}>
                              Phòng: {ev.approvalStatus}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* 1-Tap Inline RSVP */}
                      <div
                        style={{ display: "flex", gap: 6, paddingTop: 6, borderTop: "1px solid rgba(255,255,255,0.06)" }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {(
                          [
                            ["ACCEPTED", "✓ Tham gia", "#34d399"],
                            ["TENTATIVE", "? Có thể", "#fbbf24"],
                            ["DECLINED", "✕ Vắng", "#f87171"],
                          ] as const
                        ).map(([st, lbl, col]) => {
                          const active = myRsvp === st;
                          return (
                            <button
                              key={st}
                              type="button"
                              className={styles.iconBtn}
                              style={{
                                flex: 1,
                                justifyContent: "center",
                                minHeight: 32,
                                fontSize: 11,
                                padding: "4px 6px",
                                borderColor: active ? col : undefined,
                                color: active ? col : "#cbd5e1",
                                background: active ? `${col}20` : undefined,
                              }}
                              onClick={() => void sendQuickRsvp(ev.id, st)}
                            >
                              {lbl}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))
          )
        ) : (
          rooms.map((rm) => {
            const now = Date.now();
            const activeEv = events.find(
              (ev) => ev.room?.id === rm.id && new Date(ev.startTime).getTime() <= now && new Date(ev.endTime).getTime() >= now
            );
            return (
              <div key={rm.id} className={styles.card}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong style={{ fontSize: 14 }}>{rm.name}</strong>
                  <span className={styles.pill} style={{ background: activeEv ? "rgba(248,113,113,0.2)" : "rgba(52,211,153,0.2)", color: activeEv ? "#f87171" : "#34d399" }}>
                    {activeEv ? "Đang họp" : "Đang trống"}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: "#94a3b8", display: "flex", alignItems: "center", gap: 6 }}>
                  <Users size={13} />
                  <span>Sức chứa {rm.capacity || 0} người</span>
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 2 }}>
                  <button
                    type="button"
                    className={`${styles.iconBtn} ${styles.iconBtnPrimary}`}
                    style={{ flex: 1, justifyContent: "center" }}
                    onClick={() => {
                      setEvRoomId(rm.id);
                      setSheet("createEvent");
                    }}
                  >
                    <CalendarCheck size={14} />
                    Đặt phòng này
                  </button>
                  {isPrivilegedRole(currentUser) && (
                    <>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={() => {
                          setEditingRoom(rm);
                          setRName(rm.name);
                          setRCap(String(rm.capacity || 20));
                          setSheet("createRoom");
                        }}
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        style={{ color: "#f87171" }}
                        onClick={async () => {
                          await simRequest(`/api/calendar/rooms?id=${rm.id}`, { method: "DELETE", token, onTrace });
                          await loadAll();
                        }}
                      >
                        Xóa
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Thumb-zone FAB */}
      <button
        type="button"
        className={styles.fab}
        onClick={() => {
          if (subTab === "events") setSheet("createEvent");
          else {
            setEditingRoom(null);
            setRName("");
            setRCap("20");
            setSheet("createRoom");
          }
        }}
      >
        <Plus size={16} strokeWidth={2.6} />
        <span>{subTab === "events" ? "Đặt lịch" : "Thêm phòng"}</span>
      </button>

      {/* Event Detail Push View */}
      {detailEvent && (
        <div className={styles.pushScreen}>
          <div className={styles.navHeader}>
            <button type="button" className={styles.iconBtn} onClick={() => setDetailEvent(null)}>‹ Quay lại</button>
            <strong style={{ fontSize: 14 }}>Chi tiết Lịch họp</strong>
            <button
              type="button"
              className={styles.iconBtn}
              style={{ color: "#f87171" }}
              onClick={async () => {
                await simRequest(`/api/calendar/events/${detailEvent.id}`, { method: "DELETE", token, onTrace });
                setDetailEvent(null);
                await loadAll();
              }}
            >
              Hủy lịch
            </button>
          </div>
          <div className={styles.scrollBody} style={{ paddingBottom: 20 }}>
            <div className={styles.card}>
              <strong style={{ fontSize: 16 }}>{detailEvent.title}</strong>
              <div style={{ fontSize: 12, color: "#38bdf8" }}>{fmtDateTime(detailEvent.startTime)} → {fmtDateTime(detailEvent.endTime)}</div>
              <div style={{ fontSize: 12, color: "#cbd5e1" }}>Phòng: {detailEvent.room?.name || detailEvent.location || "Chưa gán"}</div>
              {detailEvent.description && <div style={{ fontSize: 12, color: "#94a3b8" }}>{detailEvent.description}</div>}

              {isPrivilegedRole(currentUser) && detailEvent.approvalStatus && detailEvent.approvalStatus !== "APPROVED" && (
                <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    style={{ flex: 1, justifyContent: "center", color: "#34d399" }}
                    onClick={async () => {
                      await simRequest(`/api/calendar/events/${detailEvent.id}`, { method: "PATCH", token, body: { approvalStatus: "APPROVED" }, onTrace });
                      setFeedback("Đã duyệt phòng họp.");
                      setDetailEvent(null);
                      await loadAll();
                    }}
                  >
                    ✓ Duyệt phòng
                  </button>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    style={{ flex: 1, justifyContent: "center", color: "#f87171" }}
                    onClick={async () => {
                      await simRequest(`/api/calendar/events/${detailEvent.id}`, { method: "PATCH", token, body: { approvalStatus: "CANCELLED", reason: "Không duyệt" }, onTrace });
                      setDetailEvent(null);
                      await loadAll();
                    }}
                  >
                    ✕ Từ chối phòng
                  </button>
                </div>
              )}
            </div>

            <div className={styles.card}>
              <strong style={{ fontSize: 13 }}>Phát thông báo tới người dự họp</strong>
              <input className={styles.simInput} placeholder="Nhập nội dung thông báo..." value={announceMsg} onChange={(e) => setAnnounceMsg(e.target.value)} />
              <button
                type="button"
                className={`${styles.iconBtn} ${styles.iconBtnPrimary}`}
                style={{ justifyContent: "center", minHeight: 42 }}
                onClick={async () => {
                  if (!announceMsg.trim()) return;
                  await simRequest(`/api/calendar/events/${detailEvent.id}/announcement`, { method: "POST", token, body: { message: announceMsg.trim() }, onTrace });
                  setAnnounceMsg("");
                  setFeedback("Đã gửi thông báo.");
                }}
              >
                Gửi thông báo ngay
              </button>
            </div>
          </div>
        </div>
      )}

      {sheet && (
        <div className={styles.sheetOverlay} onClick={() => setSheet(null)}>
          <div className={styles.sheetPanel} onClick={(e) => e.stopPropagation()}>
            <div className={styles.navHeader}>
              <strong style={{ fontSize: 14 }}>
                {sheet === "createEvent" ? "Đặt lịch & Gợi ý Phòng" : sheet === "createRoom" ? (editingRoom ? "Sửa phòng họp" : "Thêm phòng họp") : "Đồng bộ Lịch ICS"}
              </strong>
              <button type="button" className={styles.iconBtn} onClick={() => setSheet(null)}>Đóng</button>
            </div>

            {sheet === "createEvent" && (
              <form className={styles.scrollBody} style={{ paddingBottom: 20 }} onSubmit={handleCreateEvent}>
                <input className={styles.simInput} placeholder="Tiêu đề lịch họp *" value={evTitle} onChange={(e) => setEvTitle(e.target.value)} required />
                <textarea className={styles.simInput} rows={2} placeholder="Nội dung họp..." value={evDesc} onChange={(e) => setEvDesc(e.target.value)} />
                <input type="datetime-local" className={styles.simInput} value={evStart} onChange={(e) => setEvStart(e.target.value)} />
                <input type="datetime-local" className={styles.simInput} value={evEnd} onChange={(e) => setEvEnd(e.target.value)} />
                <input className={styles.simInput} placeholder="Người chủ trì (Chair)" value={evChair} onChange={(e) => setEvChair(e.target.value)} />

                <div style={{ display: "flex", gap: 6 }}>
                  <select className={styles.simInput} value={evRoomId} onChange={(e) => setEvRoomId(e.target.value)}>
                    <option value="">-- Chọn phòng họp --</option>
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>{r.name} ({r.capacity} chỗ)</option>
                    ))}
                  </select>
                  <button type="button" className={styles.iconBtn} onClick={() => void runRoomSuggest()}>
                    Gợi ý phòng
                  </button>
                </div>

                {suggestRes && (
                  <div className={styles.card} style={{ padding: 10 }}>
                    {suggestRes.suggestedRoom && (
                      <button type="button" className={styles.stagePill} onClick={() => setEvRoomId(suggestRes.suggestedRoom!.id)}>
                        ✓ Đề xuất: {suggestRes.suggestedRoom.name} ({suggestRes.suggestedRoom.capacity} chỗ)
                      </button>
                    )}
                    {suggestRes.alternativeRoom && (
                      <button type="button" className={styles.stagePill} onClick={() => setEvRoomId(suggestRes.alternativeRoom!.id)}>
                        ↻ Thay thế: {suggestRes.alternativeRoom.name}
                      </button>
                    )}
                    {suggestRes.capacityWarning && (
                      <div style={{ fontSize: 11, color: "#f87171" }}>Cảnh báo: Sức chứa phòng nhỏ hơn số người mời.</div>
                    )}
                    {suggestRes.swapProposal && (
                      <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#fbbf24" }}>
                        <input type="checkbox" checked={proposeSwap} onChange={(e) => setProposeSwap(e.target.checked)} />
                        Đề xuất đổi phòng {suggestRes.swapProposal.targetRoom.name} từ &quot;{suggestRes.swapProposal.smallEventTitle}&quot;
                      </label>
                    )}
                  </div>
                )}

                <div style={{ fontSize: 11, color: "#94a3b8" }}>Thành viên tham dự ({evAttendees.length}):</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                  {members.slice(0, 12).map((m) => {
                    const sel = evAttendees.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={`${styles.stagePill} ${sel ? styles.stagePillActive : ""}`}
                        onClick={() => setEvAttendees((p) => (sel ? p.filter((x) => x !== m.id) : [...p, m.id]))}
                      >
                        {m.name || m.email}
                      </button>
                    );
                  })}
                </div>

                <button type="submit" className={`${styles.iconBtn} ${styles.iconBtnPrimary}`} style={{ justifyContent: "center", minHeight: 44 }}>
                  Lưu lịch họp
                </button>
              </form>
            )}

            {sheet === "createRoom" && (
              <form className={styles.scrollBody} style={{ paddingBottom: 20 }} onSubmit={handleSaveRoom}>
                <input className={styles.simInput} placeholder="Tên phòng họp *" value={rName} onChange={(e) => setRName(e.target.value)} required />
                <input type="number" className={styles.simInput} placeholder="Sức chứa" value={rCap} onChange={(e) => setRCap(e.target.value)} />
                <button type="submit" className={`${styles.iconBtn} ${styles.iconBtnPrimary}`} style={{ justifyContent: "center", minHeight: 44 }}>
                  Lưu phòng họp
                </button>
              </form>
            )}

            {sheet === "icsSync" && (
              <div className={styles.scrollBody} style={{ paddingBottom: 20 }}>
                <div style={{ fontSize: 12, color: "#94a3b8" }}>Đường dẫn ICS để thêm vào Lịch Apple / Google Calendar:</div>
                <input className={styles.simInput} readOnly value={icsFeedUrl} />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

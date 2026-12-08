"use client";

import React, { useCallback, useEffect, useState } from "react";
import { fmtDateTime, fmtTimeRange, isPrivilegedRole, simRequest } from "./api";
import styles from "./iphone-simulator.module.css";
import { SimApiTraceItem, SimEvent, SimRoom, SimRoomSuggestResponse, SimSimpleUser, SimUser } from "./types";

interface Props {
  token: string;
  currentUser: SimUser;
  onTrace: (t: SimApiTraceItem) => void;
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

  // Create Event + Room Assistant
  const [evTitle, setEvTitle] = useState("");
  const [evDesc, setEvDesc] = useState("");
  const [evStart, setEvStart] = useState(() => new Date(Date.now() + 3600000).toISOString().slice(0, 16));
  const [evEnd, setEvEnd] = useState(() => new Date(Date.now() + 7200000).toISOString().slice(0, 16));
  const [evChair, setEvChair] = useState("");
  const [evRoomId, setEvRoomId] = useState("");
  const [evAttendees, setEvAttendees] = useState<string[]>([]);
  const [suggestRes, setSuggestRes] = useState<SimRoomSuggestResponse | null>(null);
  const [proposeSwap, setProposeSwap] = useState(false);

  // Room Upsert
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
      body: {
        id: editingRoom?.id,
        name: rName.trim(),
        capacity: Number(rCap) || 20,
      },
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
        <div style={{ display: "flex", gap: 6 }}>
          <button
            type="button"
            className={styles.iconBtn}
            onClick={async () => {
              setSheet("icsSync");
              const res = await simRequest<{ icsUrl?: string }>("/api/calendar/integrations", { token, onTrace }).catch(() => ({ icsUrl: "" }));
              setIcsFeedUrl(res.icsUrl || `${window.location.origin}/api/calendar/ics`);
            }}
          >
            ICS
          </button>
          <button
            type="button"
            className={`${styles.iconBtn} ${styles.iconBtnPrimary}`}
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
            + Tạo
          </button>
        </div>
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

      {feedback && <div style={{ padding: "4px 12px", fontSize: 11, color: "#34d399" }}>{feedback}</div>}
      {error && <div style={{ padding: "4px 12px", fontSize: 11, color: "#f87171" }}>{error}</div>}

      <div className={styles.scrollBody}>
        {subTab === "events" ? (
          loading && events.length === 0 ? (
            <div style={{ textAlign: "center", padding: 24, color: "#94a3b8", fontSize: 12 }}>Đang tải lịch biểu...</div>
          ) : events.length === 0 ? (
            <div style={{ textAlign: "center", padding: 30, color: "#94a3b8", fontSize: 12 }}>Không có lịch trong khung thời gian này.</div>
          ) : (
            events.map((ev) => (
              <button
                key={ev.id}
                type="button"
                className={`${styles.card} ${styles.cardInteractive}`}
                onClick={() => setDetailEvent(ev)}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <strong style={{ fontSize: 13 }}>{ev.title}</strong>
                  <span className={styles.pill} style={{ background: "rgba(56,189,248,0.2)", color: "#38bdf8" }}>
                    {fmtTimeRange(ev.startTime, ev.endTime)}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: "#94a3b8" }}>
                  {fmtDateTime(ev.startTime)} • {ev.room?.name || ev.location || "Trực tuyến / Chưa gắn phòng"}
                </div>
                {ev.approvalStatus && ev.approvalStatus !== "APPROVED" && (
                  <span className={styles.pill} style={{ background: "rgba(251,191,36,0.2)", color: "#fbbf24", alignSelf: "flex-start" }}>
                    Phòng: {ev.approvalStatus}
                  </span>
                )}
              </button>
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
                  <strong style={{ fontSize: 13 }}>{rm.name}</strong>
                  <span className={styles.pill} style={{ background: activeEv ? "rgba(248,113,113,0.2)" : "rgba(52,211,153,0.2)", color: activeEv ? "#f87171" : "#34d399" }}>
                    {activeEv ? "Đang họp" : "Trống"}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: "#94a3b8" }}>
                  {rm.location || "Cơ sở UTT"} • Sức chứa {rm.capacity || 0} người
                </div>
                {isPrivilegedRole(currentUser) && (
                  <div style={{ display: "flex", gap: 8 }}>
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
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Pushed EventDetailView */}
      {detailEvent && (
        <div className={styles.pushScreen}>
          <div className={styles.navHeader}>
            <button type="button" className={styles.iconBtn} onClick={() => setDetailEvent(null)}>‹ Quay lại</button>
            <strong style={{ fontSize: 13 }}>Chi tiết Lịch họp</strong>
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
          <div className={styles.scrollBody}>
            <div className={styles.card}>
              <strong style={{ fontSize: 15 }}>{detailEvent.title}</strong>
              <div style={{ fontSize: 12, color: "#38bdf8" }}>{fmtDateTime(detailEvent.startTime)} → {fmtDateTime(detailEvent.endTime)}</div>
              <div style={{ fontSize: 12, color: "#cbd5e1" }}>Phòng: {detailEvent.room?.name || detailEvent.location || "Chưa gán"}</div>
              {detailEvent.description && <div style={{ fontSize: 12, color: "#94a3b8" }}>{detailEvent.description}</div>}

              <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                {(["ACCEPTED", "TENTATIVE", "DECLINED"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={styles.iconBtn}
                    onClick={async () => {
                      await simRequest(`/api/calendar/events/${detailEvent.id}/rsvp`, { method: "POST", token, body: { status: st }, onTrace });
                      setFeedback(`Đã gửi phản hồi RSVP: ${st}`);
                      await loadAll();
                    }}
                  >
                    {st === "ACCEPTED" ? "✓ Tham gia" : st === "TENTATIVE" ? "? Có thể" : "✕ Vắng"}
                  </button>
                ))}
              </div>

              {isPrivilegedRole(currentUser) && detailEvent.approvalStatus && detailEvent.approvalStatus !== "APPROVED" && (
                <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    style={{ color: "#34d399" }}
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
                    style={{ color: "#f87171" }}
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
              <strong style={{ fontSize: 12 }}>Gửi thông báo khẩn tới thành viên họp</strong>
              <input className={styles.simInput} placeholder="Nhập nội dung thông báo..." value={announceMsg} onChange={(e) => setAnnounceMsg(e.target.value)} />
              <button
                type="button"
                className={`${styles.iconBtn} ${styles.iconBtnPrimary}`}
                onClick={async () => {
                  if (!announceMsg.trim()) return;
                  await simRequest(`/api/calendar/events/${detailEvent.id}/announcement`, { method: "POST", token, body: { message: announceMsg.trim() }, onTrace });
                  setAnnounceMsg("");
                  setFeedback("Đã gửi thông báo tới người tham dự.");
                }}
              >
                Phát thông báo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sheets */}
      {sheet && (
        <div className={styles.sheetOverlay} onClick={() => setSheet(null)}>
          <div className={styles.sheetPanel} onClick={(e) => e.stopPropagation()}>
            <div className={styles.navHeader}>
              <strong style={{ fontSize: 14 }}>
                {sheet === "createEvent" ? "Tạo lịch & Trợ lý Phòng" : sheet === "createRoom" ? (editingRoom ? "Sửa phòng họp" : "Thêm phòng họp") : "Đồng bộ Lịch ICS"}
              </strong>
              <button type="button" className={styles.iconBtn} onClick={() => setSheet(null)}>Đóng</button>
            </div>

            {sheet === "createEvent" && (
              <form className={styles.scrollBody} onSubmit={handleCreateEvent}>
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
                  <div className={styles.card} style={{ padding: 8 }}>
                    {suggestRes.suggestedRoom && (
                      <button type="button" className={styles.stagePill} onClick={() => setEvRoomId(suggestRes.suggestedRoom!.id)}>
                        ✓ Đề xuất tối ưu: {suggestRes.suggestedRoom.name} ({suggestRes.suggestedRoom.capacity} chỗ)
                      </button>
                    )}
                    {suggestRes.alternativeRoom && (
                      <button type="button" className={styles.stagePill} onClick={() => setEvRoomId(suggestRes.alternativeRoom!.id)}>
                        ↻ Phòng thay thế: {suggestRes.alternativeRoom.name}
                      </button>
                    )}
                    {suggestRes.capacityWarning && (
                      <div style={{ fontSize: 11, color: "#f87171" }}>Cảnh báo: Phòng chọn nhỏ hơn số người tham gia.</div>
                    )}
                    {suggestRes.swapProposal && (
                      <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#fbbf24" }}>
                        <input type="checkbox" checked={proposeSwap} onChange={(e) => setProposeSwap(e.target.checked)} />
                        Đề xuất hoán đổi phòng {suggestRes.swapProposal.targetRoom.name} từ &quot;{suggestRes.swapProposal.smallEventTitle}&quot;
                      </label>
                    )}
                  </div>
                )}

                <div style={{ fontSize: 11, color: "#94a3b8" }}>Thành viên tham dự ({evAttendees.length}):</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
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

                <button type="submit" className={`${styles.iconBtn} ${styles.iconBtnPrimary}`} style={{ justifyContent: "center", padding: 10 }}>
                  Lưu lịch họp
                </button>
              </form>
            )}

            {sheet === "createRoom" && (
              <form className={styles.scrollBody} onSubmit={handleSaveRoom}>
                <input className={styles.simInput} placeholder="Tên phòng họp *" value={rName} onChange={(e) => setRName(e.target.value)} required />
                <input type="number" className={styles.simInput} placeholder="Sức chứa" value={rCap} onChange={(e) => setRCap(e.target.value)} />
                <button type="submit" className={`${styles.iconBtn} ${styles.iconBtnPrimary}`} style={{ justifyContent: "center", padding: 10 }}>
                  Lưu phòng họp
                </button>
              </form>
            )}

            {sheet === "icsSync" && (
              <div className={styles.scrollBody}>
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

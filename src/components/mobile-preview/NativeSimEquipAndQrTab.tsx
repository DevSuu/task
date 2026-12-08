"use client";

import { Camera, Clock, Cpu, Play, QrCode, RefreshCw } from "lucide-react";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fmtDateTime, simRequest } from "./api";
import styles from "./iphone-simulator.module.css";
import {
  SimApiTraceItem,
  SimBooking,
  SimConsumable,
  SimMachine,
  SimOrgUnit,
  SimTrainingRecord,
  SimUser,
} from "./types";

interface EquipResponse {
  currentUser?: SimUser;
  matchedMachine?: SimMachine | null;
  machines: SimMachine[];
  myBookings: SimBooking[];
  activeBookings?: SimBooking[];
  orgUnits?: SimOrgUnit[];
  trainingRecords?: SimTrainingRecord[];
  consumables?: SimConsumable[];
}

function dynamicStatusMeta(status: string): { label: string; color: string; category: string } {
  switch (status) {
    case "in_use":
      return { label: "Đang dùng", color: "#38bdf8", category: "in_use" };
    case "booked":
    case "reserved":
      return { label: "Đã đặt lịch", color: "#fbbf24", category: "in_use" };
    case "maintenance_pending":
    case "maintenance":
    case "offline":
      return { label: "Bảo trì", color: "#f87171", category: "maintenance" };
    default:
      return { label: "Sẵn sàng", color: "#34d399", category: "available" };
  }
}

export function NativeSimMachineDetail({
  machine,
  bookings,
  trainingRecords,
  consumables,
  token,
  onTrace,
  onChanged,
  onClose,
}: {
  machine: SimMachine;
  bookings: SimBooking[];
  trainingRecords: SimTrainingRecord[];
  consumables: SimConsumable[];
  token: string;
  onTrace: (t: SimApiTraceItem) => void;
  onChanged: () => void;
  onClose: () => void;
}) {
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | "book" | "waitlist" | "sos" | "checkout">(null);
  const [checkoutBookingId, setCheckoutBookingId] = useState<string | null>(null);

  const [bStart, setBStart] = useState(() => new Date(Date.now() + 300000).toISOString().slice(0, 16));
  const [bEnd, setBEnd] = useState(() => new Date(Date.now() + 7500000).toISOString().slice(0, 16));
  const [bNotes, setBNotes] = useState("");
  const [sosMsg, setSosMsg] = useState("");
  const [outNote, setOutNote] = useState("");
  const [outCons, setOutCons] = useState("");
  const [outIssue, setOutIssue] = useState(false);

  const activeBooking = bookings.find((b) => b.status === "active" || b.status === "scheduled");
  const stMeta = dynamicStatusMeta(machine.dynamicStatus);

  const hasTraining = trainingRecords.some((r) => {
    const match = r.machineId === machine.id || (r.machineType && r.machineType === machine.type);
    if (!match) return false;
    return !r.expiresAt || new Date(r.expiresAt).getTime() > Date.now();
  });

  const sortedSpecs = Object.entries(machine.specifications || {}).filter(
    ([k, v]) => k !== "imageUrl" && k !== "Ảnh minh họa" && Boolean(v)
  );

  return (
    <div className={styles.pushScreen}>
      <div className={styles.navHeader}>
        <button type="button" className={styles.iconBtn} onClick={onClose}>
          ‹ Quay lại
        </button>
        <strong style={{ fontSize: 14 }}>Hồ sơ Thiết bị</strong>
        <span className={styles.pill} style={{ background: `${stMeta.color}25`, color: stMeta.color }}>
          {stMeta.label}
        </span>
      </div>

      <div className={styles.scrollBody} style={{ paddingBottom: 24 }}>
        {(machine.imageUrl || machine.thumbUrl) && (
          <img
            src={machine.imageUrl || machine.thumbUrl || ""}
            alt={machine.name}
            style={{ width: "100%", height: 155, objectFit: "contain", borderRadius: 14, background: "#05070e" }}
          />
        )}

        <div className={styles.card}>
          <strong style={{ fontSize: 16 }}>{machine.name}</strong>
          <div style={{ fontSize: 12, color: "#38bdf8" }}>{machine.type} • {machine.location}</div>
          <div style={{ fontSize: 11, color: "#94a3b8" }}>
            Đơn vị: {machine.ownerUnitName || "—"} • KTV: {machine.leadTechnicianName || "—"}
          </div>
          <div style={{ fontSize: 11, color: "#94a3b8" }}>
            Giờ chạy: {machine.runtimeHours.toFixed(1)} / {machine.maintenanceThresholdHours}h (Đệm {machine.bufferMinutes}p)
          </div>
          {machine.quickStartUrl && (
            <a href={machine.quickStartUrl} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: "#38bdf8", fontWeight: 700 }}>
              📖 Mở hướng dẫn vận hành nhanh →
            </a>
          )}
        </div>

        {feedback && <div style={{ fontSize: 12, color: "#34d399", fontWeight: 700 }}>{feedback}</div>}
        {error && <div style={{ fontSize: 12, color: "#f87171", fontWeight: 700 }}>{error}</div>}

        {activeBooking && (
          <div className={styles.card} style={{ borderColor: "#38bdf8" }}>
            <strong style={{ fontSize: 13, color: "#38bdf8" }}>
              {activeBooking.status === "active" ? "Bạn đang vận hành ca máy này" : "Bạn đã đặt lịch máy này"}
            </strong>
            <div style={{ fontSize: 12, color: "#94a3b8" }}>
              {fmtDateTime(activeBooking.startsAt)} → {fmtDateTime(activeBooking.endsAt)}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              {activeBooking.status === "scheduled" && (
                <>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    style={{ flex: 1, minHeight: 42, justifyContent: "center", background: "#34d399", color: "#000", borderColor: "#34d399" }}
                    onClick={async () => {
                      try {
                        await simRequest(`/api/bookings/${activeBooking.id}/check-in`, { method: "POST", token, onTrace });
                        setFeedback("Đã nhận máy thành công!");
                        onChanged();
                      } catch (e) {
                        setError(e instanceof Error ? e.message : "Lỗi nhận máy");
                      }
                    }}
                  >
                    ▶ Nhận máy
                  </button>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    style={{ minHeight: 42, color: "#f87171" }}
                    onClick={async () => {
                      await simRequest(`/api/bookings/${activeBooking.id}/cancel`, { method: "POST", token, onTrace });
                      setFeedback("Đã hủy lịch.");
                      onChanged();
                    }}
                  >
                    Hủy lịch
                  </button>
                </>
              )}
              {activeBooking.status === "active" && (
                <>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    style={{ minHeight: 42, color: "#38bdf8" }}
                    onClick={async () => {
                      try {
                        const res = await simRequest<{ canExtend: boolean }>(`/api/bookings/${activeBooking.id}/extend`, {
                          method: "POST",
                          token,
                          body: { minutes: 30 },
                          onTrace,
                        });
                        setFeedback(res.canExtend ? "Đã gia hạn +30 phút." : "Không thể gia hạn vì vướng lịch sau.");
                        onChanged();
                      } catch (e) {
                        setError(e instanceof Error ? e.message : "Lỗi gia hạn");
                      }
                    }}
                  >
                    +30 phút
                  </button>
                  <button
                    type="button"
                    className={`${styles.iconBtn} ${styles.iconBtnPrimary}`}
                    style={{ flex: 1, minHeight: 42, justifyContent: "center" }}
                    onClick={() => {
                      setCheckoutBookingId(activeBooking.id);
                      setSheet("checkout");
                    }}
                  >
                    Trả máy
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className={`${styles.iconBtn} ${styles.iconBtnPrimary}`}
            style={{ flex: 1, justifyContent: "center", minHeight: 44 }}
            onClick={() => setSheet("book")}
          >
            Đặt lịch máy
          </button>
          <button type="button" className={styles.iconBtn} style={{ minHeight: 44, color: "#fbbf24" }} onClick={() => setSheet("waitlist")}>
            Hàng chờ
          </button>
          <button type="button" className={styles.iconBtn} style={{ minHeight: 44, color: "#f87171" }} onClick={() => setSheet("sos")}>
            Báo SOS
          </button>
        </div>

        <div className={styles.card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong style={{ fontSize: 13 }}>Tập huấn & Vật tư tiêu hao</strong>
            <span className={styles.pill} style={{ background: hasTraining ? "rgba(52,211,153,0.2)" : "rgba(251,191,36,0.2)", color: hasTraining ? "#34d399" : "#fbbf24" }}>
              {hasTraining ? "Đã tập huấn" : "Chưa chứng chỉ"}
            </span>
          </div>
          {consumables.length === 0 ? (
            <div style={{ fontSize: 12, color: "#94a3b8" }}>Không có vật tư tồn kho riêng.</div>
          ) : (
            consumables.map((c) => {
              const low = c.stockLevel <= c.lowStockThreshold;
              return (
                <div key={c.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                  <span>{c.name}</span>
                  <span style={{ color: low ? "#f87171" : "#34d399", fontWeight: 700 }}>
                    {c.stockLevel} {c.unit || ""}
                  </span>
                </div>
              );
            })
          )}
        </div>

        {sortedSpecs.length > 0 && (
          <div className={styles.card}>
            <strong style={{ fontSize: 13 }}>Thông số kỹ thuật</strong>
            {sortedSpecs.map(([k, v]) => (
              <div key={k} style={{ fontSize: 12 }}>
                <span style={{ color: "#38bdf8", fontWeight: 700 }}>{k}:</span> {v}
              </div>
            ))}
          </div>
        )}

        {machine.safetyProtocols.length > 0 && (
          <div className={styles.card}>
            <strong style={{ fontSize: 13, color: "#fbbf24" }}>Quy trình An toàn</strong>
            {machine.safetyProtocols.map((p, idx) => (
              <div key={idx} style={{ fontSize: 12, color: "#cbd5e1" }}>
                {idx + 1}. {p}
              </div>
            ))}
          </div>
        )}
      </div>

      {sheet && (
        <div className={styles.sheetOverlay} onClick={() => setSheet(null)}>
          <div className={styles.sheetPanel} onClick={(e) => e.stopPropagation()}>
            <div className={styles.navHeader}>
              <strong style={{ fontSize: 14 }}>
                {sheet === "book" ? "Đặt lịch sử dụng máy" : sheet === "waitlist" ? "Vào hàng chờ" : sheet === "checkout" ? "Trả máy" : "Gửi cảnh báo SOS"}
              </strong>
              <button type="button" className={styles.iconBtn} onClick={() => setSheet(null)}>Đóng</button>
            </div>

            {sheet === "book" && (
              <form
                className={styles.scrollBody}
                style={{ paddingBottom: 20 }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await simRequest("/api/bookings", {
                      method: "POST",
                      token,
                      body: {
                        machineId: machine.id,
                        startsAt: new Date(bStart).toISOString(),
                        endsAt: new Date(bEnd).toISOString(),
                        experimentNotes: bNotes.trim(),
                        consumablesConfirmed: true,
                        trainingAcknowledged: true,
                        notificationAcknowledged: true,
                      },
                      onTrace,
                    });
                    setBNotes("");
                    setSheet(null);
                    setFeedback("Đã đặt lịch dùng máy!");
                    onChanged();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Lỗi đặt lịch");
                  }
                }}
              >
                <input type="datetime-local" className={styles.simInput} value={bStart} onChange={(e) => setBStart(e.target.value)} />
                <input type="datetime-local" className={styles.simInput} value={bEnd} onChange={(e) => setBEnd(e.target.value)} />
                <textarea className={styles.simInput} rows={3} placeholder="Mục đích / bài thí nghiệm *" value={bNotes} onChange={(e) => setBNotes(e.target.value)} required />
                <button type="submit" className={`${styles.iconBtn} ${styles.iconBtnPrimary}`} style={{ justifyContent: "center", minHeight: 44 }}>
                  Xác nhận đặt lịch
                </button>
              </form>
            )}

            {sheet === "waitlist" && (
              <form
                className={styles.scrollBody}
                style={{ paddingBottom: 20 }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  await simRequest("/api/waitlist", {
                    method: "POST",
                    token,
                    body: { machineId: machine.id, desiredStartsAt: new Date(bStart).toISOString(), desiredEndsAt: new Date(bEnd).toISOString() },
                    onTrace,
                  });
                  setSheet(null);
                  setFeedback("Đã đăng ký hàng chờ.");
                }}
              >
                <input type="datetime-local" className={styles.simInput} value={bStart} onChange={(e) => setBStart(e.target.value)} />
                <input type="datetime-local" className={styles.simInput} value={bEnd} onChange={(e) => setBEnd(e.target.value)} />
                <button type="submit" className={`${styles.iconBtn} ${styles.iconBtnPrimary}`} style={{ justifyContent: "center", minHeight: 44 }}>
                  Đăng ký hàng chờ
                </button>
              </form>
            )}

            {sheet === "checkout" && checkoutBookingId && (
              <form
                className={styles.scrollBody}
                style={{ paddingBottom: 20 }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  await simRequest(`/api/bookings/${checkoutBookingId}/check-out`, {
                    method: "POST",
                    token,
                    body: { publicNote: outNote, consumablesUsed: outCons, issueReported: outIssue },
                    onTrace,
                  });
                  setSheet(null);
                  setFeedback("Đã trả máy thành công.");
                  onChanged();
                }}
              >
                <textarea className={styles.simInput} rows={2} placeholder="Ghi chú bàn giao sau ca..." value={outNote} onChange={(e) => setOutNote(e.target.value)} />
                <input className={styles.simInput} placeholder="Vật tư đã dùng..." value={outCons} onChange={(e) => setOutCons(e.target.value)} />
                <label style={{ display: "flex", gap: 8, fontSize: 13 }}>
                  <input type="checkbox" checked={outIssue} onChange={(e) => setOutIssue(e.target.checked)} /> Báo sự cố bất thường
                </label>
                <button type="submit" className={`${styles.iconBtn} ${styles.iconBtnPrimary}`} style={{ justifyContent: "center", minHeight: 44 }}>
                  Xác nhận trả máy
                </button>
              </form>
            )}

            {sheet === "sos" && (
              <form
                className={styles.scrollBody}
                style={{ paddingBottom: 20 }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  await simRequest("/api/incidents", {
                    method: "POST",
                    token,
                    body: { machineId: machine.id, bookingId: activeBooking?.id, message: sosMsg },
                    onTrace,
                  });
                  setSosMsg("");
                  setSheet(null);
                  setFeedback("Đã gửi cảnh báo SOS.");
                }}
              >
                <textarea className={styles.simInput} rows={3} placeholder="Mô tả sự cố khẩn cấp *" value={sosMsg} onChange={(e) => setSosMsg(e.target.value)} required />
                <button type="submit" className={styles.iconBtn} style={{ background: "#f87171", borderColor: "#f87171", color: "#fff", justifyContent: "center", minHeight: 44 }}>
                  Gửi SOS ngay
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function NativeSimQrTab({ token, onTrace }: { token: string; onTrace: (t: SimApiTraceItem) => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [camActive, setCamActive] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const [qrInput, setQrInput] = useState("");
  const [machines, setMachines] = useState<SimMachine[]>([]);
  const [myBookings, setMyBookings] = useState<SimBooking[]>([]);
  const [trainingRecords, setTrainingRecords] = useState<SimTrainingRecord[]>([]);
  const [consumables, setConsumables] = useState<SimConsumable[]>([]);
  const [matched, setMatched] = useState<SimMachine | null>(null);

  const loadBase = useCallback(async () => {
    const res = await simRequest<EquipResponse>("/api/mobile/equipment", { token, onTrace });
    setMachines(res.machines || []);
    setMyBookings(res.myBookings || []);
    setTrainingRecords(res.trainingRecords || []);
    setConsumables(res.consumables || []);
  }, [token, onTrace]);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  useEffect(() => {
    return () => {
      const stream = videoRef.current?.srcObject as MediaStream | null;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const lookupQr = async (rawToken: string) => {
    const cleaned = rawToken.trim().split("/").pop()?.split("?").pop()?.replace("token=", "") || rawToken.trim();
    if (!cleaned) return;
    setCamError(null);
    try {
      const res = await simRequest<EquipResponse>(`/api/mobile/equipment?qrToken=${encodeURIComponent(cleaned)}`, { token, onTrace });
      if (res.matchedMachine) {
        setMatched(res.matchedMachine);
        setMyBookings(res.myBookings || []);
        setTrainingRecords(res.trainingRecords || []);
        setConsumables(res.consumables || []);
      } else {
        setCamError(`Không tìm thấy thiết bị với mã QR: ${cleaned}`);
      }
    } catch (e) {
      setCamError(e instanceof Error ? e.message : "Lỗi tra cứu QR");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", position: "relative" }}>
      <div className={styles.navHeader}>
        <h3 className={styles.navTitle}>Quét QR Thiết bị</h3>
        <button
          type="button"
          className={`${styles.iconBtn} ${camActive ? "" : styles.iconBtnPrimary}`}
          onClick={async () => {
            if (camActive) {
              const stream = videoRef.current?.srcObject as MediaStream | null;
              stream?.getTracks().forEach((t) => t.stop());
              setCamActive(false);
              return;
            }
            try {
              const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
              if (videoRef.current) videoRef.current.srcObject = stream;
              setCamActive(true);
              setCamError(null);
            } catch {
              setCamError("Trình duyệt không bật được Webcam — hãy chạm máy thử nghiệm bên dưới.");
            }
          }}
        >
          <Camera size={14} />
          <span>{camActive ? "Tắt Camera" : "Bật Camera"}</span>
        </button>
      </div>

      <div className={styles.scrollBody} style={{ paddingBottom: 24 }}>
        <div
          style={{
            height: 195,
            borderRadius: 18,
            background: "radial-gradient(circle at center, #0f172a, #05070e)",
            border: "2px dashed rgba(56,189,248,0.5)",
            overflow: "hidden",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            position: "relative",
          }}
        >
          <video ref={videoRef} autoPlay playsInline muted style={{ width: "100%", height: "100%", objectFit: "cover", display: camActive ? "block" : "none" }} />
          {!camActive && (
            <div style={{ textAlign: "center", color: "#94a3b8", fontSize: 12, padding: 16, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
              <QrCode size={42} color="#f97316" />
              <span>Đưa khung ngắm vào tem QR trên máy để nhận / trả máy tức thì</span>
            </div>
          )}
        </div>

        <div className={styles.card}>
          <strong style={{ fontSize: 13 }}>Nhập mã QR thủ công</strong>
          <div style={{ display: "flex", gap: 6 }}>
            <input className={styles.simInput} placeholder="Dán mã QR hoặc đường dẫn..." value={qrInput} onChange={(e) => setQrInput(e.target.value)} />
            <button type="button" className={`${styles.iconBtn} ${styles.iconBtnPrimary}`} onClick={() => void lookupQr(qrInput)}>
              Quét
            </button>
          </div>
          {camError && <div style={{ fontSize: 12, color: "#f87171" }}>{camError}</div>}
        </div>

        <div className={styles.card}>
          <strong style={{ fontSize: 13 }}>Chạm nhanh máy Lab ({machines.length})</strong>
          {machines.slice(0, 6).map((m) => {
            const st = dynamicStatusMeta(m.dynamicStatus);
            return (
              <button
                key={m.id}
                type="button"
                className={styles.iconBtn}
                style={{ justifyContent: "space-between", width: "100%", minHeight: 42, padding: "8px 10px" }}
                onClick={() => void lookupQr(m.qrToken)}
              >
                <span style={{ textAlign: "left" }}>{m.name}</span>
                <span className={styles.pill} style={{ background: `${st.color}22`, color: st.color }}>{st.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {matched && (
        <NativeSimMachineDetail
          machine={matched}
          bookings={myBookings.filter((b) => b.machineId === matched.id)}
          trainingRecords={trainingRecords}
          consumables={consumables.filter((c) => c.machineId === matched.id)}
          token={token}
          onTrace={onTrace}
          onChanged={() => void loadBase()}
          onClose={() => setMatched(null)}
        />
      )}
    </div>
  );
}

export function NativeSimEquipmentTab({ token, onTrace }: { token: string; onTrace: (t: SimApiTraceItem) => void }) {
  const [subTab, setSubTab] = useState<"machines" | "calendar" | "mine">("machines");
  const [statusFilter, setStatusFilter] = useState("all");
  const [orgFilter, setOrgFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<EquipResponse | null>(null);
  const [selectedMachine, setSelectedMachine] = useState<SimMachine | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const res = await simRequest<EquipResponse>("/api/mobile/equipment", { token, onTrace });
    setData(res);
  }, [token, onTrace]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const liveBooking = useMemo(() => {
    return (data?.myBookings || []).find((b) => b.status === "active" || b.status === "scheduled") || null;
  }, [data]);

  const liveBookingMachine = useMemo(() => {
    if (!liveBooking) return null;
    return (data?.machines || []).find((m) => m.id === liveBooking.machineId) || null;
  }, [data, liveBooking]);

  const filteredMachines = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.machines || []).filter((m) => {
      const cat = dynamicStatusMeta(m.dynamicStatus).category;
      if (statusFilter !== "all" && cat !== statusFilter) return false;
      if (orgFilter !== "ALL" && m.ownerLevel3UnitId !== orgFilter) return false;
      if (!q) return true;
      return m.name.toLowerCase().includes(q) || m.type.toLowerCase().includes(q) || m.location.toLowerCase().includes(q);
    });
  }, [data, statusFilter, orgFilter, search]);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", position: "relative" }}>
      <div className={styles.navHeader}>
        <h3 className={styles.navTitle}>Thiết bị & Lab</h3>
        <button type="button" className={styles.iconCircleBtn} onClick={() => void loadAll()} title="Làm mới">
          <RefreshCw size={15} />
        </button>
      </div>

      <div className={styles.segmentedBar}>
        <button type="button" className={`${styles.segBtn} ${subTab === "machines" ? styles.segBtnActive : ""}`} onClick={() => setSubTab("machines")}>
          Máy ({data?.machines.length || 0})
        </button>
        <button type="button" className={`${styles.segBtn} ${subTab === "calendar" ? styles.segBtnActive : ""}`} onClick={() => setSubTab("calendar")}>
          Lịch máy ({data?.activeBookings?.length || 0})
        </button>
        <button type="button" className={`${styles.segBtn} ${subTab === "mine" ? styles.segBtnActive : ""}`} onClick={() => setSubTab("mine")}>
          Của tôi ({data?.myBookings.length || 0})
        </button>
      </div>

      {subTab === "machines" && (
        <>
          <div className={styles.chipRow}>
            {[
              ["all", "Tất cả"],
              ["available", "Sẵn sàng"],
              ["in_use", "Đang dùng"],
              ["maintenance", "Bảo trì"],
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                className={`${styles.stagePill} ${statusFilter === k ? styles.stagePillActive : ""}`}
                onClick={() => setStatusFilter(k)}
              >
                {lbl}
              </button>
            ))}
          </div>
          <div className={styles.searchBar}>
            <input className={styles.simInput} placeholder="Tìm tên máy, loại, phòng lab..." value={search} onChange={(e) => setSearch(e.target.value)} />
            {(data?.orgUnits || []).length > 0 && (
              <select
                className={styles.simInput}
                style={{ width: 130, flexShrink: 0 }}
                value={orgFilter}
                onChange={(e) => setOrgFilter(e.target.value)}
              >
                <option value="ALL">Mọi đơn vị</option>
                {(data?.orgUnits || []).map((org) => (
                  <option key={org.id} value={org.id}>{org.name}</option>
                ))}
              </select>
            )}
          </div>
        </>
      )}

      {bannerMsg && <div style={{ padding: "4px 12px", fontSize: 12, color: "#34d399", fontWeight: 700 }}>{bannerMsg}</div>}

      <div className={styles.scrollBody} style={{ paddingBottom: 24 }}>
        {/* Pinned Live Ca Máy Banner */}
        {subTab === "machines" && liveBooking && liveBookingMachine && (
          <div className={styles.card} style={{ borderColor: "#38bdf8", background: "rgba(56,189,248,0.09)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 12, color: "#38bdf8" }}>
                {liveBooking.status === "active" ? "⚡ Ca máy đang chạy" : "🕒 Lịch đặt sắp tới"}
              </strong>
              <span style={{ fontSize: 11, color: "#cbd5e1" }}>{fmtDateTime(liveBooking.startsAt)}</span>
            </div>
            <strong style={{ fontSize: 14 }}>{liveBookingMachine.name}</strong>
            <div style={{ display: "flex", gap: 6 }}>
              {liveBooking.status === "scheduled" ? (
                <button
                  type="button"
                  className={styles.iconBtn}
                  style={{ flex: 1, justifyContent: "center", background: "#34d399", color: "#000", borderColor: "#34d399" }}
                  onClick={async () => {
                    await simRequest(`/api/bookings/${liveBooking.id}/check-in`, { method: "POST", token, onTrace });
                    setBannerMsg("Đã nhận máy thành công!");
                    await loadAll();
                  }}
                >
                  <Play size={13} />
                  <span>Nhận máy ngay</span>
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.iconBtn}
                  style={{ color: "#38bdf8" }}
                  onClick={async () => {
                    await simRequest(`/api/bookings/${liveBooking.id}/extend`, { method: "POST", token, body: { minutes: 30 }, onTrace });
                    setBannerMsg("Đã gia hạn +30 phút.");
                    await loadAll();
                  }}
                >
                  <Clock size={13} />
                  <span>+30p</span>
                </button>
              )}
              <button type="button" className={styles.iconBtn} style={{ flex: 1, justifyContent: "center" }} onClick={() => setSelectedMachine(liveBookingMachine)}>
                Mở điều khiển →
              </button>
            </div>
          </div>
        )}

        {subTab === "machines" &&
          filteredMachines.map((m) => {
            const st = dynamicStatusMeta(m.dynamicStatus);
            return (
              <button
                key={m.id}
                type="button"
                className={`${styles.card} ${styles.cardInteractive}`}
                onClick={() => setSelectedMachine(m)}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Cpu size={18} color={st.color} />
                    <strong style={{ fontSize: 14 }}>{m.name}</strong>
                  </div>
                  <span className={styles.pill} style={{ background: `${st.color}25`, color: st.color }}>
                    {st.label}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: "#38bdf8" }}>
                  {m.type} • {m.location}
                </div>
                <div style={{ fontSize: 11, color: "#94a3b8" }}>
                  {m.ownerUnitName || "Lab UTT"} • Đệm {m.bufferMinutes}p
                </div>
              </button>
            );
          })}

        {subTab === "calendar" &&
          (data?.activeBookings || []).map((b) => {
            const m = data?.machines.find((x) => x.id === b.machineId);
            return (
              <div key={b.id} className={styles.card}>
                <strong style={{ fontSize: 14 }}>{m?.name || b.machineId}</strong>
                <div style={{ fontSize: 12, color: "#38bdf8" }}>
                  {fmtDateTime(b.startsAt)} → {fmtDateTime(b.endsAt)}
                </div>
                <span className={styles.pill} style={{ alignSelf: "flex-start", background: "rgba(56,189,248,0.2)", color: "#38bdf8" }}>
                  {b.status}
                </span>
              </div>
            );
          })}

        {subTab === "mine" &&
          (data?.myBookings || []).map((b) => {
            const m = data?.machines.find((x) => x.id === b.machineId);
            return (
              <button
                key={b.id}
                type="button"
                className={`${styles.card} ${styles.cardInteractive}`}
                onClick={() => m && setSelectedMachine(m)}
              >
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <strong style={{ fontSize: 14 }}>{m?.name || b.machineId}</strong>
                  <span className={styles.pill} style={{ background: "rgba(249,115,22,0.2)", color: "#f97316" }}>{b.status}</span>
                </div>
                <div style={{ fontSize: 12, color: "#38bdf8" }}>
                  {fmtDateTime(b.startsAt)} → {fmtDateTime(b.endsAt)}
                </div>
                {b.experimentNotes && <div style={{ fontSize: 12, color: "#94a3b8" }}>{b.experimentNotes}</div>}
              </button>
            );
          })}
      </div>

      {selectedMachine && data && (
        <NativeSimMachineDetail
          machine={selectedMachine}
          bookings={data.myBookings.filter((b) => b.machineId === selectedMachine.id)}
          trainingRecords={data.trainingRecords || []}
          consumables={(data.consumables || []).filter((c) => c.machineId === selectedMachine.id)}
          token={token}
          onTrace={onTrace}
          onChanged={() => void loadAll()}
          onClose={() => setSelectedMachine(null)}
        />
      )}
    </div>
  );
}

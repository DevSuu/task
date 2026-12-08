"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle,
  ChevronLeft,
  Cpu,
  LogIn,
  LogOut as LogOutIcon,
  MapPin,
  QrCode,
  Search,
  Wrench,
  XCircle,
} from "lucide-react";
import styles from "./iphone-simulator.module.css";
import { extractQrToken, formatShortDateTime, mobileRequest, type ApiTrace } from "./api";
import type { BookingItem, EquipmentPayload, MachineItem } from "./types";

interface EquipmentSharedProps {
  mode: "qr" | "equipment";
  token: string;
  onTrace: (trace: ApiTrace) => void;
  onUnauthorized: () => void;
  onToast: (msg: string, tone?: "success" | "error") => void;
}

const MACHINE_STATUS_STYLE: Record<string, { label: string; bg: string; color: string }> = {
  available: { label: "Sẵn sàng", bg: "rgba(52, 211, 153, 0.16)", color: "#34D399" },
  in_use: { label: "Đang sử dụng", bg: "rgba(251, 191, 36, 0.16)", color: "#FBBF24" },
  maintenance: { label: "Bảo trì", bg: "rgba(248, 113, 113, 0.16)", color: "#F87171" },
};

function getStatusBadge(status?: string) {
  const key = (status || "available").toLowerCase();
  return MACHINE_STATUS_STYLE[key] ?? {
    label: status || "Sẵn sàng",
    bg: "rgba(56,189,248,0.16)",
    color: "#38BDF8",
  };
}

export function SimEquipmentAndQrTab({
  mode,
  token,
  onTrace,
  onUnauthorized,
  onToast,
}: EquipmentSharedProps) {
  const [payload, setPayload] = useState<EquipmentPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedMachine, setSelectedMachine] = useState<MachineItem | null>(null);

  // Equipment directory filters
  const [subTab, setSubTab] = useState<"machines" | "myBookings">("machines");
  const [search, setSearch] = useState("");
  const [orgFilter, setOrgFilter] = useState("ALL");

  // QR Scanner controls
  const [manualQr, setManualQr] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Machine Action Sheets
  const [showBookSheet, setShowBookSheet] = useState(false);
  const [bookStart, setBookStart] = useState(() => {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [bookEnd, setBookEnd] = useState(() => {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() + 2);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [experimentNotes, setExperimentNotes] = useState("");
  const [consumablesConfirmed, setConsumablesConfirmed] = useState(true);
  const [trainingAcknowledged, setTrainingAcknowledged] = useState(true);

  const [checkoutBooking, setCheckoutBooking] = useState<BookingItem | null>(null);
  const [publicNote, setPublicNote] = useState("");
  const [consumablesUsed, setConsumablesUsed] = useState("");
  const [issueReported, setIssueReported] = useState("");

  const [incidentBookingId, setIncidentBookingId] = useState<string | undefined>(undefined);
  const [showIncidentSheet, setShowIncidentSheet] = useState(false);
  const [incidentMsg, setIncidentMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadEquipment = useCallback(
    async (qrToken?: string) => {
      setLoading(true);
      try {
        const path = qrToken
          ? `/api/mobile/equipment?qrToken=${encodeURIComponent(qrToken)}`
          : "/api/mobile/equipment";
        const data = await mobileRequest<EquipmentPayload>(path, {
          token,
          onTrace,
          onUnauthorized,
        });
        setPayload(data);
        if (qrToken) {
          if (data.matchedMachine) {
            setSelectedMachine(data.matchedMachine);
            onToast(`Đã quét: ${data.matchedMachine.name}`, "success");
          } else {
            onToast(`Không tìm thấy thiết bị với mã QR "${qrToken}"`, "error");
          }
        }
      } catch (err) {
        onToast(err instanceof Error ? err.message : "Không tải được dữ liệu thiết bị", "error");
      } finally {
        setLoading(false);
      }
    },
    [token, onTrace, onUnauthorized, onToast],
  );

  useEffect(() => {
    void loadEquipment();
  }, [loadEquipment]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const startCamera = async () => {
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Trình duyệt không hỗ trợ webcam. Hãy dùng giả lập quét nhanh bên dưới.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setCameraError("Không truy cập được webcam PC. Dùng nút chọn máy bên dưới để giả lập quét QR.");
    }
  };

  useEffect(() => {
    if (!cameraActive || !videoRef.current) return;
    const Detector = (window as unknown as { BarcodeDetector?: new (opts: { formats: string[] }) => { detect: (el: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>> } }).BarcodeDetector;
    if (!Detector) return;
    const detector = new Detector({ formats: ["qr_code"] });
    const timer = window.setInterval(async () => {
      if (!videoRef.current || videoRef.current.readyState < 2) return;
      try {
        const codes = await detector.detect(videoRef.current);
        const raw = codes[0]?.rawValue;
        if (raw) {
          stopCamera();
          const parsed = extractQrToken(raw);
          if (parsed) await loadEquipment(parsed);
        }
      } catch {
        // Ignore transient frame errors
      }
    }, 650);
    return () => window.clearInterval(timer);
  }, [cameraActive, stopCamera, loadEquipment]);

  const handleBookMachine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMachine) return;
    setSubmitting(true);
    try {
      await mobileRequest("/api/bookings", {
        method: "POST",
        token,
        body: {
          machineId: selectedMachine.id,
          startsAt: new Date(bookStart).toISOString(),
          endsAt: new Date(bookEnd).toISOString(),
          experimentNotes: experimentNotes.trim() || undefined,
          consumablesConfirmed,
          trainingAcknowledged,
          notificationAcknowledged: true,
        },
        onTrace,
        onUnauthorized,
      });
      setShowBookSheet(false);
      setExperimentNotes("");
      onToast("Đặt lịch thiết bị thành công", "success");
      await loadEquipment(selectedMachine.qrToken);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Đặt lịch thất bại", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckIn = async (bookingId: string) => {
    try {
      await mobileRequest(`/api/bookings/${bookingId}/check-in`, {
        method: "POST",
        token,
        onTrace,
        onUnauthorized,
      });
      onToast("Check-in sử dụng máy thành công!", "success");
      await loadEquipment(selectedMachine?.qrToken);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Check-in thất bại", "error");
    }
  };

  const handleCancelBooking = async (bookingId: string) => {
    try {
      await mobileRequest(`/api/bookings/${bookingId}/cancel`, {
        method: "POST",
        token,
        onTrace,
        onUnauthorized,
      });
      onToast("Đã hủy lịch đặt máy", "success");
      await loadEquipment(selectedMachine?.qrToken);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Không hủy được lịch", "error");
    }
  };

  const handleCheckOutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutBooking) return;
    setSubmitting(true);
    try {
      await mobileRequest(`/api/bookings/${checkoutBooking.id}/check-out`, {
        method: "POST",
        token,
        body: {
          publicNote: publicNote.trim() || undefined,
          consumablesUsed: consumablesUsed.trim() || undefined,
          issueReported: issueReported.trim() || undefined,
        },
        onTrace,
        onUnauthorized,
      });
      setCheckoutBooking(null);
      setPublicNote("");
      setConsumablesUsed("");
      setIssueReported("");
      onToast("Check-out trả máy hoàn tất!", "success");
      await loadEquipment(selectedMachine?.qrToken);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Check-out thất bại", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleIncidentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMachine || !incidentMsg.trim()) return;
    setSubmitting(true);
    try {
      await mobileRequest("/api/incidents", {
        method: "POST",
        token,
        body: {
          machineId: selectedMachine.id,
          bookingId: incidentBookingId,
          message: incidentMsg.trim(),
        },
        onTrace,
        onUnauthorized,
      });
      setShowIncidentSheet(false);
      setIncidentMsg("");
      onToast("Đã gửi cảnh báo sự cố SOS!", "success");
      await loadEquipment(selectedMachine.qrToken);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Gửi báo cáo thất bại", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const filteredMachines = useMemo(() => {
    const list = payload?.machines ?? [];
    return list.filter((m) => {
      if (orgFilter !== "ALL" && m.orgUnit?.id !== orgFilter && m.orgUnitId !== orgFilter) {
        return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          m.name.toLowerCase().includes(q) ||
          (m.code || "").toLowerCase().includes(q) ||
          (m.location || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [payload, orgFilter, search]);

  if (selectedMachine) {
    const badge = getStatusBadge(selectedMachine.status);
    const machineActiveBookings = (payload?.activeBookings ?? []).filter(
      (b) => b.machineId === selectedMachine.id,
    );
    const machineMyBookings = (payload?.myBookings ?? []).filter(
      (b) => b.machineId === selectedMachine.id,
    );

    return (
      <>
        <div className={styles.navHeader}>
          <button
            type="button"
            className={styles.navBackBtn}
            onClick={() => setSelectedMachine(null)}
          >
            <ChevronLeft size={18} /> {mode === "qr" ? "Quét QR" : "Thiết bị"}
          </button>
          <span style={{ fontSize: 12, fontWeight: 700, color: "#94a3b8" }}>
            QR: {selectedMachine.qrToken}
          </span>
        </div>

        <div className={styles.viewport}>
          <div className={styles.card}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
              <span className={styles.pill} style={{ background: badge.bg, color: badge.color }}>
                {badge.label}
              </span>
              {selectedMachine.code && (
                <span style={{ fontSize: 11.5, color: "#94a3b8", fontWeight: 700 }}>
                  #{selectedMachine.code}
                </span>
              )}
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, color: "#fff" }}>{selectedMachine.name}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 8, fontSize: 12.5, color: "#cbd5e1" }}>
              {selectedMachine.location && (
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <MapPin size={13} color="#38BDF8" /> {selectedMachine.location}
                </div>
              )}
              {selectedMachine.orgUnit?.name && (
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Cpu size={13} color="#34D399" /> {selectedMachine.orgUnit.name}
                </div>
              )}
            </div>
            {selectedMachine.description && (
              <div style={{ fontSize: 12.5, color: "#94a3b8", marginTop: 8, lineHeight: 1.5 }}>
                {selectedMachine.description}
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12 }}>
              <button type="button" className={styles.primaryBtn} onClick={() => setShowBookSheet(true)}>
                Đặt lịch sử dụng
              </button>
              <button
                type="button"
                className={styles.secondaryBtn}
                style={{ borderColor: "rgba(248,113,113,0.4)", color: "#F87171" }}
                onClick={() => {
                  setIncidentBookingId(machineMyBookings[0]?.id);
                  setShowIncidentSheet(true);
                }}
              >
                <AlertTriangle size={14} /> Báo sự cố SOS
              </button>
            </div>
          </div>

          <div className={styles.card}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
              Lịch của tôi trên máy này ({machineMyBookings.length})
            </div>
            {machineMyBookings.length === 0 ? (
              <div style={{ fontSize: 12.5, color: "#94a3b8" }}>
                Bạn chưa có ca sử dụng nào cho thiết bị này.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {machineMyBookings.map((b) => {
                  const st = b.status.toLowerCase();
                  return (
                    <div key={b.id} className={styles.cardElevated} style={{ padding: 11 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, marginBottom: 4 }}>
                        <span style={{ color: "#38BDF8", fontWeight: 700 }}>
                          {formatShortDateTime(b.startsAt)} → {formatShortDateTime(b.endsAt)}
                        </span>
                        <span style={{ color: "#fb923c", fontWeight: 700 }}>{b.status}</span>
                      </div>
                      {b.experimentNotes && (
                        <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 7 }}>
                          {b.experimentNotes}
                        </div>
                      )}
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {(st === "scheduled" || st === "pending" || st === "approved" || st === "confirmed") && (
                          <>
                            <button
                              type="button"
                              className={styles.navActionBtn}
                              onClick={() => void handleCheckIn(b.id)}
                            >
                              <LogIn size={13} /> Check-in
                            </button>
                            <button
                              type="button"
                              className={styles.secondaryBtn}
                              style={{ width: "auto", padding: "5px 10px", fontSize: 12 }}
                              onClick={() => void handleCancelBooking(b.id)}
                            >
                              <XCircle size={13} /> Hủy
                            </button>
                          </>
                        )}
                        {(st === "checked_in" || st === "in_use" || st === "active") && (
                          <button
                            type="button"
                            className={styles.navActionBtn}
                            onClick={() => setCheckoutBooking(b)}
                          >
                            <LogOutIcon size={13} /> Check-out
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {machineActiveBookings.length > 0 && (
            <div className={styles.card}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
                Lịch đang hoạt động ({machineActiveBookings.length})
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {machineActiveBookings.map((b) => (
                  <div key={b.id} style={{ fontSize: 12, color: "#cbd5e1", background: "#20273f", padding: "7px 9px", borderRadius: 10 }}>
                    <div style={{ fontWeight: 700, color: "#fff" }}>
                      {b.user?.name || b.user?.email || "Thành viên"}
                    </div>
                    <div style={{ color: "#94a3b8" }}>
                      {formatShortDateTime(b.startsAt)} – {formatShortDateTime(b.endsAt)} • {b.status}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {showBookSheet && (
          <div className={styles.sheetOverlay} onClick={() => setShowBookSheet(false)}>
            <div className={styles.sheetBody} onClick={(e) => e.stopPropagation()}>
              <div className={styles.sheetHandle} />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 15.5, fontWeight: 800 }}>Đặt lịch máy</span>
                <button type="button" className={styles.navBackBtn} onClick={() => setShowBookSheet(false)}>
                  Đóng
                </button>
              </div>
              <form onSubmit={handleBookMachine} style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                <label style={{ fontSize: 12, color: "#94a3b8" }}>Bắt đầu</label>
                <input
                  type="datetime-local"
                  className={styles.input}
                  value={bookStart}
                  onChange={(e) => setBookStart(e.target.value)}
                  required
                />
                <label style={{ fontSize: 12, color: "#94a3b8" }}>Kết thúc</label>
                <input
                  type="datetime-local"
                  className={styles.input}
                  value={bookEnd}
                  onChange={(e) => setBookEnd(e.target.value)}
                  required
                />
                <textarea
                  className={styles.input}
                  placeholder="Nội dung thí nghiệm / ghi chú vận hành..."
                  rows={2}
                  value={experimentNotes}
                  onChange={(e) => setExperimentNotes(e.target.value)}
                />
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "#cbd5e1" }}>
                  <input
                    type="checkbox"
                    checked={consumablesConfirmed}
                    onChange={(e) => setConsumablesConfirmed(e.target.checked)}
                  />
                  Xác nhận đã kiểm tra vật tư tiêu hao
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "#cbd5e1" }}>
                  <input
                    type="checkbox"
                    checked={trainingAcknowledged}
                    onChange={(e) => setTrainingAcknowledged(e.target.checked)}
                  />
                  Đã nắm quy trình an toàn vận hành
                </label>
                <button type="submit" className={styles.primaryBtn} disabled={submitting}>
                  {submitting ? "Đang gửi..." : "Xác nhận đặt lịch"}
                </button>
              </form>
            </div>
          </div>
        )}

        {checkoutBooking && (
          <div className={styles.sheetOverlay} onClick={() => setCheckoutBooking(null)}>
            <div className={styles.sheetBody} onClick={(e) => e.stopPropagation()}>
              <div className={styles.sheetHandle} />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 15.5, fontWeight: 800 }}>Check-out bàn giao thiết bị</span>
                <button type="button" className={styles.navBackBtn} onClick={() => setCheckoutBooking(null)}>
                  Đóng
                </button>
              </div>
              <form onSubmit={handleCheckOutSubmit} style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                <textarea
                  className={styles.input}
                  placeholder="Ghi chú sau ca chạy máy..."
                  rows={2}
                  value={publicNote}
                  onChange={(e) => setPublicNote(e.target.value)}
                />
                <input
                  className={styles.input}
                  placeholder="Vật tư đã sử dụng (nếu có)"
                  value={consumablesUsed}
                  onChange={(e) => setConsumablesUsed(e.target.value)}
                />
                <input
                  className={styles.input}
                  placeholder="Sự cố phát hiện (bỏ trống nếu bình thường)"
                  value={issueReported}
                  onChange={(e) => setIssueReported(e.target.value)}
                />
                <button type="submit" className={styles.primaryBtn} disabled={submitting}>
                  {submitting ? "Đang check-out..." : "Hoàn tất Check-out"}
                </button>
              </form>
            </div>
          </div>
        )}

        {showIncidentSheet && (
          <div className={styles.sheetOverlay} onClick={() => setShowIncidentSheet(false)}>
            <div className={styles.sheetBody} onClick={(e) => e.stopPropagation()}>
              <div className={styles.sheetHandle} />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 15.5, fontWeight: 800, color: "#F87171" }}>Báo sự cố khẩn cấp</span>
                <button type="button" className={styles.navBackBtn} onClick={() => setShowIncidentSheet(false)}>
                  Đóng
                </button>
              </div>
              <form onSubmit={handleIncidentSubmit} style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                <textarea
                  className={styles.input}
                  placeholder="Mô tả chi tiết lỗi thiết bị / cảnh báo an toàn..."
                  rows={4}
                  value={incidentMsg}
                  onChange={(e) => setIncidentMsg(e.target.value)}
                  required
                />
                <button
                  type="submit"
                  className={styles.primaryBtn}
                  style={{ background: "linear-gradient(135deg, #ef4444, #dc2626)" }}
                  disabled={submitting}
                >
                  {submitting ? "Đang gửi SOS..." : "Gửi báo cáo sự cố"}
                </button>
              </form>
            </div>
          </div>
        )}
      </>
    );
  }

  if (mode === "qr") {
    const sampleMachines = payload?.machines ?? [];
    return (
      <>
        <div className={styles.navHeader}>
          <div className={styles.navTitle}>Quét QR thiết bị</div>
        </div>

        <div className={styles.viewport}>
          <div
            className={styles.card}
            style={{
              position: "relative",
              minHeight: 220,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              overflow: "hidden",
              background: "#050711",
            }}
          >
            {cameraActive ? (
              <>
                <video
                  ref={videoRef}
                  muted
                  playsInline
                  style={{ width: "100%", height: 220, objectFit: "cover", borderRadius: 12 }}
                />
                <button
                  type="button"
                  onClick={stopCamera}
                  className={styles.secondaryBtn}
                  style={{ marginTop: 8 }}
                >
                  Tắt Camera PC
                </button>
              </>
            ) : (
              <>
                <QrCode size={56} color="#F97316" />
                <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 10 }}>
                  Khung ngắm QR chuẩn iOS
                </div>
                <div style={{ fontSize: 11.5, color: "#94a3b8", textAlign: "center", marginTop: 4 }}>
                  Trên iPhone thật dùng Camera trực tiếp. Trên PC có thể bật webcam hoặc bấm chọn máy bên dưới để test ngay.
                </div>
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className={styles.secondaryBtn}
                  style={{ marginTop: 10, width: "auto", padding: "7px 14px" }}
                >
                  <Camera size={14} /> Bật Camera Webcam
                </button>
              </>
            )}
            {cameraError && (
              <div style={{ fontSize: 11.5, color: "#FBBF24", textAlign: "center", marginTop: 8 }}>
                {cameraError}
              </div>
            )}
          </div>

          <div className={styles.card}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
              Nhập mã / đường dẫn QR thủ công
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = extractQrToken(manualQr);
                if (parsed) void loadEquipment(parsed);
              }}
              style={{ display: "flex", gap: 6 }}
            >
              <input
                className={styles.input}
                placeholder="https://qr.i4t.pro.vn/qr/... hoặc token"
                value={manualQr}
                onChange={(e) => setManualQr(e.target.value)}
              />
              <button
                type="submit"
                className={styles.navActionBtn}
                style={{ height: 40, borderRadius: 12, padding: "0 14px" }}
              >
                Mở
              </button>
            </form>
          </div>

          <div className={styles.card}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
              ⚡ Giả lập quét tem QR máy thật ({sampleMachines.length})
            </div>
            {loading ? (
              <div style={{ fontSize: 12, color: "#94a3b8" }}>Đang tải danh sách mã QR...</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                {sampleMachines.slice(0, 8).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => void loadEquipment(m.qrToken)}
                    className={styles.cardElevated}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      textAlign: "left",
                      cursor: "pointer",
                      color: "#fff",
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>{m.name}</div>
                      <div style={{ fontSize: 11, color: "#94a3b8" }}>
                        QR: {m.qrToken} {m.location ? `• ${m.location}` : ""}
                      </div>
                    </div>
                    <CheckCircle size={16} color="#F97316" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </>
    );
  }

  const myBookings = payload?.myBookings ?? [];

  return (
    <>
      <div className={styles.navHeader}>
        <div className={styles.navTitle}>Thiết bị & Phòng lab</div>
      </div>

      <div className={styles.viewport}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, background: "#161b2d", padding: 4, borderRadius: 12 }}>
          <button
            type="button"
            onClick={() => setSubTab("machines")}
            style={{
              padding: "7px 8px",
              borderRadius: 9,
              border: "none",
              background: subTab === "machines" ? "#f97316" : "transparent",
              color: subTab === "machines" ? "#fff" : "#94a3b8",
              fontSize: 12.5,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Tất cả máy ({payload?.machines.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("myBookings")}
            style={{
              padding: "7px 8px",
              borderRadius: 9,
              border: "none",
              background: subTab === "myBookings" ? "#f97316" : "transparent",
              color: subTab === "myBookings" ? "#fff" : "#94a3b8",
              fontSize: 12.5,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Lịch của tôi ({myBookings.length})
          </button>
        </div>

        {subTab === "machines" ? (
          <>
            <div style={{ position: "relative" }}>
              <Search size={15} style={{ position: "absolute", left: 11, top: 12, color: "#94a3b8" }} />
              <input
                className={styles.input}
                placeholder="Tìm máy, mã hiệu, vị trí..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ paddingLeft: 34 }}
              />
            </div>

            {(payload?.orgUnits?.length ?? 0) > 0 && (
              <div className={styles.chipRow}>
                <button
                  type="button"
                  className={`${styles.chip} ${orgFilter === "ALL" ? styles.chipActive : ""}`}
                  onClick={() => setOrgFilter("ALL")}
                >
                  Tất cả đơn vị
                </button>
                {payload?.orgUnits.map((org) => (
                  <button
                    key={org.id}
                    type="button"
                    className={`${styles.chip} ${orgFilter === org.id ? styles.chipActive : ""}`}
                    onClick={() => setOrgFilter(org.id)}
                  >
                    {org.name}
                  </button>
                ))}
              </div>
            )}

            {loading ? (
              <div style={{ textAlign: "center", padding: 30, color: "#94a3b8", fontSize: 13 }}>
                Đang tải danh sách thiết bị...
              </div>
            ) : (
              filteredMachines.map((m) => {
                const st = getStatusBadge(m.status);
                return (
                  <div
                    key={m.id}
                    className={styles.card}
                    onClick={() => setSelectedMachine(m)}
                    style={{ cursor: "pointer" }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <span className={styles.pill} style={{ background: st.bg, color: st.color }}>
                        {st.label}
                      </span>
                      <span style={{ fontSize: 11, color: "#94a3b8" }}>{m.qrToken}</span>
                    </div>
                    <div style={{ fontSize: 14.5, fontWeight: 700, color: "#fff" }}>{m.name}</div>
                    <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 4 }}>
                      {m.location || "Chưa cập nhật vị trí"}
                      {m.orgUnit?.name ? ` • ${m.orgUnit.name}` : ""}
                    </div>
                  </div>
                );
              })
            )}
          </>
        ) : myBookings.length === 0 ? (
          <div className={styles.card} style={{ textAlign: "center", color: "#94a3b8", fontSize: 13 }}>
            <Wrench size={24} style={{ margin: "0 auto 8px" }} />
            Bạn chưa đặt lịch sử dụng thiết bị nào.
          </div>
        ) : (
          myBookings.map((b) => (
            <div
              key={b.id}
              className={styles.card}
              onClick={() => {
                const match = payload?.machines.find((m) => m.id === b.machineId);
                if (match) setSelectedMachine(match);
              }}
              style={{ cursor: "pointer" }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, marginBottom: 4 }}>
                <span style={{ color: "#38BDF8", fontWeight: 700 }}>{b.status}</span>
                <span style={{ color: "#94a3b8" }}>{formatShortDateTime(b.startsAt)}</span>
              </div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>
                {b.machine?.name || "Thiết bị"}
              </div>
              {b.experimentNotes && (
                <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 4 }}>{b.experimentNotes}</div>
              )}
            </div>
          ))
        )}
      </div>
    </>
  );
}

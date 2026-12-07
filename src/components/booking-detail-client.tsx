"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowLeft, Layers, LifeBuoy, LogIn, LogOut, QrCode, Timer, Trash2 } from "lucide-react";
import { canActForUser } from "@/lib/access";
import { MachineImageShowcase } from "@/components/machine-image-showcase";

interface BookingDetailClientProps {
  data: {
    booking: any;
    machine: any;
    user: any;
    currentUser?: any;
    profiles?: any[];
    bookings: any[];
    buffers: any[];
  };
  extension: {
    canExtend: boolean;
    proposedEndsAt: string;
    conflicts: any;
  };
  alternatives: any[];
}

export function BookingDetailClient({ data, extension, alternatives }: BookingDetailClientProps) {
  const router = useRouter();
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [issueReported, setIssueReported] = useState(false);
  const [consumablesUsed, setConsumablesUsed] = useState("");
  const [publicNote, setPublicNote] = useState("");
  const [sosMessage, setSosMessage] = useState(
    "Thiết bị gặp lỗi kỹ thuật trong khi tôi đang vận hành. Cần kỹ thuật viên hỗ trợ gấp."
  );

  const status = data.booking.status as string;
  const isOngoingOrScheduled = status === "active" || status === "scheduled";
  const canAct = data.currentUser
    ? canActForUser(data.currentUser, data.booking.userId, data.profiles)
    : false;

  const statusLabel =
    status === "active"
      ? "ĐANG SỬ DỤNG"
      : status === "scheduled"
      ? "ĐÃ ĐẶT LỊCH"
      : status === "completed"
      ? "ĐÃ HOÀN THÀNH"
      : status === "canceled"
      ? "ĐÃ HỦY LỊCH"
      : status.toUpperCase();

  const statusStyle: React.CSSProperties =
    status === "active"
      ? { backgroundColor: "rgba(56, 189, 248, 0.16)", color: "#38bdf8", border: "1px solid rgba(56, 189, 248, 0.35)" }
      : status === "scheduled"
      ? { backgroundColor: "rgba(249, 115, 22, 0.16)", color: "#fb923c", border: "1px solid rgba(249, 115, 22, 0.35)" }
      : status === "completed"
      ? { backgroundColor: "rgba(16, 185, 129, 0.16)", color: "#34d399", border: "1px solid rgba(16, 185, 129, 0.35)" }
      : { backgroundColor: "rgba(239, 68, 68, 0.16)", color: "#f87171", border: "1px solid rgba(239, 68, 68, 0.35)" };

  const handleCheckIn = async () => {
    setBusyAction("checkin");
    try {
      const res = await fetch(`/api/bookings/${data.booking.id}/check-in`, {
        method: "POST",
        headers: { Accept: "application/json" },
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success("Check-in nhận máy thành công!");
        router.refresh();
      } else {
        toast.error(body.error || "Chưa đến khung giờ nhận máy (chỉ được check-in trước tối đa 30 phút).");
      }
    } catch {
      toast.error("Lỗi kết nối máy chủ.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleCheckOut = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setBusyAction("checkout");
    try {
      const res = await fetch(`/api/bookings/${data.booking.id}/check-out`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          issueReported,
          consumablesUsed,
          publicNote,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success("Đã hoàn trả thiết bị và ghi nhận bàn giao thành công!");
        router.refresh();
      } else {
        toast.error(body.error || "Không thể hoàn trả thiết bị lúc này.");
      }
    } catch {
      toast.error("Lỗi kết nối máy chủ.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleExtend = async () => {
    setBusyAction("extend");
    try {
      const res = await fetch(`/api/bookings/${data.booking.id}/extend`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ minutes: 30 }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.canExtend !== false) {
        toast.success("Đã gia hạn phiên sử dụng thêm 30 phút!");
        router.refresh();
      } else {
        toast.error(body.error || "Không thể gia hạn thêm do trùng với ca đặt kế tiếp hoặc khoảng đệm.");
      }
    } catch {
      toast.error("Lỗi kết nối máy chủ.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancel = async () => {
    if (!window.confirm("Bạn có chắc chắn muốn hủy lịch đặt này không?")) return;
    setBusyAction("cancel");
    try {
      const res = await fetch(`/api/bookings/${data.booking.id}/cancel`, {
        method: "POST",
        headers: { Accept: "application/json" },
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success("Đã hủy lịch đặt máy thành công.");
        router.refresh();
      } else {
        toast.error(body.error || "Không thể hủy lịch đặt.");
      }
    } catch {
      toast.error("Lỗi kết nối máy chủ.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendSos = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sosMessage.trim()) {
      toast.error("Vui lòng nhập mô tả sự cố.");
      return;
    }
    setBusyAction("sos");
    try {
      const res = await fetch("/api/incidents", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          machineId: data.machine.id,
          bookingId: data.booking.id,
          message: sosMessage.trim(),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success("Tín hiệu SOS đã được gửi tới Kỹ thuật viên và Cán bộ an toàn!");
      } else {
        toast.error(body.error || "Không thể gửi tín hiệu SOS.");
      }
    } catch {
      toast.error("Lỗi kết nối máy chủ.");
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.75rem", marginBottom: "1.25rem" }}>
        <Link
          href="/hub"
          className="eq-btn-banner-action secondary"
          style={{ minHeight: "2.25rem", padding: "0.35rem 0.85rem", fontSize: "0.8rem", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "0.4rem" }}
        >
          <QrCode style={{ width: "0.95rem", height: "0.95rem", color: "#38bdf8" }} />
          <span>Trang chủ QR Hub</span>
        </Link>
        <Link
          href={`/machines/${data.machine.slug}`}
          className="eq-btn-banner-action secondary"
          style={{ minHeight: "2.25rem", padding: "0.35rem 0.85rem", fontSize: "0.8rem", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "0.4rem" }}
        >
          <ArrowLeft style={{ width: "0.95rem", height: "0.95rem", color: "#f97316" }} />
          <span>Hồ sơ máy: {data.machine.name}</span>
        </Link>
        <Link
          href="/machines"
          className="eq-btn-banner-action secondary"
          style={{ minHeight: "2.25rem", padding: "0.35rem 0.85rem", fontSize: "0.8rem", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "0.4rem" }}
        >
          <Layers style={{ width: "0.95rem", height: "0.95rem", color: "#34d399" }} />
          <span>Danh mục thiết bị</span>
        </Link>
      </div>

      <div className="eq-title-section" style={{ display: "flex", flexDirection: "column", gap: "0.4rem", marginBottom: "1.5rem" }}>
        <h1 className="eq-title" style={{ color: "#f8fafc" }}>Chi tiết lịch mượn thiết bị</h1>
        <p className="eq-subtitle" style={{ color: "#94a3b8" }}>
          Quản lý phiên sử dụng, nhận máy, gia hạn, hoàn trả và ghi chú bàn giao thiết bị.
        </p>
      </div>

      <div className="eq-layout-sidebar">
        <section className="eq-panel" style={{ display: "flex", flexDirection: "column", gap: "1.5rem", padding: "1.5rem", backgroundColor: "#141827" }}>
          <MachineImageShowcase machine={data.machine} height={240} variant="hero" enableZoom />
          <div className="eq-panel-title-bar" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "1rem", borderBottom: "1px solid rgba(255, 255, 255, 0.08)", paddingBottom: "1rem" }}>
            <div>
              <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#f97316", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                Mã đặt lịch: #{data.booking.id.slice(0, 8)}
              </span>
              <h2 className="eq-panel-title" style={{ fontSize: "1.5rem", color: "#f8fafc", marginTop: "0.25rem" }}>
                {data.machine.name}
              </h2>
              <p className="eq-subtitle" style={{ fontSize: "0.875rem", marginTop: "0.25rem", color: "#cbd5e1" }}>
                Mục đích thí nghiệm: <span style={{ color: "#fbbf24", fontWeight: 600 }}>{data.booking.experimentNotes}</span>
              </p>
            </div>
            <span
              style={{
                padding: "0.4rem 0.85rem",
                borderRadius: "9999px",
                fontSize: "0.75rem",
                fontWeight: 700,
                letterSpacing: "0.05em",
                ...statusStyle,
              }}
            >
              {statusLabel}
            </span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1rem" }}>
            <DetailCard label="Người mượn máy" value={data.user?.fullName ?? "Không rõ"} icon="👤" />
            <DetailCard label="Vai trò" value={(data.user?.role ?? "user").replace(/_/g, " ").toUpperCase()} icon="🏛️" />
            <DetailCard label="Thời gian bắt đầu dự kiến" value={new Date(data.booking.startsAt).toLocaleString("vi-VN")} icon="📅" />
            <DetailCard label="Thời gian kết thúc dự kiến" value={new Date(data.booking.endsAt).toLocaleString("vi-VN")} icon="⌛" />
            <DetailCard label="Nhận máy thực tế" value={data.booking.actualStartedAt ? new Date(data.booking.actualStartedAt).toLocaleString("vi-VN") : "Chưa nhận máy"} icon="🚀" />
            <DetailCard label="Trả máy thực tế" value={data.booking.actualEndedAt ? new Date(data.booking.actualEndedAt).toLocaleString("vi-VN") : "Chưa trả máy"} icon="🏁" />
          </div>

          {canAct && isOngoingOrScheduled && (
            <div style={{ display: "flex", gap: "0.85rem", flexWrap: "wrap", borderTop: "1px solid rgba(255, 255, 255, 0.08)", paddingTop: "1.5rem", marginTop: "0.5rem" }}>
              {status === "scheduled" && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleCheckIn}
                  style={{
                    flex: 1,
                    minWidth: "185px",
                    minHeight: "2.75rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.5rem",
                    borderRadius: "0.5rem",
                    border: "1px solid #059669",
                    background: "linear-gradient(135deg, #10b981, #059669)",
                    color: "#ffffff",
                    fontWeight: 700,
                    fontSize: "0.85rem",
                    cursor: busyAction ? "not-allowed" : "pointer",
                  }}
                >
                  <LogIn style={{ width: "1.1rem", height: "1.1rem" }} />
                  {busyAction === "checkin" ? "Đang Check-in..." : "Bắt đầu sử dụng (Check-in)"}
                </button>
              )}

              {status === "active" && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleCheckOut()}
                  style={{
                    flex: 1,
                    minWidth: "185px",
                    minHeight: "2.75rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.5rem",
                    borderRadius: "0.5rem",
                    border: "1px solid #ea580c",
                    background: "linear-gradient(135deg, #f97316, #ea580c)",
                    color: "#ffffff",
                    fontWeight: 700,
                    fontSize: "0.85rem",
                    cursor: busyAction ? "not-allowed" : "pointer",
                  }}
                >
                  <LogOut style={{ width: "1.1rem", height: "1.1rem" }} />
                  {busyAction === "checkout" ? "Đang hoàn trả..." : "Hoàn trả máy / Kết thúc"}
                </button>
              )}

              {extension.canExtend && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleExtend}
                  style={{
                    flex: 1,
                    minWidth: "185px",
                    minHeight: "2.75rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.5rem",
                    borderRadius: "0.5rem",
                    border: "1px solid rgba(56, 189, 248, 0.4)",
                    backgroundColor: "rgba(56, 189, 248, 0.12)",
                    color: "#38bdf8",
                    fontWeight: 700,
                    fontSize: "0.85rem",
                    cursor: busyAction ? "not-allowed" : "pointer",
                  }}
                >
                  <Timer style={{ width: "1.1rem", height: "1.1rem" }} />
                  {busyAction === "extend" ? "Đang gia hạn..." : "Gia hạn sử dụng (+30 phút)"}
                </button>
              )}

              {status === "scheduled" && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleCancel}
                  style={{
                    flex: 1,
                    minWidth: "160px",
                    minHeight: "2.75rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.5rem",
                    borderRadius: "0.5rem",
                    border: "1px solid rgba(239, 68, 68, 0.45)",
                    backgroundColor: "rgba(239, 68, 68, 0.15)",
                    color: "#fca5a5",
                    fontWeight: 700,
                    fontSize: "0.85rem",
                    cursor: busyAction ? "not-allowed" : "pointer",
                  }}
                >
                  <Trash2 style={{ width: "1.05rem", height: "1.05rem" }} />
                  {busyAction === "cancel" ? "Đang hủy..." : "Hủy đặt lịch"}
                </button>
              )}
            </div>
          )}
        </section>

        <aside style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {isOngoingOrScheduled && (
            <section className="eq-panel" style={{ padding: "1.25rem", borderColor: "rgba(16, 185, 129, 0.35)", backgroundColor: "rgba(6, 78, 59, 0.35)" }}>
              <h3 style={{ margin: 0, fontSize: "0.875rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "#34d399" }}>
                💡 Hoàn trả sớm
              </h3>
              <p style={{ margin: "0.5rem 0 0 0", fontSize: "0.8rem", lineHeight: 1.5, color: "#d1fae5" }}>
                Nếu thí nghiệm kết thúc sớm hơn dự kiến, vui lòng nhấn <strong>Hoàn trả máy / Kết thúc</strong> để giải phóng máy ngay cho người tiếp theo trong hàng chờ.
              </p>
            </section>
          )}

          {canAct && status === "active" && (
            <form onSubmit={handleCheckOut} className="eq-panel" style={{ padding: "1.25rem", display: "flex", flexDirection: "column", gap: "0.75rem", backgroundColor: "#141827" }}>
              <h3 style={{ margin: "0 0 0.5rem 0", fontSize: "0.875rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "#f8fafc", borderBottom: "1px solid rgba(255,255,255,0.08)", paddingBottom: "0.5rem" }}>
                📝 Nhật ký bàn giao trả máy
              </h3>

              <label className="eq-checkbox-label" style={{ display: "flex", alignItems: "center", gap: "0.5rem", cursor: "pointer", userSelect: "none" }}>
                <input
                  type="checkbox"
                  checked={issueReported}
                  onChange={(e) => setIssueReported(e.target.checked)}
                  className="eq-checkbox"
                />
                <span style={{ fontSize: "0.8rem", color: "#e2e8f0" }}>Phát hiện lỗi / sự cố khi vận hành</span>
              </label>

              <label className="eq-form-label" style={{ display: "flex", flexDirection: "column", gap: "0.375rem", marginTop: "0.25rem" }}>
                <span style={{ fontSize: "0.75rem", color: "#cbd5e1" }}>Vật tư tiêu hao đã sử dụng</span>
                <input
                  value={consumablesUsed}
                  onChange={(e) => setConsumablesUsed(e.target.value)}
                  className="eq-input"
                  placeholder="Ví dụ: 2 mẫu thử, 50ml dung môi..."
                  style={{ fontSize: "0.8rem" }}
                />
              </label>

              <label className="eq-form-label" style={{ display: "flex", flexDirection: "column", gap: "0.375rem" }}>
                <span style={{ fontSize: "0.75rem", color: "#cbd5e1" }}>Ghi chú bàn giao ca sau</span>
                <textarea
                  value={publicNote}
                  onChange={(e) => setPublicNote(e.target.value)}
                  className="eq-textarea"
                  placeholder="Ghi chú tình trạng thiết bị sau khi sử dụng..."
                  style={{ fontSize: "0.8rem", minHeight: "80px" }}
                />
              </label>

              <button
                type="submit"
                disabled={busyAction !== null}
                className="eq-btn-primary"
                style={{ marginTop: "0.35rem", minHeight: "2.5rem", fontSize: "0.8rem", width: "100%", cursor: busyAction ? "not-allowed" : "pointer" }}
              >
                {busyAction === "checkout" ? "Đang lưu bàn giao..." : "Lưu nhật ký & Trả máy"}
              </button>
            </form>
          )}

          {isOngoingOrScheduled ? (
            <section className="eq-panel" style={{ padding: "1.25rem", backgroundColor: "#141827" }}>
              <h3 style={{ margin: "0 0 0.5rem 0", fontSize: "0.875rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "#f8fafc", borderBottom: "1px solid rgba(255,255,255,0.08)", paddingBottom: "0.5rem" }}>
                ⏰ Gia hạn thông minh
              </h3>
              <p style={{ margin: "0.5rem 0 0 0", fontSize: "0.8rem", lineHeight: 1.5, color: extension.canExtend ? "#34d399" : "#fbbf24" }}>
                {extension.canExtend
                  ? `✓ Có thể gia hạn thêm tới ${new Date(extension.proposedEndsAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}.`
                  : "⚠ Khung giờ kế tiếp đã có người đặt trước. Gợi ý các thiết bị tương đương còn trống:"}
              </p>
              {!extension.canExtend && alternatives.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", marginTop: "0.75rem" }}>
                  {alternatives.map((machine) => (
                    <Link
                      key={machine.id}
                      href={`/machines/${machine.slug}`}
                      style={{ padding: "0.55rem 0.75rem", borderRadius: "0.375rem", border: "1px solid rgba(255, 255, 255, 0.08)", backgroundColor: "rgba(255, 255, 255, 0.03)", fontSize: "0.8rem", color: "#38bdf8", textDecoration: "none", fontWeight: 600 }}
                    >
                      {machine.name} ({machine.location})
                    </Link>
                  ))}
                </div>
              )}
            </section>
          ) : (
            <section className="eq-panel" style={{ padding: "1.25rem", backgroundColor: "#141827" }}>
              <h3 style={{ margin: "0 0 0.5rem 0", fontSize: "0.875rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "#94a3b8" }}>
                📌 Trạng thái phiên máy
              </h3>
              <p style={{ margin: 0, fontSize: "0.8rem", lineHeight: 1.5, color: "#cbd5e1" }}>
                {status === "completed"
                  ? "Phiên sử dụng thiết bị này đã kết thúc và bàn giao hoàn tất."
                  : "Lịch đặt thiết bị này đã được hủy."}
              </p>
            </section>
          )}

          {canAct && isOngoingOrScheduled && (
            <form onSubmit={handleSendSos} className="eq-panel" style={{ padding: "1.25rem", borderColor: "rgba(244, 63, 94, 0.3)", backgroundColor: "rgba(69, 10, 10, 0.35)", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              <h3 style={{ margin: 0, fontSize: "0.875rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "#f87171", display: "flex", alignItems: "center", gap: "0.375rem" }}>
                <LifeBuoy style={{ width: "1.25rem", height: "1.25rem" }} />
                Báo cáo sự cố khẩn cấp (SOS)
              </h3>
              <textarea
                value={sosMessage}
                onChange={(e) => setSosMessage(e.target.value)}
                className="eq-textarea"
                style={{ fontSize: "0.8rem", minHeight: "80px", borderColor: "rgba(244, 63, 94, 0.3)", color: "#fecdd3", backgroundColor: "rgba(0, 0, 0, 0.25)" }}
              />
              <button
                type="submit"
                disabled={busyAction !== null}
                className="eq-btn-sos"
                style={{ width: "100%", minHeight: "2.5rem", fontSize: "0.8rem", cursor: busyAction ? "not-allowed" : "pointer" }}
              >
                {busyAction === "sos" ? "Đang gửi SOS..." : "Gửi cảnh báo SOS ngay"}
              </button>
            </form>
          )}
        </aside>
      </div>
    </>
  );
}

function DetailCard({ label, value, icon }: { label: string; value: string; icon: string }) {
  return (
    <div
      style={{
        padding: "1rem",
        borderRadius: "0.5rem",
        border: "1px solid rgba(255, 255, 255, 0.08)",
        backgroundColor: "rgba(255, 255, 255, 0.03)",
      }}
    >
      <p style={{ margin: 0, fontSize: "0.75rem", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.05em", display: "flex", alignItems: "center", gap: "0.375rem" }}>
        <span>{icon}</span> {label}
      </p>
      <p style={{ margin: "0.375rem 0 0 0", fontSize: "0.9rem", fontWeight: 600, color: "#f8fafc" }}>{value}</p>
    </div>
  );
}

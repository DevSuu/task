"use client";

import React, { useState, useEffect, useRef } from "react";
import { LifeBuoy } from "lucide-react";
import toast from "react-hot-toast";
import { useLanguage } from "@/lib/i18n/LanguageContext";

interface SosInteractiveFormProps {
  machineId: string;
  defaultMessage?: string;
}

export function SosInteractiveForm({
  machineId,
  defaultMessage
}: SosInteractiveFormProps) {
  const { t, language } = useLanguage();
  
  const fallbackMessage = t.equipment.sosFormTextareaPlaceholder || "Thiết bị gặp sự cố bất thường trong quá trình vận hành/thí nghiệm. Đề nghị kỹ thuật viên hỗ trợ khẩn cấp.";
  const [message, setMessage] = useState(defaultMessage || fallbackMessage);
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isOnline, setIsOnline] = useState(() => typeof window !== "undefined" ? navigator.onLine : true);
  const [status, setStatus] = useState<string | null>(null);
  
  const formRef = useRef<HTMLFormElement>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const progressIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const isHoldingKeyRef = useRef<boolean>(false);

  // Sync message when language dictionary updates dynamically
  useEffect(() => {
    if (!defaultMessage) {
      setMessage(t.equipment.sosFormTextareaPlaceholder || "Thiết bị gặp sự cố bất thường trong quá trình vận hành/thí nghiệm. Đề nghị kỹ thuật viên hỗ trợ khẩn cấp.");
    }
  }, [t.equipment.sosFormTextareaPlaceholder, defaultMessage]);
  
  // Meticulous synchronous ref guard to prevent dual touch-and-mouse trigger bugs
  const isHoldingRef = useRef<boolean>(false);

  const [isSubmitting, setIsSubmitting] = useState(false);

  const dispatchSos = async (sosMessage: string) => {
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/incidents", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ machineId, message: sosMessage.trim() || fallbackMessage }),
      });
      if (res.ok) {
        const successMsg =
          t.equipment.sosStatusSuccessOnline ||
          "✓ Đã phát tín hiệu SOS thành công! Kỹ thuật viên và cán bộ an toàn đã nhận cảnh báo.";
        setStatus(successMsg);
        toast.success(
          language === "vi"
            ? "Tín hiệu SOS đã được gửi tới Kỹ thuật viên!"
            : "SOS alert sent to Lead Technician!"
        );
      } else {
        const err = await res.json().catch(() => ({}));
        const errMsg = err?.error || "⚠ Không thể gửi tín hiệu SOS lúc này.";
        setStatus(errMsg);
        toast.error(errMsg);
      }
    } catch {
      localStorage.setItem("pending_sos_" + machineId, JSON.stringify({ message: sosMessage, time: Date.now() }));
      setStatus(
        t.equipment.sosStatusSuccessOffline ||
          "Tín hiệu cảnh báo đã được lưu tạm ngoại tuyến và sẽ tự động gửi ngay khi có kết nối mạng."
      );
    } finally {
      setIsSubmitting(false);
      setProgress(0);
    }
  };

  // Monitor network status
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setStatus(t.equipment.sosStatusOfflineReconnected || "Kết nối mạng internet đã được khôi phục thành công.");
      setTimeout(() => setStatus(null), 3000);

      // Auto-sync if we have cached SOS
      const cached = localStorage.getItem("pending_sos_" + machineId);
      if (cached) {
        setStatus(t.equipment.sosStatusOfflineSyncing || "Đang tự động đồng bộ hóa báo cáo sự cố SOS...");
        localStorage.removeItem("pending_sos_" + machineId);
        try {
          const parsed = JSON.parse(cached);
          void dispatchSos(parsed?.message || message);
        } catch {
          void dispatchSos(message);
        }
      }
    };
    
    const handleOffline = () => {
      setIsOnline(false);
      setStatus(t.equipment.sosStatusOfflineWarning || "Thiết bị mất kết nối internet. Báo cáo SOS sẽ được lưu tạm trên thiết bị.");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [machineId]);

  // Clean up all intervals and timeouts on unmount to completely prevent memory leaks
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
    };
  }, []);

  // Handle vibration helper
  const triggerVibrate = (pattern: number | number[]) => {
    if (typeof window !== "undefined" && navigator.vibrate) {
      try {
        navigator.vibrate(pattern);
      } catch (e) {
        console.warn("Haptic vibration not supported or blocked by user preference:", e);
      }
    }
  };

  // Start holding gesture
  const startHold = () => {
    if (isHoldingRef.current) return;
    isHoldingRef.current = true;
    setHolding(true);
    setProgress(0);
    setStatus(null);
    triggerVibrate(30); // Light haptic pulse indicating start

    const holdDuration = 1500; // 1.5 seconds
    const intervalStep = 30; // ms
    let currentProgress = 0;

    progressIntervalRef.current = setInterval(() => {
      currentProgress += (intervalStep / holdDuration) * 100;
      if (currentProgress >= 100) {
        setProgress(100);
        if (progressIntervalRef.current) {
          clearInterval(progressIntervalRef.current);
        }
      } else {
        setProgress(currentProgress);
      }
    }, intervalStep);

    timerRef.current = setTimeout(() => {
      // Clear the ticking interval immediately on success to prevent any trailing ticks or state overwrites
      if (progressIntervalRef.current) {
        clearInterval(progressIntervalRef.current);
      }
      
      triggerVibrate(200); // Decisive success vibration pulse
      setHolding(false);
      isHoldingRef.current = false;
      isHoldingKeyRef.current = false;
      
      if (!navigator.onLine) {
        // Safe offline mode simulation without touching database
        localStorage.setItem("pending_sos_" + machineId, JSON.stringify({ message, time: Date.now() }));
        setStatus(t.equipment.sosStatusSuccessOffline || "Tín hiệu cảnh báo đã được lưu tạm ngoại tuyến và sẽ tự động gửi ngay khi có kết nối mạng.");
        setProgress(0);
      } else {
        setStatus(t.equipment.sosStatusSuccessOnline || "Đang chuyển tiếp thông tin sự cố tới kỹ thuật viên phụ trách...");
        void dispatchSos(message);
      }
    }, holdDuration);
  };

  // Cancel holding gesture
  const endHold = () => {
    if (!isHoldingRef.current) return;
    isHoldingRef.current = false;
    setHolding(false);
    setProgress(0);
    isHoldingKeyRef.current = false;
    
    if (timerRef.current) clearTimeout(timerRef.current);
    if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);

    triggerVibrate([40, 40]); // Rapid double haptic tick indicating cancel
    setStatus(t.equipment.sosStatusCanceled || "Đã hủy thao tác. Vui lòng nhấn và giữ nút ít nhất 1.5 giây để tránh gửi nhầm tín hiệu khẩn cấp.");
  };

  // Keyboard accessibility triggers for hold
  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === " " || e.key === "Enter") {
      // Prevent browser default scroll for spacebar
      if (e.key === " ") {
        e.preventDefault();
      }
      if (!isHoldingKeyRef.current) {
        isHoldingKeyRef.current = true;
        startHold();
      }
    }
  };

  const handleKeyUp = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === " " || e.key === "Enter") {
      endHold();
    }
  };

  // Safe blur handler: aborts hold instantly if focus leaves the button for any reason
  const handleBlur = () => {
    if (isHoldingRef.current) {
      endHold();
    }
  };

  return (
    <form
      ref={formRef}
      action="/api/incidents"
      method="post"
      className="eq-panel"
      style={{
        padding: "1.25rem",
        borderColor: isOnline ? "rgba(244, 63, 94, 0.2)" : "rgba(245, 158, 11, 0.3)",
        backgroundColor: isOnline ? "rgba(244, 63, 94, 0.02)" : "rgba(245, 158, 11, 0.02)",
        display: "flex",
        flexDirection: "column",
        gap: "0.75rem",
        transition: "all 0.3s ease"
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (progress >= 100 && !isSubmitting) {
          void dispatchSos(message);
        }
      }}
    >
      <input type="hidden" name="machineId" value={machineId} />
      
      <h3 style={{
        margin: 0,
        fontSize: "0.875rem",
        fontWeight: 700,
        textTransform: "uppercase",
        letterSpacing: "0.05em",
        color: isOnline ? "#f87171" : "#fbbf24",
        display: "flex",
        alignItems: "center",
        gap: "0.375rem"
      }}>
        <LifeBuoy style={{ width: "1.25rem", height: "1.25rem" }} />
        {t.equipment.sosFormTitle || "Báo cáo sự cố khẩn cấp (Nhấn giữ để phát tín hiệu)"}
      </h3>
      
      <textarea
        name="message"
        className="eq-textarea"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        style={{
          fontSize: "0.75rem",
          minHeight: "80px",
          borderColor: isOnline ? "rgba(244, 63, 94, 0.2)" : "rgba(245, 158, 11, 0.3)",
          color: isOnline ? "#fecdd3" : "#fef08a",
          backgroundColor: isOnline ? "rgba(244, 63, 94, 0.05)" : "rgba(245, 158, 11, 0.05)"
        }}
      />

      {/* Button instead of Div to ensure full keyboard navigation, screen reader support, and focus state indicators */}
      <button
        type="button"
        tabIndex={0}
        onMouseDown={startHold}
        onMouseUp={endHold}
        onMouseLeave={endHold}
        onTouchStart={startHold}
        onTouchEnd={endHold}
        onTouchCancel={endHold}
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
        onBlur={handleBlur}
        aria-label={t.equipment.sosHoldAriaLabel || "Nhấn và giữ chuột hoặc phím cách trong 1.5 giây để kích hoạt cảnh báo khẩn cấp"}
        style={{
          position: "relative",
          overflow: "hidden",
          cursor: "pointer",
          width: "100%",
          minHeight: "2.75rem",
          fontSize: "0.75rem",
          fontWeight: 700,
          borderRadius: "0.375rem",
          border: isOnline ? "1px solid #ef4444" : "1px solid #f59e0b",
          color: isOnline ? "#fca5a5" : "#fef08a",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          textTransform: "uppercase",
          letterSpacing: "0.05em",
          userSelect: "none",
          WebkitUserSelect: "none",
          touchAction: "none",
          WebkitTouchCallout: "none",
          outline: "none",
          transition: "border-color 0.2s ease, box-shadow 0.2s ease",
          boxShadow: holding ? "0 0 10px rgba(239, 68, 68, 0.3)" : "none",
          background: isOnline 
            ? `linear-gradient(90deg, rgba(239, 68, 68, 0.4) ${progress}%, rgba(239, 68, 68, 0.08) ${progress}%)`
            : `linear-gradient(90deg, rgba(245, 158, 11, 0.4) ${progress}%, rgba(245, 158, 11, 0.08) ${progress}%)`
        }}
      >
        <span style={{ position: "relative", zIndex: 5, pointerEvents: "none", display: "flex", alignItems: "center", gap: "0.375rem" }}>
          {holding 
            ? (t.equipment.sosButtonActivating || "Đang gửi tín hiệu SOS ({progress}%)").replace("{progress}", String(Math.round(progress))) 
            : (t.equipment.sosButtonIdle || "Nhấn và giữ 1.5 giây để gửi cảnh báo SOS")}
        </span>
      </button>

      {status && (
        <div style={{
          fontSize: "0.75rem",
          padding: "0.625rem",
          borderRadius: "0.25rem",
          border: "1px solid rgba(255,255,255,0.05)",
          backgroundColor: "rgba(255, 255, 255, 0.02)",
          color: (status.includes("xác nhận") || status.includes("thành công")) ? "#34d399" : (status.includes("hủy") || status.includes("mất kết nối")) ? "#f87171" : "#cbd5e1",
          fontWeight: 600,
          lineHeight: "1.4",
          animation: "fadeIn 0.2s ease-out"
        }}>
          {status}
        </div>
      )}
    </form>
  );
}

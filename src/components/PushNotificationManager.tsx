"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { usePathname, useRouter } from "next/navigation";
import toast from "react-hot-toast";

export default function PushNotificationManager() {
  const { status } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [loading, setLoading] = useState(false);

  const vapidPublicKey =
    typeof window !== "undefined"
      ? process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.replace(/"/g, "") ?? ""
      : "";

  const urlBase64ToUint8Array = (base64String: string) => {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  };

  const arrayBufferEquals = (left: ArrayBuffer | null, right: Uint8Array) => {
    if (!left || left.byteLength !== right.byteLength) return false;
    const leftArray = new Uint8Array(left);
    return leftArray.every((value, index) => value === right[index]);
  };

  const getDeviceLabel = () => {
    const browser = navigator.userAgent.includes("CriOS") || navigator.userAgent.includes("Chrome")
      ? "Chrome"
      : navigator.userAgent.includes("Edg")
        ? "Edge"
        : navigator.userAgent.includes("Safari")
          ? "Safari"
          : "Browser";
    return `${navigator.platform || "device"} - ${browser}`;
  };

  const syncSubscription = async (reg: ServiceWorkerRegistration) => {
    if (!vapidPublicKey) {
      console.warn("Missing NEXT_PUBLIC_VAPID_PUBLIC_KEY. Push subscription skipped.");
      return;
    }

    const applicationServerKey = urlBase64ToUint8Array(vapidPublicKey);
    let subscription = await reg.pushManager.getSubscription();
    if (subscription && !arrayBufferEquals(subscription.options.applicationServerKey, applicationServerKey)) {
      await subscription.unsubscribe();
      subscription = null;
    }

    if (!subscription) {
      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      });
    }

    const response = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...subscription.toJSON(),
        deviceLabel: getDeviceLabel(),
      }),
    });

    if (!response.ok) throw new Error("Failed to store push subscription");
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;

    navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => {
        setRegistration(reg);
        reg.update().catch(() => undefined);
        const choiceMade = localStorage.getItem("notification_choice_made");
        const isPublicPage = ["/login", "/register", "/forgot-password"].includes(pathname || "");

        if (status === "authenticated" && !isPublicPage && Notification.permission === "granted") {
          syncSubscription(reg).catch((err) => console.error("Push subscription sync failed", err));
        }

        if (status === "authenticated" && !isPublicPage && Notification.permission === "default" && !choiceMade) {
          setShowOnboarding(true);
        }
      })
      .catch((err) => console.error("SW registration failed", err));
  }, [status, pathname]);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type === "NAVIGATE" && event.data.url) {
        router.push(event.data.url);
      }
      if (event.data?.type === "PUSH_RECEIVED") {
        window.dispatchEvent(new Event("taskflow:push-received"));
      }
    };
    navigator.serviceWorker.addEventListener("message", handleMessage);
    return () => navigator.serviceWorker.removeEventListener("message", handleMessage);
  }, [router]);

  const handleChoice = async (granted: boolean) => {
    if (granted && registration) {
      setLoading(true);
      try {
        const permission = await Notification.requestPermission();
        if (permission === "granted") {
          await syncSubscription(registration);
          toast.success("Da kich hoat thong bao!");
        }
      } catch (err) {
        console.error("Subscription failed", err);
        toast.error("Khong the kich hoat thong bao. Hay thu lai.");
      } finally {
        setLoading(false);
      }
    }
    localStorage.setItem("notification_choice_made", "true");
    setShowOnboarding(false);
  };

  if (!showOnboarding) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 10000,
        backgroundColor: "rgba(0, 0, 0, 0.6)",
        backdropFilter: "blur(12px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
      }}
    >
      <div
        style={{
          backgroundColor: "#fff",
          width: "100%",
          maxWidth: "320px",
          borderRadius: "24px",
          overflow: "hidden",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.5)",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <div style={{ padding: "36px 28px 22px", textAlign: "center" }}>
          <div style={{ fontSize: "44px", marginBottom: "16px" }}>🔔</div>
          <h2 style={{ fontSize: "19px", fontWeight: 700, color: "#111827", lineHeight: 1.3, marginBottom: "10px" }}>
            Bật thông báo trên thiết bị này
          </h2>
          <p style={{ fontSize: "14px", color: "#4b5563", lineHeight: 1.55, marginBottom: "10px" }}>
            Bạn sẽ nhận chuông ngay khi có nhiệm vụ mới, lịch họp,
            <br />
            phản hồi từ đồng nghiệp hoặc nhắc hạn công việc.
          </p>
          <p style={{ fontSize: "12px", color: "#6b7280", lineHeight: 1.5, marginBottom: "8px" }}>
            Khuyến nghị bật để không bỏ lỡ những việc quan trọng.
          </p>
          <p style={{ fontSize: "11px", color: "#9ca3af", fontStyle: "italic", lineHeight: 1.5 }}>
            Nếu lỡ từ chối, bạn có thể bật lại trong phần
            <br />
            Cài đặt của trình duyệt hoặc Cài đặt ứng dụng trên điện thoại.
          </p>
        </div>

        <div style={{ display: "flex", flexDirection: "column", borderTop: "1px solid #f3f4f6" }}>
          <button
            onClick={() => handleChoice(true)}
            disabled={loading}
            style={{
              width: "100%",
              padding: "16px 0",
              fontSize: "17px",
              fontWeight: 600,
              color: "#007AFF",
              backgroundColor: "transparent",
              border: "none",
              borderBottom: "1px solid #f3f4f6",
              cursor: "pointer",
            }}
          >
            {loading ? "Đang xử lý..." : "Bật thông báo"}
          </button>

          <button
            onClick={() => handleChoice(false)}
            disabled={loading}
            style={{
              width: "100%",
              padding: "16px 0",
              fontSize: "17px",
              fontWeight: 500,
              color: "#6b7280",
              backgroundColor: "transparent",
              border: "none",
              cursor: "pointer",
            }}
          >
            Để sau
          </button>
        </div>
      </div>
    </div>
  );
}

"use client";
import { useState, useEffect } from "react";
import { Bell, BellOff, BellRing, Smartphone } from "lucide-react";
import toast from "react-hot-toast";

export default function PushNotificationButton() {
  const [status, setStatus] = useState<"idle" | "loading" | "subscribed" | "denied" | "unsupported">("idle");

  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.replace(/"/g, '') ?? '';

  const urlBase64ToUint8Array = (base64String: string) => {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  };

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      setStatus("unsupported");
      return;
    }

    if (Notification.permission === "granted") {
      setStatus("subscribed");
    } else if (Notification.permission === "denied") {
      setStatus("denied");
    }
  }, []);

  const handleSubscribe = async () => {
    if (status === "subscribed") {
      toast.success("Bạn đã đăng ký nhận thông báo!");
      return;
    }

    setStatus("loading");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus("denied");
        toast.error("Bạn đã từ chối quyền thông báo.");
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      });

      const response = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...subscription.toJSON(),
          deviceLabel: `${navigator.platform || 'device'} - ${navigator.userAgent.includes('CriOS') || navigator.userAgent.includes('Chrome') ? 'Chrome' : navigator.userAgent.includes('Edg') ? 'Edge' : navigator.userAgent.includes('Safari') ? 'Safari' : 'Browser'}`,
        }),
      });

      if (response.ok) {
        setStatus("subscribed");
        toast.success("Đã kích hoạt thông báo đẩy trên điện thoại! 🎉");
      } else {
        throw new Error("Failed to store subscription");
      }
    } catch (error) {
      console.error("Subscription error:", error);
      setStatus("idle");
      toast.error("Không thể kích hoạt thông báo. Hãy thử lại.");
    }
  };

  if (status === "unsupported") return null;

  return (
    <button
      onClick={handleSubscribe}
      disabled={status === "loading"}
      className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-all border ${
        status === "subscribed"
          ? "bg-green-500/10 border-green-500/50 text-green-400"
          : status === "denied"
          ? "bg-red-500/10 border-red-500/50 text-red-400"
          : "bg-blue-600 hover:bg-blue-700 text-white border-transparent shadow-lg shadow-blue-900/20"
      }`}
    >
      {status === "loading" ? (
        <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
      ) : status === "subscribed" ? (
        <BellRing className="w-5 h-5" />
      ) : status === "denied" ? (
        <BellOff className="w-5 h-5" />
      ) : (
        <Bell className="w-5 h-5" />
      )}
      <span className="text-sm font-medium">
        {status === "loading"
          ? "Đang xử lý..."
          : status === "subscribed"
          ? "Đã bật thông báo"
          : status === "denied"
          ? "Bị chặn thông báo"
          : "Bật thông báo điện thoại"}
      </span>
    </button>
  );
}

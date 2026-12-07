"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./notifications.module.css";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { Bell, Eye, Mail } from "lucide-react";
import toast from "react-hot-toast";

interface Notification {
  id: string;
  content: string;
  isRead: boolean;
  taskId?: string | null;
  type?: string;
  actionLinkId?: string | null;
  createdAt: string;
}

interface NotificationBellProps {
  onSelectTask?: (taskId: string) => void;
}

export default function NotificationBell({ onSelectTask }: NotificationBellProps) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [dailyBriefingEnabled, setDailyBriefingEnabled] = useState<boolean>(true);
  const [prefLoaded, setPrefLoaded] = useState<boolean>(false);
  const [prefSaving, setPrefSaving] = useState<boolean>(false);
  const [isAdminUser, setIsAdminUser] = useState<boolean>(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const { t, language } = useLanguage();

  const syncAppBadge = async (unreadCount: number) => {
    try {
      if (typeof navigator === "undefined") return;
      if (unreadCount > 0 && "setAppBadge" in navigator) {
        await navigator.setAppBadge(unreadCount);
        return;
      }
      if ("clearAppBadge" in navigator) {
        await navigator.clearAppBadge();
      }
    } catch (error) {
      console.error("Failed to sync app badge", error);
    }
  };

  const fetchNotifications = async () => {
    try {
      const res = await fetch("/api/notifications");
      if (res.ok) {
        const data = await res.json();
        setNotifications(Array.isArray(data) ? data : []);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchPreferences = async () => {
    try {
      const res = await fetch("/api/users/preferences");
      if (res.ok) {
        const data = await res.json();
        const adminAccount =
          String(data?.role || "").trim().toLowerCase() === "admin" ||
          String(data?.pvcRole || "").trim().toLowerCase() === "admin";
        setIsAdminUser(adminAccount);
        setDailyBriefingEnabled(
          adminAccount
            ? false
            : Boolean(data?.weeklyBriefingEnabled ?? data?.dailyBriefingEnabled ?? true)
        );
        setPrefLoaded(true);
      }
    } catch (e) {
      console.error("Failed to load notification preferences", e);
    }
  };

  const handleToggleDailyBriefing = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (prefSaving || isAdminUser) return;

    const nextValue = !dailyBriefingEnabled;
    setDailyBriefingEnabled(nextValue);
    setPrefSaving(true);

    try {
      const res = await fetch("/api/users/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weeklyBriefingEnabled: nextValue }),
      });

      if (!res.ok) {
        throw new Error("Failed to update preference");
      }

      const updated = await res.json();
      const confirmed = Boolean(updated?.weeklyBriefingEnabled ?? updated?.dailyBriefingEnabled);
      setDailyBriefingEnabled(confirmed);
      toast.success(
        confirmed
          ? t.notifications.dailyBriefingEnabledToast
          : t.notifications.dailyBriefingDisabledToast
      );
    } catch (err) {
      console.error(err);
      setDailyBriefingEnabled(!nextValue);
      toast.error(t.notifications.updatePrefError);
    } finally {
      setPrefSaving(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
    fetchPreferences();
    
    // Dynamic polling: 60s if Web Push is active, 15s fallback
    const isPushGranted = typeof window !== "undefined" && "Notification" in window && window.Notification.permission === "granted";
    const pollingMs = isPushGranted ? 60000 : 15000;

    const interval = setInterval(fetchNotifications, pollingMs);
    window.addEventListener("taskflow:push-received", fetchNotifications);
    return () => {
      clearInterval(interval);
      window.removeEventListener("taskflow:push-received", fetchNotifications);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    void syncAppBadge(notifications.filter((notification) => !notification.isRead).length);
  }, [notifications]);

  const handleMarkAsRead = async (id: string, isRead: boolean) => {
    if (isRead) return;
    setNotifications((current) => current.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
    } catch (e) {
      console.error(e);
    }
  };

  const handleOpenNotificationTarget = async (e: React.MouseEvent, notif: Notification) => {
    e.stopPropagation();
    await handleMarkAsRead(notif.id, notif.isRead);
    if (notif.taskId && onSelectTask) {
      setIsOpen(false);
      onSelectTask(notif.taskId);
      return;
    }
    if (notif.type === "MEETING_INVITE" && notif.actionLinkId) {
      setIsOpen(false);
      window.location.href = `/dashboard/calendar?eventId=${encodeURIComponent(notif.actionLinkId)}`;
    }
  };

  const handleSwapAction = async (e: React.MouseEvent, notif: Notification, action: "APPROVE" | "REJECT") => {
    e.stopPropagation();
    if (!notif.actionLinkId) return;
    try {
      const res = await fetch("/api/calendar/swaps", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ swapRequestId: notif.actionLinkId, action }),
      });
      if (res.ok) {
        handleMarkAsRead(notif.id, notif.isRead);
        alert(action === "APPROVE" ? "Room swap approved and completed!" : "Room swap rejected.");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleClearRead = async () => {
    try {
      setNotifications((current) => current.filter((n) => !n.isRead));
      await fetch("/api/notifications", { method: "DELETE" });
    } catch (e) {
      console.error(e);
    }
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className={styles.wrapper} ref={dropdownRef}>
      <button
        className={styles.bellBtn}
        onClick={() => setIsOpen((open) => !open)}
        title={t.notifications.title}
        aria-label={t.notifications.title}
      >
        <Bell size={22} strokeWidth={2.25} />
        {unreadCount > 0 && (
          <span className={styles.badge}>
            {unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className={styles.dropdown}>
          <div className={styles.header}>
            <span>{t.notifications.title}</span>
            <button onClick={handleClearRead} className={styles.clearBtn} title={t.notifications.clearRead}>
              {t.notifications.clearRead}
            </button>
          </div>

          <div className={styles.prefRow} onClick={(e) => e.stopPropagation()}>
            <div className={styles.prefInfo}>
              <Mail size={16} strokeWidth={2.1} className={styles.prefIcon} />
              <div>
                <div className={styles.prefTitle}>{t.notifications.dailyBriefingTitle}</div>
                <div className={styles.prefDesc}>
                  {isAdminUser ? t.notifications.dailyBriefingAdminHint : t.notifications.dailyBriefingDesc}
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={dailyBriefingEnabled}
              aria-label={t.notifications.dailyBriefingTitle}
              disabled={!prefLoaded || prefSaving || isAdminUser}
              onClick={handleToggleDailyBriefing}
              className={`${styles.switchBtn} ${dailyBriefingEnabled ? styles.switchBtnOn : ""}`}
            >
              <span className={styles.switchThumb} />
            </button>
          </div>

          <div className={styles.list}>
            {notifications.length === 0 ? (
              <div className={styles.empty}>{t.notifications.allCaughtUp}</div>
            ) : (
              notifications.map((notif) => (
                <div
                  key={notif.id}
                  onClick={() => handleMarkAsRead(notif.id, notif.isRead)}
                  className={`${styles.item} ${notif.isRead ? styles.read : ""}`}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: "0.5rem" }}>
                    <p style={{ margin: 0, fontSize: "0.9rem", color: notif.isRead ? "var(--eq-text-secondary)" : "var(--eq-text-primary)", fontWeight: notif.isRead ? "normal" : "600", flex: 1 }}>
                      {!notif.isRead && <span style={{ color: "var(--eq-primary)", marginRight: "6px" }}>•</span>}
                      {notif.content}
                    </p>
                    {(notif.taskId || (notif.type === "MEETING_INVITE" && notif.actionLinkId)) && (
                      <button
                        type="button"
                        onClick={(e) => handleOpenNotificationTarget(e, notif)}
                        title={notif.taskId ? "Open task" : "Open meeting"}
                        aria-label={notif.taskId ? "Open task" : "Open meeting"}
                        className={styles.viewBtn}
                      >
                        <Eye size={16} strokeWidth={2.2} />
                      </button>
                    )}
                  </div>

                  {notif.type === "SWAP_REQUEST" && !notif.isRead && (
                    <div style={{ marginTop: "0.8rem", display: "flex", gap: "0.5rem" }}>
                      <button onClick={(e) => handleSwapAction(e, notif, "APPROVE")} className={styles.approveBtn}>Approve</button>
                      <button onClick={(e) => handleSwapAction(e, notif, "REJECT")} className={styles.rejectBtn}>Reject</button>
                    </div>
                  )}

                  <span className={styles.time}>
                    {new Date(notif.createdAt).toLocaleDateString(language === "vi" ? "vi-VN" : "en-US")} {new Date(notif.createdAt).toLocaleTimeString(language === "vi" ? "vi-VN" : "en-US")}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

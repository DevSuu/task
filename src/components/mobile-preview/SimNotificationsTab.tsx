"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck, LogOut, Mail, ShieldCheck, Trash2, User as UserIcon } from "lucide-react";
import styles from "./iphone-simulator.module.css";
import { formatShortDateTime, mobileRequest, type ApiTrace } from "./api";
import type { MobileUser, NotificationItem, UserPreferences } from "./types";

interface Props {
  token: string;
  user: MobileUser | null;
  onUnreadCountChange: (count: number) => void;
  onSignOut: () => void;
  onTrace: (trace: ApiTrace) => void;
  onUnauthorized: () => void;
  onToast: (msg: string, tone?: "success" | "error") => void;
}

export function SimNotificationsTab({
  token,
  user,
  onUnreadCountChange,
  onSignOut,
  onTrace,
  onUnauthorized,
  onToast,
}: Props) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [prefs, setPrefs] = useState<UserPreferences | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [notifData, prefData] = await Promise.all([
        mobileRequest<NotificationItem[] | { notifications?: NotificationItem[] }>(
          "/api/notifications?limit=30",
          { token, onTrace, onUnauthorized },
        ),
        mobileRequest<UserPreferences>("/api/users/preferences", {
          token,
          onTrace,
          onUnauthorized,
        }),
      ]);
      const list = Array.isArray(notifData)
        ? notifData
        : Array.isArray(notifData.notifications)
          ? notifData.notifications
          : [];
      setNotifications(list);
      onUnreadCountChange(list.filter((n) => !n.isRead).length);
      setPrefs(prefData);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Không tải được thông báo", "error");
    } finally {
      setLoading(false);
    }
  }, [token, onTrace, onUnauthorized, onToast, onUnreadCountChange]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleMarkRead = async (id: string) => {
    try {
      await mobileRequest("/api/notifications", {
        method: "PATCH",
        token,
        body: { id },
        onTrace,
        onUnauthorized,
      });
      setNotifications((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, isRead: true } : n));
        onUnreadCountChange(next.filter((n) => !n.isRead).length);
        return next;
      });
    } catch {
      // ignore
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await mobileRequest("/api/notifications", {
        method: "PATCH",
        token,
        body: { markAllRead: true },
        onTrace,
        onUnauthorized,
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      onUnreadCountChange(0);
      onToast("Đã đánh dấu tất cả đã đọc", "success");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Lỗi đánh dấu đã đọc", "error");
    }
  };

  const handleClearNotifications = async () => {
    try {
      await mobileRequest("/api/notifications", {
        method: "DELETE",
        token,
        onTrace,
        onUnauthorized,
      });
      setNotifications([]);
      onUnreadCountChange(0);
      onToast("Đã dọn dẹp thông báo", "success");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Không xóa được thông báo", "error");
    }
  };

  const handleToggleWeekly = async () => {
    const nextVal = !(prefs?.weeklyBriefingEnabled ?? false);
    try {
      const updated = await mobileRequest<UserPreferences>("/api/users/preferences", {
        method: "PATCH",
        token,
        body: { weeklyBriefingEnabled: nextVal },
        onTrace,
        onUnauthorized,
      });
      setPrefs(updated);
      onToast(
        nextVal ? "Đã bật email nhắc việc Thứ 2 hàng tuần" : "Đã tắt email nhắc việc hàng tuần",
        "success",
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Không cập nhật được cài đặt", "error");
    }
  };

  return (
    <>
      <div className={styles.navHeader}>
        <div className={styles.navTitle}>Thông báo & Hồ sơ</div>
        <button type="button" className={styles.navActionBtn} onClick={() => void handleMarkAllRead()}>
          <CheckCheck size={14} /> Đọc hết
        </button>
      </div>

      <div className={styles.viewport}>
        {user && (
          <div className={styles.card}>
            <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 14,
                  background: "rgba(249,115,22,0.18)",
                  border: "1px solid rgba(249,115,22,0.4)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#fb923c",
                }}
              >
                <UserIcon size={22} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 800, color: "#fff" }}>{user.name}</div>
                <div style={{ fontSize: 12, color: "#94a3b8", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {user.email}
                </div>
                <div style={{ display: "flex", gap: 6, marginTop: 5, flexWrap: "wrap" }}>
                  <span className={styles.pill} style={{ background: "rgba(56,189,248,0.16)", color: "#38BDF8" }}>
                    <ShieldCheck size={11} /> {user.role}
                  </span>
                  {user.department && (
                    <span className={styles.pill} style={{ background: "rgba(52,211,153,0.16)", color: "#34D399" }}>
                      {user.department}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                marginTop: 12,
                paddingTop: 11,
                borderTop: "1px solid rgba(255,255,255,0.08)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Mail size={16} color="#FBBF24" />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>Nhắc việc tuần qua Email</div>
                  <div style={{ fontSize: 11, color: "#94a3b8" }}>Gửi sáng Thứ 2 (08:00)</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleToggleWeekly()}
                style={{
                  width: 46,
                  height: 26,
                  borderRadius: 999,
                  border: "none",
                  padding: 3,
                  background: prefs?.weeklyBriefingEnabled ? "#34D399" : "#334155",
                  cursor: "pointer",
                  display: "flex",
                  justifyContent: prefs?.weeklyBriefingEnabled ? "flex-end" : "flex-start",
                  transition: "all 0.15s ease",
                }}
                aria-label="Toggle weekly briefing email"
              >
                <span
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: "50%",
                    background: "#ffffff",
                  }}
                />
              </button>
            </div>
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 2px" }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: "#cbd5e1", display: "flex", alignItems: "center", gap: 6 }}>
            <Bell size={14} color="#F97316" /> Hộp thư thông báo ({notifications.length})
          </span>
          {notifications.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClearNotifications()}
              style={{
                background: "none",
                border: "none",
                color: "#F87171",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <Trash2 size={12} /> Dọn sạch
            </button>
          )}
        </div>

        {loading ? (
          <div style={{ textAlign: "center", padding: 24, color: "#94a3b8", fontSize: 13 }}>
            Đang tải thông báo...
          </div>
        ) : notifications.length === 0 ? (
          <div className={styles.card} style={{ textAlign: "center", color: "#94a3b8", fontSize: 13 }}>
            Không có thông báo mới nào.
          </div>
        ) : (
          notifications.map((n) => (
            <div
              key={n.id}
              className={styles.card}
              onClick={() => {
                if (!n.isRead) void handleMarkRead(n.id);
              }}
              style={{
                cursor: "pointer",
                borderColor: n.isRead ? "rgba(255,255,255,0.08)" : "rgba(249,115,22,0.45)",
                background: n.isRead ? "#161b2d" : "rgba(249,115,22,0.08)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: n.isRead ? "#94a3b8" : "#fb923c" }}>
                  {n.title || "Thông báo hệ thống"}
                </span>
                <span style={{ fontSize: 11, color: "#94a3b8" }}>{formatShortDateTime(n.createdAt)}</span>
              </div>
              <div style={{ fontSize: 13, color: "#f1f5f9", lineHeight: 1.45 }}>{n.message}</div>
            </div>
          ))
        )}

        <button
          type="button"
          className={styles.secondaryBtn}
          style={{ borderColor: "rgba(248,113,113,0.35)", color: "#F87171", marginTop: 4 }}
          onClick={onSignOut}
        >
          <LogOut size={14} /> Đăng xuất khỏi Simulator
        </button>
      </div>
    </>
  );
}

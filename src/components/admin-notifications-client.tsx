"use client";

import React from "react";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { NotificationPreferences } from "@/components/notification-preferences";
import type { NotificationRecord, NotificationPreference, Profile } from "@/lib/types";

interface AdminNotificationsClientProps {
  notifications: NotificationRecord[];
  profiles: Profile[];
  preferences: NotificationPreference[];
}

export function AdminNotificationsClient({ notifications, profiles, preferences }: AdminNotificationsClientProps) {
  const { t, language } = useLanguage();

  const formatPurpose = (purpose: string) => {
    if (language !== "vi") return purpose.replace(/_/g, " ");
    switch (purpose) {
      case "booking_created":
        return "Đặt lịch mượn máy";
      case "sos":
        return "Cảnh báo khẩn cấp SOS";
      case "maintenance":
        return "Đến hạn bảo trì";
      case "waitlist":
        return "Trống ca (Hàng chờ)";
      default:
        return purpose.replace(/_/g, " ");
    }
  };

  const formatStatus = (st: string) => {
    if (language !== "vi") return st;
    switch (st) {
      case "sent":
        return "Đã gửi";
      case "queued":
        return "Đã xếp hàng";
      case "test_recorded":
        return "Đã kiểm thử";
      default:
        return st;
    }
  };

  return (
    <>
      <div className="eq-title-section">
        <h1 className="eq-title">{t.equipment.notificationsTitle}</h1>
        <p className="eq-subtitle">{t.equipment.notificationsSubtitle}</p>
      </div>
      <div style={{ marginBottom: "1.5rem" }}>
        <NotificationPreferences users={profiles} preferences={preferences} />
      </div>
      <div className="eq-table-wrapper">
        <table className="eq-table">
          <thead>
            <tr>
              <th className="eq-table-th">{t.equipment.created}</th>
              <th className="eq-table-th">{t.equipment.purpose}</th>
              <th className="eq-table-th">{t.equipment.toCC}</th>
              <th className="eq-table-th">{t.equipment.recipient}</th>
              <th className="eq-table-th">{t.equipment.status}</th>
            </tr>
          </thead>
          <tbody>
            {notifications.map((notification) => {
              const matchedProfile = notification.userId
                ? profiles.find((p) => p.id === notification.userId)
                : undefined;
              const recipientDisplay = matchedProfile
                ? `${matchedProfile.fullName} (${matchedProfile.email})`
                : notification.recipient && notification.recipient !== "unknown@system.local"
                ? notification.recipient
                : language === "vi"
                ? "Hệ thống nội bộ"
                : "System recipient";

              return (
                <tr key={notification.id} className="eq-table-tr">
                  <td className="eq-table-td" style={{ fontFamily: "var(--eq-font-mono)", fontSize: "0.8rem" }}>
                    {new Date(notification.createdAt).toLocaleString(language === "vi" ? "vi-VN" : "en-US")}
                  </td>
                  <td className="eq-table-td font-medium">{formatPurpose(notification.purpose)}</td>
                  <td className="eq-table-td font-medium" style={{ textTransform: "uppercase", color: "#f97316" }}>
                    {notification.recipientRole}
                  </td>
                  <td className="eq-table-td">{recipientDisplay}</td>
                  <td className="eq-table-td" style={{ fontFamily: "var(--eq-font-mono)", fontSize: "0.8rem", color: "#34d399" }}>
                    {formatStatus(notification.providerStatus)}
                  </td>
                </tr>
              );
            })}
            {notifications.length === 0 && (
              <tr>
                <td className="eq-booking-empty" style={{ padding: "2rem", textAlign: "center" }} colSpan={5}>
                  {t.equipment.noNotificationsYet || "Chưa có nhật ký thông báo nào."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

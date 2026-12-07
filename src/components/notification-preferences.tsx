"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BellRing, Send } from "lucide-react";
import toast from "react-hot-toast";
import type { NotificationPreference, Profile } from "@/lib/types";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export function NotificationPreferences({ users, preferences }: { users: Profile[]; preferences: NotificationPreference[] }) {
  const { t, language } = useLanguage();
  const router = useRouter();
  const [selectedUserId, setSelectedUserId] = useState(users[0]?.id ?? "");
  const [message, setMessage] = useState("");
  const current = preferences.find((preference) => preference.userId === selectedUserId);
  const [pushEnabled, setPushEnabled] = useState(current?.pushEnabled ?? false);
  const [emailEnabled, setEmailEnabled] = useState(current?.emailEnabled ?? true);
  const [smsUrgentOnly, setSmsUrgentOnly] = useState(current?.smsUrgentOnly ?? true);

  function selectUser(userId: string) {
    const next = preferences.find((preference) => preference.userId === userId);
    setSelectedUserId(userId);
    setPushEnabled(next?.pushEnabled ?? false);
    setEmailEnabled(next?.emailEnabled ?? true);
    setSmsUrgentOnly(next?.smsUrgentOnly ?? true);
    setMessage("");
  }

  async function save() {
    setMessage(t.equipment.notifPrefSaving || "Saving...");
    const response = await fetch("/api/notifications/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: selectedUserId, pushEnabled, emailEnabled, smsUrgentOnly }),
    });
    if (response.ok) {
      const okMsg = t.equipment.notifPrefSaved || "Đã lưu cấu hình thông báo.";
      setMessage(okMsg);
      toast.success(okMsg);
      router.refresh();
    } else {
      const failMsg = t.equipment.notifPrefSaveFailed || "Không thể lưu cấu hình thông báo.";
      setMessage(failMsg);
      toast.error(failMsg);
    }
  }

  async function test() {
    setMessage(language === "vi" ? "Đang gửi thử nghiệm..." : "Sending test...");
    const response = await fetch("/api/notifications/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: selectedUserId }),
    });
    if (response.ok) {
      const okMsg = t.equipment.notifPrefTestSent || "Đã ghi nhận thông báo thử nghiệm vào nhật ký kiểm toán.";
      setMessage(okMsg);
      toast.success(okMsg);
      router.refresh();
    } else {
      const failMsg = t.equipment.notifPrefTestFailed || "Không thể gửi thử nghiệm thông báo.";
      setMessage(failMsg);
      toast.error(failMsg);
    }
  }

  return (
    <section className="eq-panel">
      <div className="eq-panel-title-bar">
        <h2 className="eq-panel-title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <BellRing className="eq-nav-icon" />
          {t.equipment.notifPrefTitle || "Notification Preferences"}
        </h2>
      </div>
      <div style={{ display: 'grid', gap: '1rem', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', marginTop: '1rem' }}>
        <label className="eq-form-label">
          {t.equipment.notifPrefUser || "User"}
          <select value={selectedUserId} onChange={(event) => selectUser(event.target.value)} className="eq-select" style={{ marginTop: '0.375rem' }}>
            {users.map((user) => (
              <option key={user.id} value={user.id} className="bg-[#1a1d2d]">
                {user.fullName} ({user.email}) - {user.role.replace("_", " ")}
              </option>
            ))}
          </select>
        </label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <label className="eq-checkbox-label">
            <input type="checkbox" checked={pushEnabled} onChange={(event) => setPushEnabled(event.target.checked)} className="eq-checkbox" />
            <span>{t.equipment.notifPrefPhone || "Phone push"}</span>
          </label>
          <label className="eq-checkbox-label">
            <input type="checkbox" checked={emailEnabled} onChange={(event) => setEmailEnabled(event.target.checked)} className="eq-checkbox" />
            <span>{t.equipment.notifPrefEmail || "Email"}</span>
          </label>
          <label className="eq-checkbox-label">
            <input type="checkbox" checked={smsUrgentOnly} onChange={(event) => setSmsUrgentOnly(event.target.checked)} className="eq-checkbox" />
            <span>{t.equipment.notifPrefSms || "SMS for urgent alerts only"}</span>
          </label>
        </div>
      </div>
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '1.25rem' }}>
        <button onClick={save} className="eq-btn-primary" style={{ width: 'auto' }}>{t.equipment.notifPrefSave || "Save preferences"}</button>
        <button onClick={test} className="eq-btn-banner-action secondary" style={{ minHeight: '2.5rem' }}>
          <Send style={{ width: '1rem', height: '1rem', color: '#f97316' }} />
          {t.equipment.notifPrefTest || "Test notification"}
        </button>
      </div>
      {message && <p className="eq-quote" style={{ marginTop: '0.75rem', borderColor: 'rgba(249, 115, 22, 0.2)', color: '#f97316', fontWeight: 600 }}>{message}</p>}
    </section>
  );
}

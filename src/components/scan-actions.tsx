"use client";

import { useState } from "react";
import { Bell, Smartphone } from "lucide-react";

export function InstallAndNotifyActions({ userId }: { userId: string }) {
  const [message, setMessage] = useState("");

  async function enableNotifications() {
    setMessage("Đang lưu cấu hình thông báo...");
    const response = await fetch("/api/notifications/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, pushEnabled: true, emailEnabled: true, smsUrgentOnly: true }),
    });
    setMessage(response.ok ? "✓ Đã kích hoạt thông báo trên điện thoại cho tài khoản này thành công." : "⚠ Không thể kích hoạt thông báo.");
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', width: '100%' }}>
      <button
        type="button"
        onClick={() => setMessage("Mở menu trình duyệt trên điện thoại của bạn và chọn 'Thêm vào màn hình chính' (Add to Home Screen). Sau đó bật thông báo.")}
        className="eq-btn-primary"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', minHeight: '2.5rem', backgroundColor: 'rgba(255, 255, 255, 0.05)', borderColor: 'rgba(255, 255, 255, 0.1)', color: '#e2e8f0', cursor: 'pointer', fontSize: '0.75rem' }}
      >
        <Smartphone style={{ width: '1rem', height: '1rem' }} />
        Thêm vào điện thoại
      </button>
      <button
        type="button"
        onClick={enableNotifications}
        className="eq-btn-primary"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', minHeight: '2.5rem', cursor: 'pointer', fontSize: '0.75rem' }}
      >
        <Bell style={{ width: '1rem', height: '1rem' }} />
        Kích hoạt thông báo
      </button>
      {message && (
        <p 
          className="eq-quote" 
          style={{ 
            gridColumn: '1 / -1', 
            marginTop: '0.5rem', 
            fontSize: '0.75rem', 
            padding: '0.75rem', 
            borderColor: 'rgba(249, 115, 22, 0.2)', 
            color: '#f97316', 
            fontWeight: 600, 
            lineHeight: '1.4' 
          }}
        >
          {message}
        </p>
      )}
    </div>
  );
}

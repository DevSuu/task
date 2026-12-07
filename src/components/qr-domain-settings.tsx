"use client";

import { useState } from "react";
import { Globe2, Save } from "lucide-react";
import toast from "react-hot-toast";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export function QrDomainSettings({ initialQrBaseUrl }: { initialQrBaseUrl: string }) {
  const { language } = useLanguage();
  const [qrBaseUrl, setQrBaseUrl] = useState(initialQrBaseUrl);
  const [message, setMessage] = useState("");

  async function save() {
    setMessage(language === "vi" ? "Đang lưu tên miền..." : "Saving...");
    const response = await fetch("/api/admin/settings/qr", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ qrBaseUrl }),
    });
    const body = await response.json().catch(() => ({}));

    if (!response.ok) {
      const err = body.error ?? (language === "vi" ? "Không thể lưu tên miền QR." : "Unable to save QR domain.");
      setMessage(err);
      toast.error(err);
      return;
    }

    const okMsg =
      language === "vi"
        ? "Đã lưu thành công! Làm mới trang để tạo lại ảnh mã QR với tên miền mới."
        : "Saved. Refresh this page to regenerate every QR label with the new domain.";
    setMessage(okMsg);
    toast.success(okMsg);
  }

  return (
    <section className="eq-panel" style={{ marginTop: "2rem" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div className="eq-panel-title-bar">
            <h2 className="eq-panel-title" style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <Globe2 className="eq-nav-icon" />
              {language === "vi" ? "Cấu hình Tên miền Mã QR" : "QR Domain Settings"}
            </h2>
          </div>
          <p className="eq-subtitle" style={{ fontSize: "0.78rem", marginTop: 0 }}>
            {language === "vi"
              ? "Tên miền gốc được nhúng vào toàn bộ ảnh mã QR thiết bị (khuyến nghị: https://qr.i4t.pro.vn). Mã token của từng máy vẫn được giữ nguyên."
              : "Base URL encoded into all generated machine QR labels. Machine QR tokens remain unchanged."}
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", alignItems: "center" }}>
          <input
            value={qrBaseUrl}
            onChange={(event) => setQrBaseUrl(event.target.value)}
            placeholder="https://qr.i4t.pro.vn"
            className="eq-input"
            style={{ flex: 1, minWidth: "240px" }}
          />
          <button
            type="button"
            onClick={save}
            className="eq-btn-primary"
            style={{ width: "auto", display: "inline-flex", alignItems: "center", gap: "0.5rem", cursor: "pointer" }}
          >
            <Save style={{ width: "1rem", height: "1rem" }} />
            <span>{language === "vi" ? "Lưu tên miền" : "Save domain"}</span>
          </button>
        </div>
      </div>
      {message && (
        <p className="eq-quote" style={{ marginTop: "0.75rem", borderColor: "rgba(249, 115, 22, 0.25)", color: "#fb923c", fontWeight: 600 }}>
          {message}
        </p>
      )}
      <p className="eq-subtitle" style={{ fontSize: "0.72rem", color: "#64748b", marginTop: "0.75rem" }}>
        {language === "vi"
          ? "Lưu ý: Các nhãn giấy đã in trước đó chứa tên miền cũ không tự thay đổi trên giấy; hãy in lại tem nhãn nếu bạn đổi sang tên miền mới."
          : "Already printed labels retain the old URL; reprint labels after changing the QR domain."}
      </p>
    </section>
  );
}

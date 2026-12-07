"use client";

import { Copy, Printer } from "lucide-react";
import toast from "react-hot-toast";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export function QrCopyButton({ value }: { value: string }) {
  const { language } = useLanguage();
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard.writeText(value);
        toast.success(language === "vi" ? "Đã sao chép đường dẫn QR!" : "Copied QR link!");
      }}
      className="eq-btn-banner-action secondary"
      style={{
        minHeight: "2rem",
        padding: "0 0.75rem",
        fontSize: "0.75rem",
        display: "inline-flex",
        alignItems: "center",
        gap: "0.4rem",
        cursor: "pointer",
      }}
    >
      <Copy style={{ width: "0.85rem", height: "0.85rem" }} />
      <span>{language === "vi" ? "Sao chép link" : "Copy link"}</span>
    </button>
  );
}

export function PrintButton() {
  const { language } = useLanguage();
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="eq-btn-banner-action secondary"
      style={{
        minHeight: "2.5rem",
        padding: "0 1rem",
        fontSize: "0.82rem",
        display: "inline-flex",
        alignItems: "center",
        gap: "0.45rem",
        cursor: "pointer",
        borderColor: "rgba(56, 189, 248, 0.35)",
        color: "#38bdf8",
      }}
    >
      <Printer style={{ width: "0.95rem", height: "0.95rem" }} />
      <span>{language === "vi" ? "In tem nhãn QR" : "Print QR Labels"}</span>
    </button>
  );
}

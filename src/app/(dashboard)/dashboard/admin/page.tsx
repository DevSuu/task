"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { useLanguage } from "@/lib/i18n/LanguageContext";

type Locale = "en" | "vi";
type TextPayload = {
  defaults: Record<Locale, Record<string, string>>;
  overrides: Record<Locale, Record<string, string>>;
};

export default function AdminPage() {
  const { data: session, status } = useSession();
  const { t, refreshTexts } = useLanguage();
  const [payload, setPayload] = useState<TextPayload | null>(null);
  const [locale, setLocale] = useState<Locale>("vi");
  const [query, setQuery] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const loadTexts = useCallback(async (activeLocale: Locale = locale) => {
    const res = await fetch(`/api/admin/ui-text?t=${Date.now()}`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setPayload(data);
      setDrafts(data.overrides?.[activeLocale] || {});
    }
  }, [locale]);

  useEffect(() => {
    if (status === "authenticated" && session?.user?.role === "Admin") {
      const timer = window.setTimeout(() => {
        loadTexts().catch(() => setMessage(t.admin.loadFailed));
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [status, session?.user?.role, loadTexts, t]);

  useEffect(() => {
    if (!payload) return;
    const timer = window.setTimeout(() => setDrafts(payload.overrides?.[locale] || {}), 0);
    return () => window.clearTimeout(timer);
  }, [locale, payload]);

  const rows = useMemo(() => {
    if (!payload) return [];
    const needle = query.trim().toLowerCase();
    return Object.entries(payload.defaults[locale])
      .filter(([key, value]) => {
        if (!needle) return true;
        return key.toLowerCase().includes(needle) || value.toLowerCase().includes(needle) || (drafts[key] || "").toLowerCase().includes(needle);
      })
      .slice(0, 250);
  }, [payload, locale, query, drafts]);

  const saveText = async (key: string) => {
    if (!payload) return;
    setSavingKey(key);
    setMessage("");
    try {
      const res = await fetch("/api/admin/ui-text", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale, key, value: drafts[key] ?? "" }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || t.admin.saveFailed);
      setPayload({ ...payload, overrides: data.overrides });
      await refreshTexts();
      setMessage(t.admin.savedMessage);
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : t.admin.saveFailed);
    } finally {
      setSavingKey(null);
    }
  };

  if (status === "loading") {
    return <div style={{ padding: "2rem", color: "#94a3b8" }}>{t.common.loading}</div>;
  }

  if (session?.user?.role !== "Admin") {
    return <div style={{ padding: "2rem", color: "#ef4444" }}>{t.admin.forbidden}</div>;
  }

  return (
    <div style={{ padding: "1rem", color: "#e2e8f0", overflow: "auto", boxSizing: "border-box" }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "0.75rem", alignItems: "center", marginBottom: "1rem" }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "1.45rem" }}>{t.admin.title}</h1>
          <p style={{ margin: "0.35rem 0 0", color: "#94a3b8", fontSize: "0.9rem" }}>
            {t.admin.subtitle}
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.5rem", flexShrink: 0 }}>
          {(["vi", "en"] as Locale[]).map((item) => (
            <button
              key={item}
              onClick={() => setLocale(item)}
              style={{ border: "1px solid #334155", background: locale === item ? "#f97316" : "#111827", color: "white", borderRadius: "6px", padding: "0.5rem 0.8rem", cursor: "pointer" }}
            >
              {item.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", marginBottom: "1rem" }}>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t.admin.searchPlaceholder}
          style={{ flex: 1, minWidth: 0, background: "#111827", color: "white", border: "1px solid #334155", borderRadius: "6px", padding: "0.7rem" }}
        />
        <button onClick={() => loadTexts()} style={{ background: "#334155", color: "white", border: "none", borderRadius: "6px", padding: "0.7rem 1rem", cursor: "pointer" }}>
          {t.admin.reloadBtn}
        </button>
      </div>

      {message && <div style={{ marginBottom: "1rem", color: message.includes("failed") || message.includes("Forbidden") || message.includes("Lỗi") || message.includes("thất bại") || message.includes("chối") ? "#ef4444" : "#10b981" }}>{message}</div>}

      <div style={{ display: "grid", gap: "0.75rem" }}>
        {rows.map(([key, defaultValue]) => {
          const currentValue = drafts[key] ?? "";
          const isCustomized = currentValue.length > 0 && currentValue !== defaultValue;
          return (
            <div key={key} style={{ background: "#0f172a", border: "1px solid #1e293b", borderRadius: "8px", padding: "0.9rem", display: "grid", gap: "0.6rem", minWidth: 0 }}>
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "0.5rem", color: "#94a3b8", fontSize: "0.78rem", minWidth: 0 }}>
                <code style={{ overflowWrap: "anywhere", wordBreak: "break-word", minWidth: 0 }}>{key}</code>
                {isCustomized && <span style={{ color: "#f97316", fontWeight: 700, flexShrink: 0 }}>{t.admin.customLabel}</span>}
              </div>
              <div style={{ color: "#64748b", fontSize: "0.82rem", overflowWrap: "anywhere", wordBreak: "break-word", minWidth: 0 }}>{t.admin.defaultLabel} {defaultValue}</div>
              <textarea
                value={currentValue || defaultValue}
                onChange={(event) => setDrafts((prev) => ({ ...prev, [key]: event.target.value }))}
                rows={2}
                style={{ width: "100%", boxSizing: "border-box", resize: "vertical", background: "#111827", color: "#f8fafc", border: "1px solid #334155", borderRadius: "6px", padding: "0.65rem", font: "inherit" }}
              />
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
                <button onClick={() => setDrafts((prev) => ({ ...prev, [key]: "" }))} style={{ background: "transparent", color: "#94a3b8", border: "1px solid #334155", borderRadius: "6px", padding: "0.45rem 0.7rem", cursor: "pointer" }}>
                  {t.admin.resetBtn}
                </button>
                <button onClick={() => saveText(key)} disabled={savingKey === key} style={{ background: "#10b981", color: "white", border: "none", borderRadius: "6px", padding: "0.45rem 0.9rem", cursor: savingKey === key ? "wait" : "pointer", fontWeight: 700 }}>
                  {savingKey === key ? t.admin.saving : t.admin.saveBtn}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

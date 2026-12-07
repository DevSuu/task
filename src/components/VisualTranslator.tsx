"use client";

import React, { useEffect, useState, useRef } from "react";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { createPortal } from "react-dom";
import { AlertTriangle, X } from "lucide-react";
import toast from "react-hot-toast";

interface VisualTranslatorProps {
  editModeEnabled: boolean;
}

export default function VisualTranslator({ editModeEnabled }: VisualTranslatorProps) {
  const { refreshTexts, language } = useLanguage();
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [defaultEn, setDefaultEn] = useState("");
  const [defaultVi, setDefaultVi] = useState("");
  const [valEn, setValEn] = useState("");
  const [valVi, setValVi] = useState("");
  const [popoverPos, setPopoverPos] = useState({ x: 0, y: 0 });
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // 1. Live DOM Scanner & Prefix Stripping
  useEffect(() => {
    if (!editModeEnabled) return;

    const cleanNode = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const content = node.textContent || "";
        if (content.startsWith("__i18n__[")) {
          const match = content.match(/^__i18n__\[([\s\S]*?)\]__([\s\S]*)$/);
          if (match) {
            const [_, key, cleanText] = match;
            node.textContent = cleanText;
            if (node.parentElement) {
              node.parentElement.setAttribute("data-i18n-key", key);
              node.parentElement.classList.add("i18n-editable-node");
            }
          }
        }
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        
        // Skip cleaning our own translator popover nodes
        if (el.closest(".visual-translator-popover")) return;

        // Clean translatable input attributes
        for (const attr of ["placeholder", "title", "aria-label"]) {
          const val = el.getAttribute(attr);
          if (val && val.startsWith("__i18n__[")) {
            const match = val.match(/^__i18n__\[([\s\S]*?)\]__([\s\S]*)$/);
            if (match) {
              const [_, key, cleanText] = match;
              el.setAttribute(attr, cleanText);
              el.setAttribute(`data-i18n-key-${attr}`, key);
              el.classList.add("i18n-editable-node");
            }
          }
        }
        
        // Traverse children
        el.childNodes.forEach(cleanNode);
      }
    };

    // Mutation observer to clean dynamic nodes injected after initial render
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        mutation.addedNodes.forEach(cleanNode);
        if (mutation.type === "characterData") {
          cleanNode(mutation.target);
        }
      });
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    // Initial clean of the entire DOM
    cleanNode(document.body);

    // Inject styles for outline and hover highlighting
    const styleEl = document.createElement("style");
    styleEl.innerHTML = `
      .i18n-editable-node {
        outline: 1.5px dashed rgba(249, 115, 22, 0.4) !important;
        outline-offset: 2px !important;
        transition: all 0.2s ease !important;
      }
      .i18n-editable-node:hover {
        outline: 1.8px dashed #f97316 !important;
        background-color: rgba(249, 115, 22, 0.1) !important;
        box-shadow: 0 0 10px rgba(249, 115, 22, 0.2) !important;
      }
    `;
    document.head.appendChild(styleEl);

    return () => {
      observer.disconnect();
      if (document.head.contains(styleEl)) {
        document.head.removeChild(styleEl);
      }
    };
  }, [editModeEnabled]);

  // 2. Global Double Click Listener
  useEffect(() => {
    if (!editModeEnabled) return;

    const handleDblClick = async (e: MouseEvent) => {
      const clickTarget = e.target as HTMLElement;
      if (!clickTarget) return;

      // 1. Search UP the DOM tree (including the element itself)
      let target = clickTarget.closest("[data-i18n-key], [data-i18n-key-placeholder], [data-i18n-key-title], [data-i18n-key-aria-label], .i18n-editable-node") as HTMLElement | null;

      // 2. If not found, search DOWN the DOM tree (first child/descendant with translation properties)
      if (!target) {
        target = clickTarget.querySelector("[data-i18n-key], [data-i18n-key-placeholder], [data-i18n-key-title], [data-i18n-key-aria-label], .i18n-editable-node") as HTMLElement | null;
      }

      if (!target) return;

      e.preventDefault();
      e.stopPropagation();

      const key = target.getAttribute("data-i18n-key") || 
                  target.getAttribute("data-i18n-key-placeholder") ||
                  target.getAttribute("data-i18n-key-title") ||
                  target.getAttribute("data-i18n-key-aria-label");

      if (!key) return;

      // Position popover intelligently near click coordinates
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const x = Math.min(e.clientX + 10, viewportWidth - 360);
      const y = Math.min(e.clientY + 10, viewportHeight - 340);

      setPopoverPos({ x, y });
      setActiveKey(key);
      setErrors([]);

      // Fetch latest values and defaults from API
      try {
        const res = await fetch(`/api/admin/ui-text?t=${Date.now()}`);
        if (res.ok) {
          const data = await res.json();
          const defEn = resolvePath(data.defaults.en, key) || "";
          const defVi = resolvePath(data.defaults.vi, key) || "";
          setDefaultEn(defEn);
          setDefaultVi(defVi);
          setValEn(data.overrides?.en?.[key] || defEn);
          setValVi(data.overrides?.vi?.[key] || defVi);
        }
      } catch (err) {
        toast.error("Failed to load translation defaults");
      }
    };

    // Use capturing phase (true) to bypass child event.stopPropagation blocks!
    document.addEventListener("dblclick", handleDblClick, true);
    return () => {
      document.removeEventListener("dblclick", handleDblClick, true);
    };
  }, [editModeEnabled]);

  // 3. Link Click Interceptor in Edit Mode to prevent unwanted page routing
  useEffect(() => {
    if (!editModeEnabled) return;

    const handleLinkClick = (e: MouseEvent) => {
      const clickTarget = e.target as HTMLElement;
      if (!clickTarget) return;

      // Do not intercept elements specifically marked to be bypassed (e.g. dropdown triggers, gear customization toggles, language switches)
      if (clickTarget.closest("[data-no-intercept='true']")) {
        return;
      }

      const editable = clickTarget.closest("[data-i18n-key], [data-i18n-key-placeholder], [data-i18n-key-title], [data-i18n-key-aria-label], .i18n-editable-node");
      const isLink = clickTarget.closest("a, button, [role='button']");

      if (editable && isLink) {
        // If the user is holding Ctrl, Alt, Shift, or Meta key, let them navigate/click normally
        if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) {
          return;
        }

        // Otherwise, intercept and block the single click so double-click can fire safely!
        e.preventDefault();
        e.stopPropagation();

        const hasShownToast = localStorage.getItem("utt_smart_nav_toast_shown");
        if (!hasShownToast) {
          toast("💡 Mẹo: Giữ phím Alt (hoặc Ctrl) khi click để chuyển trang khi đang ở chế độ dịch!", {
            duration: 6000,
            icon: "ℹ️",
          });
          localStorage.setItem("utt_smart_nav_toast_shown", "true");
        }
      }
    };

    // Listen in capturing phase to block the single-click navigation event first!
    document.addEventListener("click", handleLinkClick, true);
    return () => {
      document.removeEventListener("click", handleLinkClick, true);
    };
  }, [editModeEnabled]);

  // Helper to read deeply nested objects
  const resolvePath = (obj: any, path: string) => {
    return path.split(".").reduce((acc, part) => acc && acc[part], obj);
  };

  // Helper to extract dynamic placeholders e.g., {userName}
  const extractPlaceholders = (str: string): string[] => {
    const matches = str.match(/\{([a-zA-Z0-9_]+)\}/g);
    return matches ? matches.map(m => m.replace(/[\{\}]/g, "")) : [];
  };

  // 3. Placeholder Validation on text change
  useEffect(() => {
    if (!activeKey) return;
    const required = extractPlaceholders(defaultEn);
    const errorsList: string[] = [];

    const checkPlaceholder = (val: string, langName: string) => {
      const current = extractPlaceholders(val);
      required.forEach(p => {
        if (!current.includes(p)) {
          errorsList.push(language === "vi" ? `Thiếu biến {${p}} trong bản dịch ${langName}!` : `Missing {${p}} variable in ${langName} translation!`);
        }
      });
    };

    checkPlaceholder(valEn, "EN");
    checkPlaceholder(valVi, "VI");
    setErrors(errorsList);
  }, [valEn, valVi, activeKey, defaultEn, language]);

  // 4. Save handler
  const handleSave = async () => {
    if (errors.length > 0) {
      toast.error(language === "vi" ? "Vui lòng sửa các cảnh báo trước khi lưu!" : "Please resolve all warnings before saving!");
      return;
    }
    if (!activeKey) return;

    setIsSaving(true);
    try {
      // Save English translation override
      const resEn = await fetch("/api/admin/ui-text", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: "en", key: activeKey, value: valEn }),
      });

      // Save Vietnamese translation override
      const resVi = await fetch("/api/admin/ui-text", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: "vi", key: activeKey, value: valVi }),
      });

      if (resEn.ok && resVi.ok) {
        toast.success(language === "vi" ? "Lưu bản dịch thành công!" : "Saved translation!");
        await refreshTexts();
        
        // Find modified elements on page and update their texts dynamically
        const el = document.querySelector(`[data-i18n-key="${activeKey}"]`);
        if (el) {
          el.textContent = language === "vi" ? valVi : valEn;
        }

        setActiveKey(null);
      } else {
        toast.error("Failed to save translation override");
      }
    } catch (err) {
      toast.error("Failed to save translations");
    } finally {
      setIsSaving(false);
    }
  };

  // Close when clicking outside the popover
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setActiveKey(null);
      }
    };
    if (activeKey) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [activeKey]);

  if (!editModeEnabled || !activeKey) return null;

  return createPortal(
    <div
      ref={containerRef}
      className="visual-translator-popover"
      style={{
        position: "fixed",
        top: popoverPos.y,
        left: popoverPos.x,
        width: "340px",
        background: "rgba(15, 23, 42, 0.95)",
        border: "1.5px solid rgba(249, 115, 22, 0.3)",
        borderRadius: "12px",
        boxShadow: "0 20px 40px rgba(0, 0, 0, 0.55), 0 0 20px rgba(249, 115, 22, 0.15)",
        backdropFilter: "blur(16px)",
        WebkitBackdropFilter: "blur(16px)",
        padding: "1rem",
        color: "white",
        zIndex: 99999,
        fontFamily: "'Outfit', 'Inter', sans-serif",
      }}
    >
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem", borderBottom: "1px solid rgba(255,255,255,0.08)", paddingBottom: "0.5rem" }}>
        <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "#f97316", textTransform: "uppercase", letterSpacing: "0.05em" }}>
          ✏️ Visual Translator
        </span>
        <button
          onClick={() => setActiveKey(null)}
          style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer", display: "flex", alignItems: "center" }}
        >
          <X size={16} />
        </button>
      </div>

      {/* Code key */}
      <div style={{ marginBottom: "0.75rem" }}>
        <div style={{ fontSize: "0.7rem", color: "#64748b", fontWeight: 600 }}>TRANSLATION KEY</div>
        <code style={{ fontSize: "0.75rem", color: "#e2e8f0", background: "rgba(255,255,255,0.04)", padding: "0.15rem 0.35rem", borderRadius: "4px", display: "block", marginTop: "0.15rem", wordBreak: "break-all" }}>
          {activeKey}
        </code>
      </div>

      {/* English */}
      <div style={{ marginBottom: "0.75rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", color: "#fb923c", fontWeight: 700, marginBottom: "0.25rem" }}>
          <span>🇬🇧 ENGLISH (EN)</span>
          <span style={{ fontSize: "0.7rem", color: "#64748b", fontWeight: 500 }}>Default: {defaultEn}</span>
        </div>
        <textarea
          value={valEn}
          onChange={(e) => setValEn(e.target.value)}
          rows={2}
          style={{
            width: "100%",
            background: "rgba(0,0,0,0.3)",
            border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: "6px",
            color: "white",
            padding: "0.5rem",
            fontSize: "0.85rem",
            resize: "vertical",
            outline: "none",
            boxSizing: "border-box"
          }}
          placeholder={defaultEn}
        />
      </div>

      {/* Vietnamese */}
      <div style={{ marginBottom: "0.75rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", color: "#fb923c", fontWeight: 700, marginBottom: "0.25rem" }}>
          <span>🇻🇳 TIẾNG VIỆT (VI)</span>
          <span style={{ fontSize: "0.7rem", color: "#64748b", fontWeight: 500 }}>Default: {defaultVi}</span>
        </div>
        <textarea
          value={valVi}
          onChange={(e) => setValVi(e.target.value)}
          rows={2}
          style={{
            width: "100%",
            background: "rgba(0,0,0,0.3)",
            border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: "6px",
            color: "white",
            padding: "0.5rem",
            fontSize: "0.85rem",
            resize: "vertical",
            outline: "none",
            boxSizing: "border-box"
          }}
          placeholder={defaultVi}
        />
      </div>

      {/* Placeholder warnings */}
      {errors.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem", background: "rgba(239, 68, 68, 0.12)", border: "1px solid rgba(239, 68, 68, 0.25)", borderRadius: "6px", padding: "0.5rem", marginBottom: "0.75rem" }}>
          {errors.map((err, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: "0.35rem", fontSize: "0.725rem", color: "#f87171", fontWeight: 600 }}>
              <AlertTriangle size={12} style={{ flexShrink: 0 }} />
              <span>{err}</span>
            </div>
          ))}
        </div>
      )}

      {/* Actions */}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", borderTop: "1px solid rgba(255,255,255,0.08)", paddingTop: "0.75rem" }}>
        <button
          onClick={() => setActiveKey(null)}
          style={{
            background: "transparent",
            color: "#cbd5e1",
            border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: "6px",
            padding: "0.4rem 0.8rem",
            fontSize: "0.8rem",
            cursor: "pointer",
            fontWeight: 600,
            transition: "all 0.2s"
          }}
        >
          {language === "vi" ? "Hủy" : "Cancel"}
        </button>
        <button
          onClick={handleSave}
          disabled={isSaving || errors.length > 0}
          style={{
            background: errors.length > 0 ? "rgba(255,255,255,0.05)" : "linear-gradient(135deg, #f97316, #ea580c)",
            color: errors.length > 0 ? "#64748b" : "white",
            border: "none",
            borderRadius: "6px",
            padding: "0.4rem 1rem",
            fontSize: "0.8rem",
            cursor: errors.length > 0 ? "not-allowed" : "pointer",
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            gap: "0.25rem",
            boxShadow: errors.length > 0 ? "none" : "0 4px 12px rgba(249, 115, 22, 0.25)",
            transition: "all 0.2s"
          }}
        >
          {isSaving ? "..." : (language === "vi" ? "Lưu" : "Save")}
        </button>
      </div>
    </div>,
    document.body
  );
}

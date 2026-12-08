"use client";

import { useEffect, useState, useCallback } from "react";

type CatalogEntry = {
  code: string;
  name: string;
  maxCredits: number;
  sortOrder: number;
  isActive: boolean;
  requiredSpecialty?: string;
  approvalFlow?: string;
  defaultApprovalUnitCode?: string | null;
};

interface PvcCatalogManagerProps {
  onClose: () => void;
}

/**
 * Admin/PVC-board only modal for managing the PVCD activity catalog.
 * - Lists every catalog entry (including inactive ones) via GET ?includeInactive=true.
 * - Add new entry: POST  /api/pvc/activity-definitions
 * - Update entry:  PATCH /api/pvc/activity-definitions
 * - Soft delete:   DELETE /api/pvc/activity-definitions?code=...
 * - Hard delete:   DELETE /api/pvc/activity-definitions?code=...&hard=true (only when not referenced)
 *
 * Self-contained: it owns its own fetch state, does not share state with the dashboard.
 */
export default function PvcCatalogManager({ onClose }: PvcCatalogManagerProps) {
  const [rows, setRows] = useState<CatalogEntry[]>([]);
  const [orgs, setOrgs] = useState<{ code: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Inline edit buffer keyed by code.
  const [edits, setEdits] = useState<Record<string, Partial<CatalogEntry>>>({});

  // Add-new form state.
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newMaxCredits, setNewMaxCredits] = useState<number>(0);
  const [newSpecialty, setNewSpecialty] = useState("GENERAL");
  const [newFlow, setNewFlow] = useState("DIRECT");
  const [newDefaultUnitCode, setNewDefaultUnitCode] = useState("");

  const refresh = useCallback(async () => {
    setErr(null);
    try {
      const res = await fetch("/api/pvc/activity-definitions?includeInactive=true");
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setRows(Array.isArray(data?.definitions) ? data.definitions : []);
      setEdits({});
    } catch (e: any) {
      setErr(e?.message || "Không tải được danh mục.");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [defsRes, orgsRes] = await Promise.all([
          fetch("/api/pvc/activity-definitions?includeInactive=true").then((r) => r.json()),
          fetch("/api/pvc/org-units").then((r) => r.json()),
        ]);
        if (cancelled) return;
        setRows(Array.isArray(defsRes?.definitions) ? defsRes.definitions : []);
        setOrgs(Array.isArray(orgsRes?.orgUnits) ? orgsRes.orgUnits : []);
      } catch (e: any) {
        if (!cancelled) setErr(e?.message || "Không tải được dữ liệu.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const setEdit = (code: string, patch: Partial<CatalogEntry>) => {
    setEdits((current) => ({ ...current, [code]: { ...(current[code] || {}), ...patch } }));
  };

  const dirtyForCode = (code: string) => Boolean(edits[code] && Object.keys(edits[code]).length > 0);

  const onSaveRow = async (code: string) => {
    const patch = edits[code];
    if (!patch) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/pvc/activity-definitions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, ...patch }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || "Cập nhật thất bại.");
      }
      await refresh();
    } catch (e: any) {
      setErr(e?.message || "Cập nhật thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const onAdd = async () => {
    if (!newCode.trim() || !newName.trim()) {
      setErr("Vui lòng nhập đủ Mã và Tên.");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/pvc/activity-definitions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: newCode.trim(),
          name: newName.trim(),
          maxCredits: Number.isFinite(newMaxCredits) ? newMaxCredits : 0,
          requiredSpecialty: newSpecialty,
          approvalFlow: newFlow,
          defaultApprovalUnitCode: newDefaultUnitCode || null,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || "Tạo mới thất bại.");
      }
      setNewCode("");
      setNewName("");
      setNewMaxCredits(0);
      setNewSpecialty("GENERAL");
      setNewFlow("DIRECT");
      setNewDefaultUnitCode("");
      await refresh();
    } catch (e: any) {
      setErr(e?.message || "Tạo mới thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const onSoftDelete = async (code: string) => {
    if (!window.confirm(`Vô hiệu hoá định nghĩa "${code}"? Có thể bật lại bất cứ lúc nào.`)) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/pvc/activity-definitions?code=${encodeURIComponent(code)}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || "Vô hiệu hoá thất bại.");
      }
      await refresh();
    } catch (e: any) {
      setErr(e?.message || "Vô hiệu hoá thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const onHardDelete = async (code: string) => {
    if (!window.confirm(
      `Xoá vĩnh viễn "${code}"? Chỉ thành công nếu không còn hoạt động nào tham chiếu.`,
    )) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(
        `/api/pvc/activity-definitions?code=${encodeURIComponent(code)}&hard=true`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || "Xoá thất bại.");
      }
      await refresh();
    } catch (e: any) {
      setErr(e?.message || "Xoá thất bại.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(var(--eq-bg-rgb, 15, 17, 26), 0.75)",
        backdropFilter: "blur(var(--eq-glass-blur, 12px))",
        WebkitBackdropFilter: "blur(var(--eq-glass-blur, 12px))",
        zIndex: 1100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "1rem"
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--eq-panel-bg, rgba(26, 29, 45, 0.85))",
          color: "var(--eq-text-primary, #ffffff)",
          border: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.08))",
          borderRadius: 16,
          boxShadow: "0 20px 50px rgba(0, 0, 0, 0.5)",
          width: "min(1250px, 95vw)",
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden"
        }}
      >
        <header
          style={{
            padding: "1rem 1.25rem",
            borderBottom: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.08))",
            background: "rgba(0, 0, 0, 0.2)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between"
          }}
        >
          <h3 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700, letterSpacing: "0.02em", color: "var(--eq-text-primary, #ffffff)" }}>
            Quản lý danh mục PVCĐ
          </h3>
          <button
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              color: "var(--eq-text-muted, #94a3b8)",
              fontSize: "1.6rem",
              cursor: "pointer",
              lineHeight: 1,
              transition: "color 0.2s ease"
            }}
            onMouseEnter={(e) => (e.currentTarget.style.color = "var(--eq-primary)")}
            onMouseLeave={(e) => (e.currentTarget.style.color = "var(--eq-text-muted)")}
            aria-label="Close"
          >
            ×
          </button>
        </header>

        {err && (
          <div
            style={{
              margin: "1rem 1.25rem 0.5rem",
              padding: "0.75rem 1rem",
              background: "rgba(239, 68, 68, 0.08)",
              border: "1px solid rgba(239, 68, 68, 0.35)",
              borderRadius: 8,
              fontSize: "0.85rem",
              color: "#fca5a5"
            }}
          >
            {err}
          </div>
        )}

        <main style={{ padding: "1.25rem", overflowY: "auto", flex: 1, minHeight: 0 }}>
          <section
            style={{
              marginBottom: "1.25rem",
              padding: "1rem",
              background: "rgba(0, 0, 0, 0.15)",
              border: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.05))",
              borderRadius: 12
            }}
          >
            <div
              style={{
                fontSize: "0.75rem",
                color: "var(--eq-text-muted, #94a3b8)",
                fontWeight: 700,
                marginBottom: "0.75rem",
                textTransform: "uppercase",
                letterSpacing: "0.05em"
              }}
            >
              Thêm định nghĩa mới
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "0.75rem", alignItems: "center" }}>
              <input
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                placeholder="Mã (PVCD-X)"
                style={{
                  background: "rgba(0, 0, 0, 0.25)",
                  border: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.08))",
                  color: "var(--eq-text-primary, #ffffff)",
                  borderRadius: 8,
                  padding: "0.5rem 0.75rem",
                  fontSize: "0.85rem",
                  outline: "none"
                }}
              />
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Tên hoạt động"
                style={{
                  background: "rgba(0, 0, 0, 0.25)",
                  border: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.08))",
                  color: "var(--eq-text-primary, #ffffff)",
                  borderRadius: 8,
                  padding: "0.5rem 0.75rem",
                  fontSize: "0.85rem",
                  outline: "none"
                }}
              />
              <input
                type="number"
                min={0}
                step="0.5"
                value={newMaxCredits}
                onChange={(e) => setNewMaxCredits(Number(e.target.value))}
                placeholder="Giờ tối đa"
                style={{
                  background: "rgba(0, 0, 0, 0.25)",
                  border: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.08))",
                  color: "var(--eq-text-primary, #ffffff)",
                  borderRadius: 8,
                  padding: "0.5rem 0.75rem",
                  fontSize: "0.85rem",
                  outline: "none"
                }}
              />

              <select
                value={newSpecialty}
                onChange={(e) => setNewSpecialty(e.target.value)}
                style={{
                  background: "rgba(0, 0, 0, 0.25)",
                  border: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.08))",
                  color: "var(--eq-text-primary, #ffffff)",
                  borderRadius: 8,
                  padding: "0.5rem 0.75rem",
                  fontSize: "0.85rem",
                  outline: "none"
                }}
              >
                <option value="GENERAL">Lĩnh vực: Chung</option>
                <option value="UNION">Lĩnh vực: Công đoàn</option>
                <option value="SCIENCE">Lĩnh vực: Nghiên cứu</option>
                <option value="ACADEMIC">Lĩnh vực: Đào tạo</option>
                <option value="YOUTH">Lĩnh vực: Đoàn TN</option>
              </select>

              <select
                value={newFlow}
                onChange={(e) => setNewFlow(e.target.value)}
                style={{
                  background: "rgba(0, 0, 0, 0.25)",
                  border: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.08))",
                  color: "var(--eq-text-primary, #ffffff)",
                  borderRadius: 8,
                  padding: "0.5rem 0.75rem",
                  fontSize: "0.85rem",
                  outline: "none"
                }}
              >
                <option value="DIRECT">Quy trình: 1 bước</option>
                <option value="TWO_STAGE">Quy trình: 2 bước</option>
              </select>

              <select
                value={newDefaultUnitCode}
                onChange={(e) => setNewDefaultUnitCode(e.target.value)}
                style={{
                  background: "rgba(0, 0, 0, 0.25)",
                  border: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.08))",
                  color: "var(--eq-text-primary, #ffffff)",
                  borderRadius: 8,
                  padding: "0.5rem 0.75rem",
                  fontSize: "0.85rem",
                  outline: "none"
                }}
              >
                <option value="">-- Chỉ Khoa duyệt --</option>
                {orgs.map((o) => (
                  <option key={o.code} value={o.code}>
                    {o.name}
                  </option>
                ))}
              </select>

              <button
                onClick={onAdd}
                disabled={busy}
                style={{
                  background: "linear-gradient(135deg, var(--eq-primary) 0%, var(--eq-primary-hover) 100%)",
                  color: "white",
                  border: "none",
                  padding: "0.55rem 1.25rem",
                  borderRadius: 8,
                  cursor: busy ? "wait" : "pointer",
                  fontWeight: 700,
                  fontSize: "0.85rem",
                  boxShadow: "0 4px 12px rgba(var(--eq-primary-rgb), 0.25)",
                  transition: "all 0.2s ease"
                }}
                onMouseEnter={(e) => {
                  if (!busy) e.currentTarget.style.transform = "translateY(-1px)";
                }}
                onMouseLeave={(e) => {
                  if (!busy) e.currentTarget.style.transform = "translateY(0)";
                }}
              >
                Thêm
              </button>
            </div>
          </section>

          {loading ? (
            <div style={{ color: "var(--eq-text-muted, #94a3b8)", textAlign: "center", padding: "3rem 2rem" }}>
              Đang tải danh mục...
            </div>
          ) : rows.length === 0 ? (
            <div style={{ color: "var(--eq-text-muted, #94a3b8)", textAlign: "center", padding: "3rem 2rem", fontStyle: "italic" }}>
              Danh mục đang trống.
            </div>
          ) : (
            <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
              <table className="dx-table" style={{ width: "100%", minWidth: "900px", borderCollapse: "collapse", fontSize: "0.85rem" }}>
                <thead>
                  <tr
                    style={{
                      textAlign: "left",
                      color: "var(--eq-text-muted, #94a3b8)",
                      borderBottom: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.08))"
                    }}
                  >
                    <th style={{ padding: "0.75rem 0.5rem", width: 110 }}>Mã</th>
                    <th style={{ padding: "0.75rem 0.5rem" }}>Tên</th>
                    <th style={{ padding: "0.75rem 0.5rem", width: 80 }}>Tối đa</th>
                    <th style={{ padding: "0.75rem 0.5rem", width: 160 }}>Lĩnh vực</th>
                    <th style={{ padding: "0.75rem 0.5rem", width: 160 }}>Quy trình</th>
                    <th style={{ padding: "0.75rem 0.5rem", width: 190 }}>Đơn vị chuyên môn</th>
                    <th style={{ padding: "0.75rem 0.5rem", width: 60 }}>Thứ tự</th>
                    <th style={{ padding: "0.75rem 0.5rem", width: 50 }}>Hiện</th>
                    <th style={{ padding: "0.75rem 0.5rem", width: 130 }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const draft = { ...row, ...(edits[row.code] || {}) };
                    const dirty = dirtyForCode(row.code);
                    return (
                      <tr
                        key={row.code}
                        style={{
                          borderBottom: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.05))",
                          opacity: row.isActive ? 1 : 0.55,
                          transition: "background 0.2s ease"
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255, 255, 255, 0.01)")}
                        onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                      >
                        <td style={{ padding: "0.75rem 0.5rem", fontFamily: "var(--eq-font-mono)", fontWeight: 600 }}>
                          {row.code}
                        </td>
                        <td style={{ padding: "0.5rem" }}>
                          <input
                            value={String(draft.name ?? "")}
                            onChange={(e) => setEdit(row.code, { name: e.target.value })}
                            style={{
                              width: "100%",
                              background: "rgba(0, 0, 0, 0.15)",
                              border: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.05))",
                              color: "var(--eq-text-primary, #ffffff)",
                              borderRadius: 6,
                              padding: "0.35rem 0.6rem",
                              fontSize: "0.85rem",
                              outline: "none"
                            }}
                          />
                        </td>
                        <td style={{ padding: "0.5rem" }}>
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={Number(draft.maxCredits ?? 0)}
                            onChange={(e) => setEdit(row.code, { maxCredits: Number(e.target.value) })}
                            style={{
                              width: "100%",
                              background: "rgba(0, 0, 0, 0.15)",
                              border: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.05))",
                              color: "var(--eq-text-primary, #ffffff)",
                              borderRadius: 6,
                              padding: "0.35rem 0.6rem",
                              fontSize: "0.85rem",
                              outline: "none"
                            }}
                          />
                        </td>
                        <td style={{ padding: "0.5rem" }}>
                          <select
                            value={draft.requiredSpecialty || "GENERAL"}
                            onChange={(e) => setEdit(row.code, { requiredSpecialty: e.target.value })}
                            style={{
                              width: "100%",
                              background: "rgba(0, 0, 0, 0.15)",
                              border: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.05))",
                              color: "var(--eq-text-primary, #ffffff)",
                              borderRadius: 6,
                              padding: "0.35rem 0.6rem",
                              fontSize: "0.85rem",
                              outline: "none"
                            }}
                          >
                            <option value="GENERAL">Chung (GENERAL)</option>
                            <option value="UNION">Công đoàn (UNION)</option>
                            <option value="SCIENCE">Nghiên cứu KH (SCIENCE)</option>
                            <option value="ACADEMIC">Đào tạo (ACADEMIC)</option>
                            <option value="YOUTH">Đoàn TN (YOUTH)</option>
                          </select>
                        </td>
                        <td style={{ padding: "0.5rem" }}>
                          <select
                            value={draft.approvalFlow || "DIRECT"}
                            onChange={(e) => setEdit(row.code, { approvalFlow: e.target.value })}
                            style={{
                              width: "100%",
                              background: "rgba(0, 0, 0, 0.15)",
                              border: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.05))",
                              color: "var(--eq-text-primary, #ffffff)",
                              borderRadius: 6,
                              padding: "0.35rem 0.6rem",
                              fontSize: "0.85rem",
                              outline: "none"
                            }}
                          >
                            <option value="DIRECT">1 bước (Trực tiếp)</option>
                            <option value="TWO_STAGE">2 bước (Tự động)</option>
                          </select>
                        </td>
                        <td style={{ padding: "0.5rem" }}>
                          <select
                            value={draft.defaultApprovalUnitCode || ""}
                            onChange={(e) => setEdit(row.code, { defaultApprovalUnitCode: e.target.value || null })}
                            style={{
                              width: "100%",
                              background: "rgba(0, 0, 0, 0.15)",
                              border: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.05))",
                              color: "var(--eq-text-primary, #ffffff)",
                              borderRadius: 6,
                              padding: "0.35rem 0.6rem",
                              fontSize: "0.85rem",
                              outline: "none"
                            }}
                          >
                            <option value="">-- Chỉ Khoa duyệt --</option>
                            {orgs.map((o) => (
                              <option key={o.code} value={o.code}>
                                {o.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td style={{ padding: "0.5rem" }}>
                          <input
                            type="number"
                            step={1}
                            value={Number(draft.sortOrder ?? 0)}
                            onChange={(e) => setEdit(row.code, { sortOrder: Number(e.target.value) })}
                            style={{
                              width: "100%",
                              background: "rgba(0, 0, 0, 0.15)",
                              border: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.05))",
                              color: "var(--eq-text-primary, #ffffff)",
                              borderRadius: 6,
                              padding: "0.35rem 0.6rem",
                              fontSize: "0.85rem",
                              outline: "none"
                            }}
                          />
                        </td>
                        <td style={{ padding: "0.5rem", textAlign: "center" }}>
                          <input
                            type="checkbox"
                            checked={Boolean(draft.isActive)}
                            onChange={(e) => setEdit(row.code, { isActive: e.target.checked })}
                            style={{
                              accentColor: "var(--eq-primary)",
                              cursor: "pointer",
                              width: "16px",
                              height: "16px"
                            }}
                          />
                        </td>
                        <td style={{ padding: "0.5rem" }}>
                          <div style={{ display: "flex", gap: "0.5rem" }}>
                            <button
                              onClick={() => onSaveRow(row.code)}
                              disabled={!dirty || busy}
                              style={{
                                background: dirty ? "linear-gradient(135deg, var(--eq-primary) 0%, var(--eq-primary-hover) 100%)" : "rgba(255,255,255,0.02)",
                                color: dirty ? "white" : "var(--eq-text-muted, #94a3b8)",
                                border: dirty ? "none" : "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.08))",
                                padding: "0.35rem 0.75rem",
                                borderRadius: 6,
                                cursor: dirty && !busy ? "pointer" : "not-allowed",
                                fontSize: "0.78rem",
                                fontWeight: dirty ? 700 : 500,
                                transition: "all 0.2s ease"
                              }}
                            >
                              Lưu
                            </button>
                            {row.isActive ? (
                              <button
                                onClick={() => onSoftDelete(row.code)}
                                disabled={busy}
                                style={{
                                  background: "rgba(245, 158, 11, 0.08)",
                                  color: "#fcd34d",
                                  border: "1px solid rgba(245, 158, 11, 0.35)",
                                  padding: "0.35rem 0.75rem",
                                  borderRadius: 6,
                                  cursor: busy ? "wait" : "pointer",
                                  fontSize: "0.78rem",
                                  transition: "all 0.2s ease"
                                }}
                                onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(245, 158, 11, 0.16)")}
                                onMouseLeave={(e) => (e.currentTarget.style.background = "rgba(245, 158, 11, 0.08)")}
                              >
                                Ẩn
                              </button>
                            ) : (
                              <button
                                onClick={() => onHardDelete(row.code)}
                                disabled={busy}
                                style={{
                                  background: "rgba(239, 68, 68, 0.08)",
                                  color: "#fca5a5",
                                  border: "1px solid rgba(239, 68, 68, 0.35)",
                                  padding: "0.35rem 0.75rem",
                                  borderRadius: 6,
                                  cursor: busy ? "wait" : "pointer",
                                  fontSize: "0.78rem",
                                  transition: "all 0.2s ease"
                                }}
                                onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(239, 68, 68, 0.16)")}
                                onMouseLeave={(e) => (e.currentTarget.style.background = "rgba(239, 68, 68, 0.08)")}
                              >
                                Xoá
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </main>

        <footer
          style={{
            padding: "1rem 1.25rem",
            borderTop: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.08))",
            fontSize: "0.78rem",
            color: "var(--eq-text-muted, #94a3b8)",
            background: "rgba(0, 0, 0, 0.15)"
          }}
        >
          Lưu ý: &quot;Ẩn&quot; giấu định nghĩa khỏi form gửi mới nhưng dữ liệu cũ vẫn hiển thị. &quot;Xoá&quot; chỉ
          thành công khi không còn hoạt động nào tham chiếu.
        </footer>
      </div>
    </div>
  );
}
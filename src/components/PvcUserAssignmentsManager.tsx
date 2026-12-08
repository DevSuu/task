"use client";

import { useEffect, useMemo, useState, useCallback } from "react";

type DirectoryUser = { id: string; name: string; email?: string };
type OrgUnit = { code: string; name: string; sortOrder?: number };
type Assignment = { orgUnitCode: string; name: string; specialty?: string };

interface PvcUserAssignmentsManagerProps {
  onClose: () => void;
}

/**
 * Admin/PVC-board only modal for managing D2 user-unit assignments.
 *
 *   - Secondary org units (D2.a): user may attribute submissions to any of these
 *     in addition to their primary OrgUnit.
 *   - Approval units (D2.b):     user may approve PVC activities for these units
 *     even when they are not the Leader of the unit in the main org panel.
 *
 * Self-contained: own fetch state, own user/org caches, no shared store.
 */
export default function PvcUserAssignmentsManager({ onClose }: PvcUserAssignmentsManagerProps) {
  const [users, setUsers] = useState<DirectoryUser[]>([]);
  const [orgs, setOrgs] = useState<OrgUnit[]>([]);
  const [userQuery, setUserQuery] = useState("");
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [secondary, setSecondary] = useState<Assignment[]>([]);
  const [approval, setApproval] = useState<Assignment[]>([]);
  const [orgQuerySecondary, setOrgQuerySecondary] = useState("");
  const [orgQueryApproval, setOrgQueryApproval] = useState("");
  const [selectedSpecialty, setSelectedSpecialty] = useState<string>("GENERAL");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Load user + org directories once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [u, o] = await Promise.all([
          fetch("/api/directory").then((r) => (r.ok ? r.json() : null)),
          fetch("/api/pvc/org-units").then((r) => (r.ok ? r.json() : null)),
        ]);
        if (cancelled) return;
        const members = Array.isArray(u?.members) ? u.members : [];
        setUsers(members.map((m: any) => ({ id: m.id, name: m.name || m.email || m.id, email: m.email })));
        const orgList = Array.isArray(o?.orgUnits) ? o.orgUnits : [];
        setOrgs(orgList.map((row: any) => ({ code: row.code, name: row.name, sortOrder: row.sortOrder })));
      } catch (e: any) {
        if (!cancelled) setErr(e?.message || "Không tải được danh bạ.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const refreshAssignments = useCallback(async (userId: string) => {
    setErr(null);
    try {
      const res = await fetch(`/api/pvc/user-org-units?userId=${encodeURIComponent(userId)}`);
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setSecondary(Array.isArray(data?.secondary) ? data.secondary : []);
      setApproval(Array.isArray(data?.approval) ? data.approval : []);
    } catch (e: any) {
      setErr(e?.message || "Không tải được phân quyền.");
    }
  }, []);

  useEffect(() => {
    if (!selectedUserId) {
      setSecondary([]);
      setApproval([]);
      return;
    }
    void refreshAssignments(selectedUserId);
  }, [selectedUserId, refreshAssignments]);

  const userMatches = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    if (!q) return users.slice(0, 20);
    return users
      .filter((u) => u.name.toLowerCase().includes(q) || (u.email || "").toLowerCase().includes(q))
      .slice(0, 20);
  }, [users, userQuery]);

  const filterOrgs = (query: string, taken: Assignment[]) => {
    const q = query.trim().toLowerCase();
    const takenSet = new Set(taken.map((a) => a.orgUnitCode));
    return orgs
      .filter((o) => !takenSet.has(o.code))
      .filter((o) => (q ? o.name.toLowerCase().includes(q) || o.code.toLowerCase().includes(q) : true))
      .slice(0, 12);
  };

  const filterApprovalOrgs = (query: string) => {
    const q = query.trim().toLowerCase();
    const takenSet = new Set(
      approval
        .filter((a) => a.specialty === selectedSpecialty)
        .map((a) => a.orgUnitCode)
    );
    return orgs
      .filter((o) => !takenSet.has(o.code))
      .filter((o) => (q ? o.name.toLowerCase().includes(q) || o.code.toLowerCase().includes(q) : true))
      .slice(0, 12);
  };

  const onAdd = async (kind: "secondary" | "approval", orgUnitCode: string) => {
    if (!selectedUserId) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/pvc/user-org-units", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: selectedUserId,
          orgUnitCode,
          kind,
          specialty: kind === "approval" ? selectedSpecialty : undefined,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || "Thêm thất bại.");
      }
      await refreshAssignments(selectedUserId);
      if (kind === "secondary") setOrgQuerySecondary("");
      else setOrgQueryApproval("");
    } catch (e: any) {
      setErr(e?.message || "Thêm thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const onRemove = async (kind: "secondary" | "approval", orgUnitCode: string, specialty?: string) => {
    if (!selectedUserId) return;
    if (!window.confirm("Gỡ phân quyền này?")) return;
    setBusy(true);
    setErr(null);
    try {
      let url = `/api/pvc/user-org-units?userId=${encodeURIComponent(selectedUserId)}&orgUnitCode=${encodeURIComponent(orgUnitCode)}&kind=${kind}`;
      if (kind === "approval" && specialty) {
        url += `&specialty=${encodeURIComponent(specialty)}`;
      }
      const res = await fetch(url, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || "Gỡ thất bại.");
      }
      await refreshAssignments(selectedUserId);
    } catch (e: any) {
      setErr(e?.message || "Gỡ thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    background: "rgba(0, 0, 0, 0.25)",
    border: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.08))",
    color: "var(--eq-text-primary, #ffffff)",
    borderRadius: 8,
    padding: "0.5rem 0.75rem",
    fontSize: "0.85rem",
    width: "100%",
    outline: "none",
    transition: "all 0.2s"
  };

  const chipStyle: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "0.3rem 0.75rem",
    borderRadius: 999,
    fontSize: "0.78rem",
    border: "1px solid rgba(var(--eq-primary-rgb, 249, 115, 22), 0.25)",
    background: "rgba(var(--eq-primary-rgb, 249, 115, 22), 0.08)",
    color: "var(--eq-primary, #f97316)",
    fontWeight: 600
  };

  const sectionStyle: React.CSSProperties = {
    padding: "1.25rem",
    background: "rgba(0, 0, 0, 0.15)",
    border: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.05))",
    borderRadius: 12,
    marginBottom: "1.25rem"
  };

  const selectedUser = users.find((u) => u.id === selectedUserId);

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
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
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--eq-panel-bg, rgba(26, 29, 45, 0.85))",
          color: "var(--eq-text-primary, #ffffff)",
          border: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.08))",
          borderRadius: 16,
          boxShadow: "0 20px 50px rgba(0, 0, 0, 0.5)",
          width: "min(900px, 100%)",
          maxHeight: "85vh",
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
            Phân quyền đơn vị PVCĐ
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
          {loading ? (
            <div style={{ color: "var(--eq-text-muted, #94a3b8)", textAlign: "center", padding: "3rem 2rem" }}>
              Đang tải danh bạ...
            </div>
          ) : (
            <>
              <section style={sectionStyle}>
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
                  Chọn người dùng
                </div>
                <input
                  value={userQuery}
                  onChange={(e) => setUserQuery(e.target.value)}
                  placeholder="Tìm theo tên hoặc email..."
                  style={inputStyle}
                />
                <div
                  style={{
                    marginTop: "0.75rem",
                    maxHeight: 160,
                    overflowY: "auto",
                    border: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.08))",
                    background: "rgba(0, 0, 0, 0.15)",
                    borderRadius: 8
                  }}
                >
                  {userMatches.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => setSelectedUserId(u.id)}
                      style={{
                        display: "block",
                        width: "100%",
                        textAlign: "left",
                        background: u.id === selectedUserId ? "rgba(var(--eq-primary-rgb, 249, 115, 22), 0.12)" : "transparent",
                        border: "none",
                        borderBottom: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.04))",
                        color: "var(--eq-text-primary, #ffffff)",
                        padding: "0.6rem 0.8rem",
                        cursor: "pointer",
                        fontSize: "0.85rem",
                        transition: "all 0.15s ease"
                      }}
                    >
                      <div style={{ fontWeight: u.id === selectedUserId ? 700 : 500 }}>{u.name}</div>
                      {u.email && <div style={{ fontSize: "0.72rem", color: "var(--eq-text-muted, #94a3b8)" }}>{u.email}</div>}
                    </button>
                  ))}
                  {userMatches.length === 0 && (
                    <div style={{ padding: "1rem", color: "var(--eq-text-muted, #94a3b8)", fontSize: "0.82rem", textAlign: "center" }}>
                      Không có kết quả.
                    </div>
                  )}
                </div>
              </section>

              {selectedUser ? (
                <>
                  <section style={sectionStyle}>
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
                      Đơn vị phụ (gửi PVCĐ thay cho) — <span style={{ color: "var(--eq-primary)" }}>{selectedUser.name}</span>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: "0.75rem" }}>
                      {secondary.length === 0 && (
                        <span style={{ color: "var(--eq-text-muted, #94a3b8)", fontSize: "0.82rem", fontStyle: "italic" }}>
                          Chưa có đơn vị phụ.
                        </span>
                      )}
                      {secondary.map((a) => (
                        <span key={a.orgUnitCode} style={chipStyle}>
                          {a.name}
                          <button
                            type="button"
                            onClick={() => onRemove("secondary", a.orgUnitCode)}
                            disabled={busy}
                            style={{
                              background: "transparent",
                              border: "none",
                              color: "#fca5a5",
                              cursor: busy ? "wait" : "pointer",
                              padding: 0,
                              lineHeight: 1,
                              fontSize: "1rem",
                              fontWeight: 700
                            }}
                            aria-label="Remove"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                    <input
                      value={orgQuerySecondary}
                      onChange={(e) => setOrgQuerySecondary(e.target.value)}
                      placeholder="Tìm đơn vị để thêm..."
                      style={inputStyle}
                    />
                    {orgQuerySecondary.trim().length > 0 && (
                      <div
                        style={{
                          marginTop: "0.5rem",
                          maxHeight: 140,
                          overflowY: "auto",
                          border: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.08))",
                          background: "rgba(0, 0, 0, 0.15)",
                          borderRadius: 8
                        }}
                      >
                        {filterOrgs(orgQuerySecondary, secondary).map((o) => (
                          <button
                            key={o.code}
                            type="button"
                            onClick={() => onAdd("secondary", o.code)}
                            disabled={busy}
                            style={{
                              display: "block",
                              width: "100%",
                              textAlign: "left",
                              background: "transparent",
                              border: "none",
                              borderBottom: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.04))",
                              color: "var(--eq-primary, #f97316)",
                              padding: "0.55rem 0.8rem",
                              cursor: busy ? "wait" : "pointer",
                              fontSize: "0.85rem",
                              transition: "all 0.15s ease"
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.02)")}
                            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                          >
                            🏢 {o.name}
                          </button>
                        ))}
                        {filterOrgs(orgQuerySecondary, secondary).length === 0 && (
                          <div style={{ padding: "0.75rem", color: "var(--eq-text-muted, #94a3b8)", fontSize: "0.82rem", textAlign: "center" }}>
                            Không có kết quả.
                          </div>
                        )}
                      </div>
                    )}
                  </section>

                  <section style={{ ...sectionStyle, marginBottom: 0 }}>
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
                      Đơn vị được duyệt thay (không cần là Leader)
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: "0.75rem" }}>
                      {approval.length === 0 && (
                        <span style={{ color: "var(--eq-text-muted, #94a3b8)", fontSize: "0.82rem", fontStyle: "italic" }}>
                          Chưa có quyền duyệt riêng.
                        </span>
                      )}
                      {approval.map((a) => {
                        const specLabels: Record<string, string> = {
                          GENERAL: "Chung",
                          UNION: "Công đoàn",
                          SCIENCE: "KHCN",
                          ACADEMIC: "Đào tạo",
                          YOUTH: "Đoàn TN",
                        };
                        const label = specLabels[a.specialty || "GENERAL"] || a.specialty || "Chung";
                        return (
                          <span key={`${a.orgUnitCode}-${a.specialty}`} style={chipStyle}>
                            {a.name} <span style={{ opacity: 0.6, fontSize: "0.72rem" }}>({label})</span>
                            <button
                              type="button"
                              onClick={() => onRemove("approval", a.orgUnitCode, a.specialty)}
                              disabled={busy}
                              style={{
                                background: "transparent",
                                border: "none",
                                color: "#fca5a5",
                                cursor: busy ? "wait" : "pointer",
                                padding: 0,
                                lineHeight: 1,
                                fontSize: "1rem",
                                fontWeight: 700
                              }}
                              aria-label="Remove"
                            >
                              ×
                            </button>
                          </span>
                        );
                      })}
                    </div>

                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", marginBottom: "0.5rem" }}>
                      <div style={{ flex: "1 1 180px", minWidth: 0 }}>
                        <input
                          value={orgQueryApproval}
                          onChange={(e) => setOrgQueryApproval(e.target.value)}
                          placeholder="Tìm đơn vị để thêm..."
                          style={inputStyle}
                        />
                      </div>
                      <div style={{ flex: "1 1 160px", minWidth: 0 }}>
                        <select
                          value={selectedSpecialty}
                          onChange={(e) => setSelectedSpecialty(e.target.value)}
                          style={{ ...inputStyle, padding: "0.45rem 0.5rem" }}
                        >
                          <option value="GENERAL">Chung (GENERAL)</option>
                          <option value="UNION">Công đoàn (UNION)</option>
                          <option value="SCIENCE">Nghiên cứu KH (SCIENCE)</option>
                          <option value="ACADEMIC">Đào tạo (ACADEMIC)</option>
                          <option value="YOUTH">Đoàn thanh niên (YOUTH)</option>
                        </select>
                      </div>
                    </div>

                    {orgQueryApproval.trim().length > 0 && (
                      <div
                        style={{
                          marginTop: "0.5rem",
                          maxHeight: 140,
                          overflowY: "auto",
                          border: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.08))",
                          background: "rgba(0, 0, 0, 0.15)",
                          borderRadius: 8
                        }}
                      >
                        {filterApprovalOrgs(orgQueryApproval).map((o) => (
                          <button
                            key={o.code}
                            type="button"
                            onClick={() => onAdd("approval", o.code)}
                            disabled={busy}
                            style={{
                              display: "block",
                              width: "100%",
                              textAlign: "left",
                              background: "transparent",
                              border: "none",
                              borderBottom: "1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.04))",
                              color: "var(--eq-primary, #f97316)",
                              padding: "0.55rem 0.8rem",
                              cursor: busy ? "wait" : "pointer",
                              fontSize: "0.85rem",
                              transition: "all 0.15s ease"
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.02)")}
                            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                          >
                            🛡️ {o.name}
                          </button>
                        ))}
                        {filterApprovalOrgs(orgQueryApproval).length === 0 && (
                          <div style={{ padding: "0.75rem", color: "var(--eq-text-muted, #94a3b8)", fontSize: "0.82rem", textAlign: "center" }}>
                            Không có kết quả.
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                </>
              ) : (
                <div style={{ color: "var(--eq-text-muted, #94a3b8)", textAlign: "center", padding: "3rem 2rem", fontStyle: "italic" }}>
                  Chọn một người dùng từ danh sách bên trên để xem và phân quyền đơn vị.
                </div>
              )}
            </>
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
          Đơn vị phụ chỉ ảnh hưởng tới việc gửi/duyệt PVCĐ; không thay đổi cơ cấu chính của tổ chức.
        </footer>
      </div>
    </div>
  );
}
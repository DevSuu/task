"use client";

import { Award, BarChart3, Bell, BookOpen, LogOut, Map as MapIcon, Plus, Settings, Trash2, Users } from "lucide-react";
import React, { useCallback, useEffect, useState } from "react";
import { fmtDate, fmtDateTime, isEquipStaffUser, isPrivilegedRole, simRequest, simUploadMultipart, stripHtml } from "./api";
import styles from "./iphone-simulator.module.css";
import {
  SimAdminEquipmentResponse,
  SimAnalyticsResponse,
  SimApiTraceItem,
  SimNotification,
  SimPvcActivity,
  SimPvcDefinition,
  SimPvcOrgUnit,
  SimPvcSummary,
  SimRoadmapUser,
  SimTeamMember,
  SimTeamOrg,
  SimUser,
  SimWikiDoc,
  SimWorkspaceModule,
} from "./types";

interface Props {
  token: string;
  currentUser: SimUser;
  activeModule: SimWorkspaceModule;
  onModuleChange: (m: SimWorkspaceModule) => void;
  onUnreadChange: (count: number) => void;
  onSignOut: () => void;
  onTrace: (t: SimApiTraceItem) => void;
}

export function NativeSimWorkspaceTab({
  token,
  currentUser,
  activeModule,
  onModuleChange,
  onUnreadChange,
  onSignOut,
  onTrace,
}: Props) {
  const [hubTab, setHubTab] = useState<"apps" | "inbox">("apps");
  const [notifications, setNotifications] = useState<SimNotification[]>([]);
  const [weeklyPref, setWeeklyPref] = useState(false);

  const loadHub = useCallback(async () => {
    const [notifs, pref] = await Promise.all([
      simRequest<SimNotification[]>("/api/notifications?limit=30", { token, onTrace }),
      simRequest<{ weeklyBriefingEnabled?: boolean }>("/api/users/preferences", { token, onTrace }).catch(() => ({ weeklyBriefingEnabled: false })),
    ]);
    const list = Array.isArray(notifs) ? notifs : [];
    setNotifications(list);
    onUnreadChange(list.filter((n) => !n.isRead).length);
    setWeeklyPref(Boolean(pref.weeklyBriefingEnabled));
  }, [token, onUnreadChange, onTrace]);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const isAdminOrStaff = isEquipStaffUser(currentUser) || (currentUser.role || "").toUpperCase() === "ADMIN";

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", position: "relative" }}>
      <div className={styles.navHeader}>
        <h3 className={styles.navTitle}>Tổng hợp & Tiện ích</h3>
        {hubTab === "inbox" ? (
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => void simRequest("/api/notifications", { method: "PATCH", token, body: { markAllRead: true }, onTrace }).then(loadHub)}
            >
              Đọc hết
            </button>
            <button
              type="button"
              className={styles.iconCircleBtn}
              style={{ color: "#f87171" }}
              onClick={() => void simRequest("/api/notifications", { method: "DELETE", token, onTrace }).then(loadHub)}
              title="Xóa hết thông báo"
            >
              <Trash2 size={15} />
            </button>
          </div>
        ) : (
          <button type="button" className={styles.iconBtn} style={{ color: "#f87171" }} onClick={onSignOut}>
            <LogOut size={13} />
            <span>Thoát</span>
          </button>
        )}
      </div>

      {/* 2-Segment Switcher */}
      <div className={styles.segmentedBar}>
        <button type="button" className={`${styles.segBtn} ${hubTab === "apps" ? styles.segBtnActive : ""}`} onClick={() => setHubTab("apps")}>
          Tiện ích
        </button>
        <button type="button" className={`${styles.segBtn} ${hubTab === "inbox" ? styles.segBtnActive : ""}`} onClick={() => setHubTab("inbox")}>
          Thông báo ({unreadCount})
        </button>
      </div>

      {hubTab === "apps" ? (
        <div className={styles.scrollBody} style={{ paddingBottom: 24 }}>
          <div className={styles.card}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <strong style={{ fontSize: 15 }}>{currentUser.name || currentUser.fullName || currentUser.email}</strong>
                <div style={{ fontSize: 11, color: "#94a3b8" }}>{currentUser.email}</div>
              </div>
              <span className={styles.pill} style={{ background: "rgba(56,189,248,0.2)", color: "#38bdf8" }}>
                {(currentUser.role || "STAFF").toUpperCase()}
              </span>
            </div>
            <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12, color: "#cbd5e1" }}>
              <span>Email tổng hợp sáng Thứ 2</span>
              <input
                type="checkbox"
                checked={weeklyPref}
                onChange={async (e) => {
                  const next = e.target.checked;
                  setWeeklyPref(next);
                  await simRequest("/api/users/preferences", { method: "PATCH", token, body: { weeklyBriefingEnabled: next }, onTrace });
                }}
              />
            </label>
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              className={`${styles.card} ${styles.cardInteractive}`}
              style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderColor: "#f97316" }}
              onClick={() => setHubTab("inbox")}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: "#f97316" }}>
                <Bell size={16} />
                Bạn có {unreadCount} thông báo mới
              </span>
              <span style={{ fontSize: 12, color: "#38bdf8", fontWeight: 700 }}>Xem →</span>
            </button>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <button type="button" className={`${styles.card} ${styles.cardInteractive}`} onClick={() => onModuleChange("roadmap")}>
              <MapIcon size={20} color="#38bdf8" />
              <strong style={{ fontSize: 13 }}>Lộ trình Roadmap</strong>
              <span style={{ fontSize: 11, color: "#94a3b8" }}>Tải việc 40h & việc tắc</span>
            </button>
            <button type="button" className={`${styles.card} ${styles.cardInteractive}`} onClick={() => onModuleChange("pvc")}>
              <Award size={20} color="#34d399" />
              <strong style={{ fontSize: 13 }}>Định mức PVCD</strong>
              <span style={{ fontSize: 11, color: "#94a3b8" }}>Khai báo, tệp, phê duyệt</span>
            </button>
            <button type="button" className={`${styles.card} ${styles.cardInteractive}`} onClick={() => onModuleChange("wiki")}>
              <BookOpen size={20} color="#fbbf24" />
              <strong style={{ fontSize: 13 }}>Kho Wiki</strong>
              <span style={{ fontSize: 11, color: "#94a3b8" }}>Tài liệu & quy trình</span>
            </button>
            <button type="button" className={`${styles.card} ${styles.cardInteractive}`} onClick={() => onModuleChange("analytics")}>
              <BarChart3 size={20} color="#f97316" />
              <strong style={{ fontSize: 13 }}>Phân tích KPI</strong>
              <span style={{ fontSize: 11, color: "#94a3b8" }}>Thống kê L1–L4 & DX</span>
            </button>
            <button type="button" className={`${styles.card} ${styles.cardInteractive}`} onClick={() => onModuleChange("team")}>
              <Users size={20} color="#38bdf8" />
              <strong style={{ fontSize: 13 }}>Nhân sự & Khoa</strong>
              <span style={{ fontSize: 11, color: "#94a3b8" }}>Thành viên & lãnh đạo</span>
            </button>
            {isAdminOrStaff && (
              <button type="button" className={`${styles.card} ${styles.cardInteractive}`} onClick={() => onModuleChange("admin")}>
                <Settings size={20} color="#f87171" />
                <strong style={{ fontSize: 13 }}>Quản trị Hệ thống</strong>
                <span style={{ fontSize: 11, color: "#94a3b8" }}>Thiết bị, kho, chữ UI</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className={styles.scrollBody} style={{ paddingBottom: 24 }}>
          {notifications.length === 0 ? (
            <div style={{ textAlign: "center", padding: 36, color: "#94a3b8", fontSize: 13 }}>Hộp thư thông báo trống.</div>
          ) : (
            notifications.map((n) => (
              <div key={n.id} className={styles.card}>
                <div style={{ fontSize: 13, color: n.isRead ? "#94a3b8" : "#ffffff", lineHeight: 1.4 }}>{n.content}</div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "#64748b" }}>
                  <span>{fmtDateTime(n.createdAt)}</span>
                  {!n.isRead && (
                    <button
                      type="button"
                      className={styles.iconBtn}
                      onClick={() => void simRequest("/api/notifications", { method: "PATCH", token, body: { id: n.id }, onTrace }).then(loadHub)}
                    >
                      Đã đọc
                    </button>
                  )}
                </div>
                {n.type === "SWAP_REQUEST" && n.actionLinkId && (
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      style={{ flex: 1, justifyContent: "center", color: "#34d399" }}
                      onClick={() =>
                        void simRequest("/api/calendar/swaps", {
                          method: "PATCH",
                          token,
                          body: { swapRequestId: n.actionLinkId, action: "APPROVE" },
                          onTrace,
                        }).then(loadHub)
                      }
                    >
                      ✓ Chấp nhận đổi phòng
                    </button>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      style={{ flex: 1, justifyContent: "center", color: "#f87171" }}
                      onClick={() =>
                        void simRequest("/api/calendar/swaps", {
                          method: "PATCH",
                          token,
                          body: { swapRequestId: n.actionLinkId, action: "REJECT" },
                          onTrace,
                        }).then(loadHub)
                      }
                    >
                      ✕ Từ chối
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {activeModule === "roadmap" && <SimRoadmapScreen token={token} onTrace={onTrace} onBack={() => onModuleChange("menu")} />}
      {activeModule === "pvc" && <SimPvcScreen token={token} currentUser={currentUser} onTrace={onTrace} onBack={() => onModuleChange("menu")} />}
      {activeModule === "wiki" && <SimWikiScreen token={token} onTrace={onTrace} onBack={() => onModuleChange("menu")} />}
      {activeModule === "analytics" && <SimAnalyticsScreen token={token} onTrace={onTrace} onBack={() => onModuleChange("menu")} />}
      {activeModule === "team" && <SimTeamScreen token={token} currentUser={currentUser} onTrace={onTrace} onBack={() => onModuleChange("menu")} />}
      {activeModule === "admin" && <SimAdminScreen token={token} onTrace={onTrace} onBack={() => onModuleChange("menu")} />}
    </div>
  );
}

function SimRoadmapScreen({ token, onTrace, onBack }: { token: string; onTrace: (t: SimApiTraceItem) => void; onBack: () => void }) {
  const [rows, setRows] = useState<SimRoadmapUser[]>([]);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  useEffect(() => {
    void simRequest<SimRoadmapUser[]>("/api/roadmap", { token, onTrace }).then(setRows);
  }, [token, onTrace]);
  return (
    <div className={styles.pushScreen}>
      <div className={styles.navHeader}>
        <button type="button" className={styles.iconBtn} onClick={onBack}>‹ Quay lại</button>
        <strong style={{ fontSize: 14 }}>Lộ trình & Tải công việc</strong>
        <span />
      </div>
      <div className={styles.scrollBody} style={{ paddingBottom: 24 }}>
        {rows.map((u) => {
          const pct = Math.min(100, Math.max(0, Math.round((u.activeHours / 40) * 100)));
          return (
            <div key={u.id} className={styles.card}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: 14 }}>{u.name || "Thành viên"}</strong>
                <span className={styles.pill} style={{ background: u.isOverbooked ? "rgba(248,113,113,0.2)" : "rgba(52,211,153,0.2)", color: u.isOverbooked ? "#f87171" : "#34d399" }}>
                  {u.activeHours.toFixed(1)} / 40h
                </span>
              </div>
              <div className={styles.progressTrack}>
                <div
                  className={styles.progressFill}
                  style={{ width: `${pct}%`, background: u.isOverbooked ? "#ef4444" : undefined }}
                />
              </div>
              {u.tasks.map((t) => (
                <div key={t.id} style={{ background: "#20273f", padding: 10, borderRadius: 11 }}>
                  <button
                    type="button"
                    style={{ width: "100%", textAlign: "left", background: "none", border: "none", color: "#fff", cursor: "pointer", padding: 0 }}
                    onClick={() => setExpandedTaskId(expandedTaskId === t.id ? null : t.id)}
                  >
                    <div style={{ fontSize: 13, fontWeight: 700 }}>{t.title}</div>
                    <div style={{ fontSize: 11, color: "#38bdf8", marginTop: 2 }}>{t.hours}h • {t.status} • {t.progress || 0}%</div>
                  </button>
                  {expandedTaskId === t.id && (
                    <div style={{ marginTop: 6, fontSize: 11, color: "#fbbf24" }}>
                      {(t.stuckSubtasks || []).length === 0
                        ? "Không có việc con tắc nghẽn."
                        : t.stuckSubtasks?.map((s, idx) => (
                            <div key={idx}>• {s.title} ({s.assigneeName}) — Trễ {s.overdueDays} ngày</div>
                          ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SimPvcScreen({ token, currentUser, onTrace, onBack }: { token: string; currentUser: SimUser; onTrace: (t: SimApiTraceItem) => void; onBack: () => void }) {
  const [activities, setActivities] = useState<SimPvcActivity[]>([]);
  const [summary, setSummary] = useState<SimPvcSummary | null>(null);
  const [defs, setDefs] = useState<SimPvcDefinition[]>([]);
  const [orgs, setOrgs] = useState<SimPvcOrgUnit[]>([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [canApprove, setCanApprove] = useState(false);
  const [showSubmit, setShowSubmit] = useState(false);

  const [name, setName] = useState("");
  const [year, setYear] = useState("2025-2026");
  const [defId, setDefId] = useState("");
  const [unitCode, setUnitCode] = useState("");
  const [hours, setHours] = useState("10");
  const [files, setFiles] = useState<FileList | null>(null);

  const loadPvc = useCallback(async () => {
    const [listRes, defRes, orgRes, ctxRes] = await Promise.all([
      simRequest<{ activities: SimPvcActivity[]; summary: SimPvcSummary }>("/api/pvc/activities", { token, onTrace }),
      simRequest<{ definitions: SimPvcDefinition[] }>("/api/pvc/activity-definitions", { token, onTrace }),
      simRequest<{ orgUnits: SimPvcOrgUnit[] }>("/api/pvc/org-units", { token, onTrace }),
      simRequest<{ context: { pvcRole?: string; approvalOrgUnitIds?: string[] } }>("/api/pvc/user-context", { token, onTrace }),
    ]);
    setActivities(listRes.activities || []);
    setSummary(listRes.summary || null);
    setDefs(defRes.definitions || []);
    setOrgs(orgRes.orgUnits || []);
    if (!unitCode && orgRes.orgUnits?.[0]) setUnitCode(orgRes.orgUnits[0].code);
    const isAdmin = (currentUser.role || "").toUpperCase() === "ADMIN";
    setCanApprove(isAdmin || Boolean(ctxRes.context.pvcRole) || (ctxRes.context.approvalOrgUnitIds?.length || 0) > 0);
  }, [token, currentUser.role, unitCode, onTrace]);

  useEffect(() => {
    void loadPvc();
  }, [loadPvc]);

  const visibleActivities = activities.filter((a) => statusFilter === "all" || a.status === statusFilter);

  return (
    <div className={styles.pushScreen}>
      <div className={styles.navHeader}>
        <button type="button" className={styles.iconBtn} onClick={onBack}>‹ Quay lại</button>
        <strong style={{ fontSize: 14 }}>Định mức PVCD</strong>
        <span />
      </div>

      <div className={styles.chipRow}>
        {[
          ["all", "Tất cả"],
          ["pending", "Chờ duyệt"],
          ["approved", "Đã duyệt"],
          ["rejected", "Từ chối"],
        ].map(([k, lbl]) => (
          <button key={k} type="button" className={`${styles.stagePill} ${statusFilter === k ? styles.stagePillActive : ""}`} onClick={() => setStatusFilter(k)}>
            {lbl}
          </button>
        ))}
      </div>

      <div className={styles.scrollBody}>
        {summary && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
            <div className={styles.card}><strong style={{ color: "#38bdf8" }}>{summary.total}</strong><span style={{ fontSize: 10 }}>Tổng</span></div>
            <div className={styles.card}><strong style={{ color: "#34d399" }}>{summary.approvedCount}</strong><span style={{ fontSize: 10 }}>Đã duyệt</span></div>
            <div className={styles.card}><strong style={{ color: "#f97316" }}>{summary.approvedCreditSum.toFixed(1)}h</strong><span style={{ fontSize: 10 }}>Giờ quy đổi</span></div>
          </div>
        )}
        {visibleActivities.map((a) => {
          const isOwner = a.submittedById === currentUser.id;
          return (
            <div key={a.id} className={styles.card}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <strong style={{ fontSize: 13 }}>{a.activityName}</strong>
                <span className={styles.pill} style={{ background: a.status === "approved" ? "rgba(52,211,153,0.2)" : a.status === "rejected" ? "rgba(248,113,113,0.2)" : "rgba(251,191,36,0.2)", color: a.status === "approved" ? "#34d399" : a.status === "rejected" ? "#f87171" : "#fbbf24" }}>
                  {a.status}
                </span>
              </div>
              <div style={{ fontSize: 12, color: "#94a3b8" }}>{a.submitterName} • {a.academicYear} • +{a.creditHours}h</div>
              {a.status === "pending" && (canApprove || isOwner) && (
                <div style={{ display: "flex", gap: 6 }}>
                  {canApprove && (
                    <>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        style={{ flex: 1, justifyContent: "center", color: "#34d399" }}
                        onClick={() => void simRequest(`/api/pvc/activities/${a.id}/decision`, { method: "POST", token, body: { status: "approved" }, onTrace }).then(loadPvc)}
                      >
                        ✓ Duyệt
                      </button>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        style={{ flex: 1, justifyContent: "center", color: "#f87171" }}
                        onClick={() => void simRequest(`/api/pvc/activities/${a.id}/decision`, { method: "POST", token, body: { status: "rejected", rejectionReason: "Thiếu minh chứng" }, onTrace }).then(loadPvc)}
                      >
                        ✕ Từ chối
                      </button>
                    </>
                  )}
                  {isOwner && (
                    <button
                      type="button"
                      className={styles.iconBtn}
                      style={{ color: "#f87171" }}
                      onClick={() => void simRequest(`/api/pvc/activities/${a.id}`, { method: "DELETE", token, onTrace }).then(loadPvc)}
                    >
                      Rút
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <button type="button" className={styles.fab} onClick={() => setShowSubmit(true)}>
        <Plus size={16} strokeWidth={2.6} />
        <span>Khai báo PVCD</span>
      </button>

      {showSubmit && (
        <div className={styles.sheetOverlay} onClick={() => setShowSubmit(false)}>
          <div className={styles.sheetPanel} onClick={(e) => e.stopPropagation()}>
            <div className={styles.navHeader}>
              <strong style={{ fontSize: 14 }}>Nộp hồ sơ PVCD</strong>
              <button type="button" className={styles.iconBtn} onClick={() => setShowSubmit(false)}>Đóng</button>
            </div>
            <form
              className={styles.scrollBody}
              style={{ paddingBottom: 20 }}
              onSubmit={async (e) => {
                e.preventDefault();
                const fd = new FormData();
                fd.append("academicYear", year);
                fd.append("activityDefId", defId);
                fd.append("activityName", name);
                fd.append("approvalUnitCode", unitCode);
                fd.append("creditHours", hours);
                if (files) Array.from(files).forEach((f) => fd.append("files", f));
                await simUploadMultipart("/api/pvc/activities", fd, token, onTrace);
                setName("");
                setShowSubmit(false);
                await loadPvc();
              }}
            >
              <input className={styles.simInput} placeholder="Năm học" value={year} onChange={(e) => setYear(e.target.value)} />
              <select
                className={styles.simInput}
                value={defId}
                onChange={(e) => {
                  setDefId(e.target.value);
                  const d = defs.find((x) => (x.code || x.id) === e.target.value);
                  if (d) {
                    if (!name) setName(d.name);
                    setHours(String(d.maxCredits ?? d.creditHours ?? 10));
                  }
                }}
              >
                <option value="">-- Chọn danh mục định mức --</option>
                {defs.map((d) => (
                  <option key={d.code || d.id || d.name} value={d.code || d.id || ""}>{d.name}</option>
                ))}
              </select>
              <input className={styles.simInput} placeholder="Tên hoạt động cụ thể *" value={name} onChange={(e) => setName(e.target.value)} required />
              <select className={styles.simInput} value={unitCode} onChange={(e) => setUnitCode(e.target.value)}>
                {orgs.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}
              </select>
              <input className={styles.simInput} type="number" step="0.5" value={hours} onChange={(e) => setHours(e.target.value)} />
              <input type="file" multiple style={{ fontSize: 12 }} onChange={(e) => setFiles(e.target.files)} />
              <button type="submit" className={`${styles.iconBtn} ${styles.iconBtnPrimary}`} style={{ justifyContent: "center", minHeight: 44 }}>
                Nộp hồ sơ
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function SimWikiScreen({ token, onTrace, onBack }: { token: string; onTrace: (t: SimApiTraceItem) => void; onBack: () => void }) {
  const [docs, setDocs] = useState<SimWikiDoc[]>([]);
  const [orgs, setOrgs] = useState<{ id: string; name: string }[]>([]);
  const [showNew, setShowNew] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [orgId, setOrgId] = useState("");
  const load = useCallback(async () => {
    const res = await simRequest<{ documents: SimWikiDoc[]; orgs: { id: string; name: string }[] }>("/api/wiki", { token, onTrace });
    setDocs(res.documents || []);
    setOrgs(res.orgs || []);
    if (!orgId && res.orgs?.[0]) setOrgId(res.orgs[0].id);
  }, [token, orgId, onTrace]);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <div className={styles.pushScreen}>
      <div className={styles.navHeader}>
        <button type="button" className={styles.iconBtn} onClick={onBack}>‹ Quay lại</button>
        <strong style={{ fontSize: 14 }}>Kho Tài liệu Wiki</strong>
        <span />
      </div>
      <div className={styles.scrollBody}>
        {docs.map((d) => (
          <div key={d.id} className={styles.card}>
            <strong style={{ fontSize: 14 }}>{d.title}</strong>
            <div style={{ fontSize: 12, color: "#94a3b8", lineHeight: 1.4 }}>{stripHtml(d.content).slice(0, 140)}</div>
            <div style={{ fontSize: 11, color: "#38bdf8" }}>{d.orgUnit.name} • {fmtDate(d.updatedAt)}</div>
          </div>
        ))}
      </div>
      <button type="button" className={styles.fab} onClick={() => setShowNew(true)}>
        <Plus size={16} strokeWidth={2.6} />
        <span>Viết Wiki</span>
      </button>
      {showNew && (
        <div className={styles.sheetOverlay} onClick={() => setShowNew(false)}>
          <div className={styles.sheetPanel} onClick={(e) => e.stopPropagation()}>
            <div className={styles.navHeader}>
              <strong style={{ fontSize: 14 }}>Tạo Wiki mới</strong>
              <button type="button" className={styles.iconBtn} onClick={() => setShowNew(false)}>Đóng</button>
            </div>
            <form
              className={styles.scrollBody}
              style={{ paddingBottom: 20 }}
              onSubmit={async (e) => {
                e.preventDefault();
                await simRequest("/api/wiki", { method: "POST", token, body: { title, content, orgUnitId: orgId }, onTrace });
                setTitle("");
                setContent("");
                setShowNew(false);
                await load();
              }}
            >
              <input className={styles.simInput} placeholder="Tiêu đề *" value={title} onChange={(e) => setTitle(e.target.value)} required />
              <select className={styles.simInput} value={orgId} onChange={(e) => setOrgId(e.target.value)}>
                {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
              <textarea className={styles.simInput} rows={5} placeholder="Nội dung *" value={content} onChange={(e) => setContent(e.target.value)} required />
              <button type="submit" className={`${styles.iconBtn} ${styles.iconBtnPrimary}`} style={{ justifyContent: "center", minHeight: 44 }}>
                Lưu tài liệu
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function SimAnalyticsScreen({ token, onTrace, onBack }: { token: string; onTrace: (t: SimApiTraceItem) => void; onBack: () => void }) {
  const [res, setRes] = useState<SimAnalyticsResponse | null>(null);
  useEffect(() => {
    void simRequest<SimAnalyticsResponse>("/api/analytics", { token, onTrace }).then(setRes);
  }, [token, onTrace]);

  const maxPersonal = Math.max(1, ...(res?.personal?.byStatus || []).map((r) => r.value));
  const maxDiv = Math.max(1, ...(res?.level1?.byDivision || []).map((r) => r.value));

  return (
    <div className={styles.pushScreen}>
      <div className={styles.navHeader}>
        <button type="button" className={styles.iconBtn} onClick={onBack}>‹ Quay lại</button>
        <strong style={{ fontSize: 14 }}>Phân tích & KPI</strong>
        <span />
      </div>
      <div className={styles.scrollBody} style={{ paddingBottom: 24 }}>
        {res && (
          <>
            <span className={styles.pill} style={{ alignSelf: "flex-start", background: "rgba(56,189,248,0.2)", color: "#38bdf8" }}>
              Cấp truy cập dữ liệu: Level {res.accessLevel}
            </span>
            {res.personal && (
              <div className={styles.card}>
                <strong style={{ fontSize: 13 }}>Tổng quan Cá nhân</strong>
                <div style={{ fontSize: 12, color: "#cbd5e1" }}>
                  Điểm: {res.personal.points} • Giờ họp: {res.personal.meetingBurn}h • Wiki: {res.personal.wikiCount}
                </div>
                {res.personal.byStatus.map((row) => (
                  <div key={row.name} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                      <span>{row.name}</span>
                      <strong style={{ color: "#38bdf8" }}>{row.value}</strong>
                    </div>
                    <div className={styles.progressTrack}>
                      <div className={styles.progressFill} style={{ width: `${Math.round((row.value / maxPersonal) * 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
            {res.level1 && (
              <div className={styles.card}>
                <strong style={{ fontSize: 13 }}>Báo cáo Toàn viện (Level 1)</strong>
                <div style={{ fontSize: 12, color: "#fbbf24" }}>Công việc liên đơn vị: {res.level1.crossDivTasks}</div>
                {res.level1.byDivision.map((row) => (
                  <div key={row.name} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                      <span>{row.name}</span>
                      <strong style={{ color: "#34d399" }}>{row.value}</strong>
                    </div>
                    <div className={styles.progressTrack}>
                      <div className={styles.progressFill} style={{ width: `${Math.round((row.value / maxDiv) * 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function SimTeamScreen({ token, currentUser, onTrace, onBack }: { token: string; currentUser: SimUser; onTrace: (t: SimApiTraceItem) => void; onBack: () => void }) {
  const [members, setMembers] = useState<SimTeamMember[]>([]);
  const [orgs, setOrgs] = useState<SimTeamOrg[]>([]);
  const [tab, setTab] = useState<"members" | "orgs">("members");
  const isAdmin = isPrivilegedRole(currentUser);
  useEffect(() => {
    void simRequest<{ members: SimTeamMember[]; orgs: SimTeamOrg[] }>("/api/team", { token, onTrace }).then((r) => {
      setMembers(r.members || []);
      setOrgs(r.orgs || []);
    });
  }, [token, onTrace]);
  return (
    <div className={styles.pushScreen}>
      <div className={styles.navHeader}>
        <button type="button" className={styles.iconBtn} onClick={onBack}>‹ Quay lại</button>
        <strong style={{ fontSize: 14 }}>Nhân sự & Tổ chức</strong>
        <span />
      </div>
      <div className={styles.segmentedBar}>
        <button type="button" className={`${styles.segBtn} ${tab === "members" ? styles.segBtnActive : ""}`} onClick={() => setTab("members")}>
          Nhân sự ({members.length})
        </button>
        <button type="button" className={`${styles.segBtn} ${tab === "orgs" ? styles.segBtnActive : ""}`} onClick={() => setTab("orgs")}>
          Đơn vị ({orgs.length})
        </button>
      </div>
      <div className={styles.scrollBody} style={{ paddingBottom: 24 }}>
        {tab === "members"
          ? members.map((m) => (
              <div key={m.id} className={styles.card}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong style={{ fontSize: 13 }}>{m.name || m.email}</strong>
                  <span className={styles.pill} style={{ background: "rgba(56,189,248,0.2)", color: "#38bdf8" }}>{m.role}</span>
                </div>
                <div style={{ fontSize: 12, color: "#94a3b8" }}>{m.orgUnit?.name || "Chưa gán đơn vị"} • {m.velocityPoints || 0} điểm</div>
                {isAdmin && <div style={{ fontSize: 11, color: "#64748b" }}>{m.tasksAssigned?.length || 0} việc • {m.eventsAssigned?.length || 0} lịch</div>}
              </div>
            ))
          : orgs.map((o) => (
              <div key={o.id} className={styles.card}>
                <strong style={{ fontSize: 13 }}>{o.name} (Cấp {o.level})</strong>
                {(o.leaders || []).map((l) => (
                  <div key={l.id} style={{ fontSize: 12, color: "#38bdf8" }}>
                    ★ {l.user?.name || "Lãnh đạo"} — {l.title}
                  </div>
                ))}
              </div>
            ))}
      </div>
    </div>
  );
}

function SimAdminScreen({ token, onTrace, onBack }: { token: string; onTrace: (t: SimApiTraceItem) => void; onBack: () => void }) {
  const [data, setData] = useState<SimAdminEquipmentResponse | null>(null);
  const [uiText, setUiText] = useState<{ defaults: Record<string, Record<string, string>>; overrides: Record<string, Record<string, string>> } | null>(null);
  const [sub, setSub] = useState<"machines" | "maint" | "cons" | "train" | "roles" | "logs" | "uitext">("machines");
  const load = useCallback(async () => {
    const [res, ui] = await Promise.all([
      simRequest<SimAdminEquipmentResponse>("/api/mobile/admin-equipment", { token, onTrace }),
      simRequest<{ defaults: Record<string, Record<string, string>>; overrides: Record<string, Record<string, string>> }>("/api/admin/ui-text", { token, onTrace }).catch(() => null),
    ]);
    setData(res);
    setUiText(ui);
  }, [token, onTrace]);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <div className={styles.pushScreen}>
      <div className={styles.navHeader}>
        <button type="button" className={styles.iconBtn} onClick={onBack}>‹ Quay lại</button>
        <strong style={{ fontSize: 14 }}>Quản trị Hệ thống</strong>
        <button type="button" className={styles.iconBtn} onClick={() => void load()}>Tải lại</button>
      </div>
      <div className={styles.chipRow}>
        {(
          [
            ["machines", "Máy móc"],
            ["maint", "Bảo trì"],
            ["cons", "Vật tư"],
            ["train", "Tập huấn"],
            ["roles", "Phân quyền"],
            ["logs", "Nhật ký"],
            ["uitext", "Chữ UI"],
          ] as const
        ).map(([k, lbl]) => (
          <button key={k} type="button" className={`${styles.stagePill} ${sub === k ? styles.stagePillActive : ""}`} onClick={() => setSub(k)}>
            {lbl}
          </button>
        ))}
      </div>
      <div className={styles.scrollBody} style={{ paddingBottom: 24 }}>
        {sub === "machines" &&
          (data?.machines || []).map((m) => (
            <div key={m.id} className={styles.card}>
              <strong style={{ fontSize: 13 }}>{m.name}</strong>
              <div style={{ fontSize: 11, color: "#38bdf8" }}>QR: {m.qrToken} • {m.status}</div>
              <button
                type="button"
                className={styles.iconBtn}
                onClick={() => void simRequest(`/api/admin/machines/${m.id}/qr`, { method: "POST", token, body: { action: "regenerate" }, onTrace }).then(load)}
              >
                Đổi mã QR
              </button>
            </div>
          ))}
        {sub === "maint" &&
          (data?.machines || []).map((m) => (
            <div key={m.id} className={styles.card}>
              <strong style={{ fontSize: 13 }}>{m.name}</strong>
              <div style={{ fontSize: 12, color: "#94a3b8" }}>
                {m.runtimeHours.toFixed(1)} / {m.maintenanceThresholdHours}h
              </div>
              <button
                type="button"
                className={styles.iconBtn}
                style={{ color: "#34d399" }}
                onClick={() => void simRequest("/api/admin/maintenance", { method: "POST", token, body: { machineId: m.id, action: "complete_reset" }, onTrace }).then(load)}
              >
                Hoàn tất & Reset giờ
              </button>
            </div>
          ))}
        {sub === "cons" &&
          (data?.consumables || []).map((c) => (
            <div key={c.id} className={styles.card} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <strong style={{ fontSize: 13 }}>{c.name}</strong>
                <div style={{ fontSize: 11, color: "#94a3b8" }}>Tồn: {c.stockLevel} {c.unit || ""}</div>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={() => void simRequest("/api/admin/consumables", { method: "PATCH", token, body: { id: c.id, stockLevel: Math.max(0, c.stockLevel - 1) }, onTrace }).then(load)}
                >
                  -1
                </button>
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={() => void simRequest("/api/admin/consumables", { method: "PATCH", token, body: { id: c.id, stockLevel: c.stockLevel + 1 }, onTrace }).then(load)}
                >
                  +1
                </button>
              </div>
            </div>
          ))}
        {sub === "train" &&
          (data?.trainingRecords || []).map((r) => (
            <div key={r.id} className={styles.card}>
              <strong style={{ fontSize: 13 }}>{data?.profiles.find((p) => p.id === r.userId)?.fullName || r.userId}</strong>
              <div style={{ fontSize: 12, color: "#38bdf8" }}>{r.machineType || r.machineId}</div>
            </div>
          ))}
        {sub === "roles" &&
          (data?.profiles || []).map((p) => (
            <div key={p.id} className={styles.card} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div>
                <strong style={{ fontSize: 13 }}>{p.fullName}</strong>
                <div style={{ fontSize: 11, color: "#94a3b8" }}>{p.email || p.department || ""}</div>
              </div>
              <select
                className={styles.simInput}
                style={{ width: 132 }}
                value={p.role}
                onChange={async (e) => {
                  await simRequest("/api/admin/equip-users", {
                    method: "PATCH",
                    token,
                    body: { userId: p.id, equipHubRole: e.target.value },
                    onTrace,
                  });
                  await load();
                }}
              >
                {["admin", "lead_technician", "safety_officer", "supporting_staff", "leader", "lecturer", "student"].map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
          ))}
        {sub === "logs" &&
          (data?.notifications || []).map((l) => (
            <div key={l.id} className={styles.card}>
              <strong style={{ fontSize: 12 }}>{l.title || "Log"}</strong>
              <div style={{ fontSize: 11, color: "#94a3b8" }}>{l.message}</div>
            </div>
          ))}
        {sub === "uitext" &&
          Object.entries(uiText?.defaults?.vi || {}).slice(0, 30).map(([k, val]) => (
            <div key={k} className={styles.card}>
              <strong style={{ fontSize: 11, color: "#38bdf8" }}>{k}</strong>
              <div style={{ fontSize: 12 }}>{uiText?.overrides?.vi?.[k] ?? val}</div>
            </div>
          ))}
      </div>
    </div>
  );
}

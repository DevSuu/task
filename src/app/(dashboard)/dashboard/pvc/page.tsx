// @ts-nocheck
"use client";

import { useSession } from "next-auth/react";
import { useCallback, useMemo, useState } from "react";
import useSWR from "swr";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  canActAsPvcApprover,
  canSubmitPvcByLevel,
  isPvcBoardCatalogView,
} from "@/lib/pvc/levelPolicy.shared";
import styles from "./pvc.module.css";
import PvcCatalogManager from "@/components/PvcCatalogManager";
import PvcUserAssignmentsManager from "@/components/PvcUserAssignmentsManager";

const fetcher = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(await r.text());
  return r.json();
};

const normalizeSearchText = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

type ActivityRow = {
  id: string;
  activityName: string;
  academicYear: string;
  status: string;
  submitterName: string;
  submitterPvcOrgUnitCode: string | null;
  approvalUnitCode: string | null;
  approvalUnitName: string | null;
  creditHours: number;
  evidence: { hasEvidence: boolean; files: { id: string; originalName: string }[] };
  rejectionReason?: string | null;
  submittedById: string;
};

export default function PvcDashboardPage() {
  const { t } = useLanguage();
  const { data: session } = useSession();
  const [tab, setTab] = useState<"mine" | "pending">("mine");
  const [q, setQ] = useState("");
  const [academicYear, setAcademicYear] = useState("");
  const [status, setStatus] = useState<"" | "pending" | "approved" | "rejected">("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [submitErr, setSubmitErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [detailErr, setDetailErr] = useState<string | null>(null);
  const [dangerErr, setDangerErr] = useState<string | null>(null);
  const [resubmitOpen, setResubmitOpen] = useState(false);
  const [replaceEvidence, setReplaceEvidence] = useState(true);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkErr, setBulkErr] = useState<string | null>(null);
  const [pendingDefFilter, setPendingDefFilter] = useState<string>("");
  const [selectedDefinitionId, setSelectedDefinitionId] = useState("");
  const [selectedApprovalUnitCode, setSelectedApprovalUnitCode] = useState("");
  const [participantCount, setParticipantCount] = useState(1);
  const [baseCreditHours, setBaseCreditHours] = useState(0);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [assignmentsOpen, setAssignmentsOpen] = useState(false);
  const [forwardOpen, setForwardOpen] = useState(false);
  const [forwardUnitCode, setForwardUnitCode] = useState("");
  const [forwardNote, setForwardNote] = useState("");
  const [forwardBusy, setForwardBusy] = useState(false);
  const [forwardErr, setForwardErr] = useState<string | null>(null);

  const role = session?.user?.role;
  const pvc = session?.user?.pvcRole;
  const orgUnitLevel = session?.user?.orgUnitLevel ?? null;
  const managesPvc = Boolean(session?.user?.managesPvcApprovalUnit) || role === "Leader";

  const isAdmin = role === "Admin";
  const isBoardCatalog = isPvcBoardCatalogView({
    orgUnitLevel,
    isAppAdmin: isAdmin,
    managesPvcApprovalUnit: managesPvc,
    pvcRole: pvc ?? null,
  });
  const isApprover = role === "Leader" || canActAsPvcApprover({
    isAppAdmin: isAdmin,
    appRole: role || "Employee",
    managesPvcApprovalUnit: managesPvc,
    pvcRole: pvc ?? null,
    orgUnitLevel,
  });
  const canSubmit = canSubmitPvcByLevel({
    orgUnitLevel,
    appRole: role || "Employee",
    isAppAdmin: isAdmin,
    boardCatalogView: isBoardCatalog,
  });

  const activitiesUrl = useMemo(() => {
    if (!session) return null;
    const sp = new URLSearchParams();
    sp.set("includeTotals", "1");
    sp.set("limit", "500");
    if (q.trim()) sp.set("q", q.trim());
    if (academicYear.trim()) sp.set("academicYear", academicYear.trim());
    if (tab === "pending") {
      sp.set("status", "pending");
      if (pendingDefFilter.trim()) sp.set("activityDefId", pendingDefFilter.trim());
    } else if (status) {
      sp.set("status", status);
    }
    return `/api/pvc/activities?${sp.toString()}`;
  }, [academicYear, pendingDefFilter, q, session, status, tab]);

  const { data, error, isLoading, mutate } = useSWR(activitiesUrl, fetcher);
  const { data: orgs } = useSWR(session ? "/api/pvc/org-units" : null, fetcher);
  const { data: definitionsData } = useSWR(session ? "/api/pvc/activity-definitions" : null, fetcher);
  const { data: userContextData } = useSWR(session ? "/api/pvc/user-context" : null, fetcher);
  const userContext = userContextData?.context ?? null;
  const { data: pendingByDef } = useSWR(
    session && isApprover && tab === "pending" ? "/api/pvc/activities/pending-by-def" : null,
    fetcher
  );

  const { data: detailData, isLoading: detailLoading, mutate: mutateDetail } = useSWR(
    session && selectedId ? `/api/pvc/activities/${selectedId}` : null,
    fetcher
  );

  const onDecision = useCallback(
    async (id: string, status: "approved" | "rejected", rejectionReason?: string) => {
      setBusyId(id);
      setDetailErr(null);
      try {
        const r = await fetch(`/api/pvc/activities/${id}/decision`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status, rejectionReason: rejectionReason || "" }),
        });
        if (!r.ok) throw new Error(await r.text());
        await mutate();
        await mutateDetail();
      } finally {
        setBusyId(null);
      }
    },
    [mutate, mutateDetail]
  );

  const attachFilesToInput = (files: FileList | File[]) => {
    const list = Array.from(files);
    setSelectedFiles(list);
    const input = document.getElementById("pvc-files-input") as HTMLInputElement | null;
    if (!input) return;
    const transfer = new DataTransfer();
    list.forEach((file) => transfer.items.add(file));
    input.files = transfer.files;
  };

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitErr(null);
    const form = e.currentTarget;
    const fd = new FormData(form);
    if (!fd.get("approvalUnitCode")) {
      setSubmitErr(t.pvc.form.selectPlaceholder);
      return;
    }
    const r = await fetch("/api/pvc/activities", { method: "POST", body: fd });
    if (!r.ok) {
      let msg = t.pvc.loadError;
      try {
        const j = await r.json();
        msg = j.message || j.error || msg;
      } catch {
        /* ignore */
      }
      setSubmitErr(msg);
      return;
    }
    form.reset();
    setSelectedApprovalUnitCode("");
    setSelectedDefinitionId("");
    setParticipantCount(1);
    setBaseCreditHours(0);
    setSelectedFiles([]);
    await mutate();
  };

  const onDelete = async (id: string) => {
    setDangerErr(null);
    if (!window.confirm(t.pvc.actions.deleteConfirm)) return;
    setBusyId(id);
    try {
      const r = await fetch(`/api/pvc/activities/${id}`, { method: "DELETE" });
      if (!r.ok) throw new Error(await r.text());
      if (selectedId === id) setSelectedId(null);
      await mutate();
    } catch (e) {
      setDangerErr(t.pvc.actions.deleteError);
      console.error(e);
    } finally {
      setBusyId(null);
    }
  };

  const onResubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setDetailErr(null);
    if (!selectedId) return;
    const form = e.currentTarget;
    const fd = new FormData(form);
    if (!fd.get("approvalUnitCode")) {
      setDetailErr(t.pvc.form.selectPlaceholder);
      return;
    }
    fd.set("replaceEvidence", replaceEvidence ? "true" : "false");
    const r = await fetch(`/api/pvc/activities/${selectedId}/resubmit`, {
      method: "POST",
      body: fd,
    });
    if (!r.ok) {
      let msg = t.pvc.actions.resubmitError;
      try {
        const j = await r.json();
        msg = j.message || j.error || msg;
      } catch {
        /* ignore */
      }
      setDetailErr(msg);
      return;
    }
    setResubmitOpen(false);
    await mutate();
    await mutateDetail();
  };

  const onForward = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setForwardErr(null);
    if (!selectedId) return;

    const toUnitCode = forwardUnitCode;
    if (!toUnitCode) {
      setForwardErr(t.pvc.invalidForwardUnit);
      return;
    }

    setForwardBusy(true);
    try {
      const res = await fetch(`/api/pvc/activities/${selectedId}/forward`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toUnitCode, note: forwardNote }),
      });

      if (!res.ok) {
        let msg = t.pvc.forwardFailed;
        try {
          const j = await res.json();
          msg = j.message || j.error || msg;
        } catch {
          /* ignore */
        }
        throw new Error(msg);
      }

      setForwardOpen(false);
      await mutate();
      await mutateDetail();
    } catch (e: any) {
      setForwardErr(e?.message || t.pvc.forwardFailed);
    } finally {
      setForwardBusy(false);
    }
  };

  const onBulkApprove = async () => {
    setBulkErr(null);
    setBulkBusy(true);
    try {
      const r = await fetch("/api/pvc/activities/bulk-decision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "approved",
          activityDefId: pendingDefFilter.trim() || undefined,
        }),
      });
      if (!r.ok) throw new Error(await r.text());
      await mutate();
      await mutateDetail();
    } catch (e) {
      setBulkErr(t.pvc.actions.bulkApproveError);
      console.error(e);
    } finally {
      setBulkBusy(false);
    }
  };

  const activities: ActivityRow[] = data?.activities ?? [];
  const activityDefinitions = definitionsData?.definitions ?? [];
  const orgUnits = orgs?.orgUnits ?? [];
  const filteredOrgUnits = (query: string) => {
    const normalized = normalizeSearchText(query.trim());
    if (!normalized) return orgUnits;
    return orgUnits.filter((unit: { name: string }) =>
      normalizeSearchText(unit.name).includes(normalized)
    );
  };
  const findOrgUnitNameByCode = (code: string | null | undefined) =>
    (orgUnits.find((unit: { code: string }) => unit.code === code) || {}).name || "";
  const findOrgUnitCodeByName = (name: string) =>
    (orgUnits.find((unit: { name: string }) => unit.name === name) || {}).code || "";
  const creditPerParticipant = participantCount > 0 ? Number((baseCreditHours / participantCount).toFixed(2)) : 0;
  const summary = data?.summary;
  const detail = detailData?.activity ?? null;
  const isDetailOwner =
    Boolean(detail?.submittedBy) && String(detail?.submittedBy) === String(session?.user?.id);

  const statusClass = (s: string) => {
    if (s === "approved") return `${styles.badge} ${styles.badgeApproved}`;
    if (s === "rejected") return `${styles.badge} ${styles.badgeRejected}`;
    if (s === "pending_final") return `${styles.badge} ${styles.badgePending}`;
    return `${styles.badge} ${styles.badgePending}`;
  };

  const getStatusLabel = (s: string) => {
    if (s === "approved") return t.pvc.filters.statusApproved;
    if (s === "rejected") return t.pvc.filters.statusRejected;
    if (s === "pending_final") {
      return t.pvc.statusPendingFinal;
    }
    return t.pvc.filters.statusPending;
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>{t.pvc.title}</h1>
          <p className={styles.subtitle}>{t.pvc.subtitle}</p>
        </div>
      </header>

      {error && <p className={styles.err}>{t.pvc.loadError}</p>}
      {dangerErr && <p className={styles.err}>{dangerErr}</p>}

      {isLoading && !summary && (
        <div className={styles.loadingBox}>{t.pvc.loading}</div>
      )}

      {summary && (
        <div className={styles.summaryGrid}>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>{t.pvc.summary.total}</span>
            <span className={styles.statValue}>{summary.total}</span>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>{t.pvc.summary.pending}</span>
            <span className={`${styles.statValue} ${styles.statValueAccent}`}>
              {summary.pendingCount}
            </span>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>{t.pvc.summary.approved}</span>
            <span className={styles.statValue}>{summary.approvedCount}</span>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>{t.pvc.summary.rejected}</span>
            <span className={styles.statValue}>{summary.rejectedCount}</span>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>{t.pvc.summary.credits}</span>
            <span className={styles.statValue}>{summary.approvedCreditSum}</span>
          </div>
        </div>
      )}

      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <div className={styles.tabs}>
            <button
              type="button"
              className={`${styles.tabBtn} ${tab === "mine" ? styles.tabBtnActive : ""}`}
              onClick={() => setTab("mine")}
            >
              {t.pvc.tabs.mine}
            </button>
            {isApprover && !isBoardCatalog && (
              <button
                type="button"
                className={`${styles.tabBtn} ${tab === "pending" ? styles.tabBtnActive : ""}`}
                onClick={() => setTab("pending")}
              >
                {t.pvc.tabs.pending}
              </button>
            )}
            {(isAdmin || pvc === "admin" || pvc === "board") && (
              <button
                type="button"
                className={styles.tabBtn}
                onClick={() => setCatalogOpen(true)}
                title={t.pvc.manageCatalog}
              >
                {t.pvc.manageCatalog}
              </button>
            )}
            {(isAdmin || pvc === "admin" || pvc === "board") && (
              <button
                type="button"
                className={styles.tabBtn}
                onClick={() => setAssignmentsOpen(true)}
                title={t.pvc.manageAssignments}
              >
                {t.pvc.manageAssignments}
              </button>
            )}
          </div>
        </div>
        <div className={styles.cardBody}>
          <div className={styles.filtersRow}>
            <input
              className={styles.input}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t.pvc.filters.searchPlaceholder}
            />
            <input
              className={styles.input}
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              placeholder={t.pvc.filters.academicYearPlaceholder}
            />
            {tab === "mine" && (
              <select
                className={styles.select}
                value={status}
                onChange={(e) => setStatus(e.target.value as typeof status)}
              >
                <option value="">{t.pvc.filters.statusAll}</option>
                <option value="pending">{t.pvc.filters.statusPending}</option>
                <option value="approved">{t.pvc.filters.statusApproved}</option>
                <option value="rejected">{t.pvc.filters.statusRejected}</option>
              </select>
            )}
            {tab === "pending" && (
              <>
                <select
                  className={styles.select}
                  value={pendingDefFilter}
                  onChange={(e) => setPendingDefFilter(e.target.value)}
                >
                  <option value="">{t.pvc.filters.activityDefAll}</option>
                  {(pendingByDef?.items ?? []).map((it: { activityDefId: string; count: number }) => (
                    <option key={it.activityDefId || "_"} value={it.activityDefId || ""}>
                      {it.activityDefId || t.pvc.filters.unknownDef} ({it.count})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnPrimary}`}
                  disabled={bulkBusy}
                  onClick={() => void onBulkApprove()}
                >
                  {bulkBusy ? t.pvc.actions.working : t.pvc.actions.bulkApprove}
                </button>
              </>
            )}
          </div>
          {bulkErr && <p className={styles.err}>{bulkErr}</p>}
        </div>
      </section>

      {canSubmit && (
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>{t.pvc.form.title}</h2>
          </div>
          <div className={styles.cardBody}>
            <form onSubmit={onSubmit} className={styles.formGrid}>
              <label className={styles.label} style={{ gridColumn: "1 / -1" }}>
                {t.pvc.filters.activityDefAll}
                <select
                  className={styles.select}
                  value={selectedDefinitionId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedDefinitionId(id);
                    const def = activityDefinitions.find((item: { id: string }) => item.id === id);
                    const form = e.currentTarget.form;
                    if (def && form) {
                      (form.elements.namedItem("activityDefId") as HTMLInputElement).value = def.id;
                      (form.elements.namedItem("activityName") as HTMLInputElement).value = def.name;
                      const nextBaseHours = Number(def.creditHours ?? 0);
                      setBaseCreditHours(nextBaseHours);
                      (form.elements.namedItem("creditHours") as HTMLInputElement).value = String(nextBaseHours / Math.max(participantCount, 1));
                      if (def.defaultApprovalUnitCode) {
                        setSelectedApprovalUnitCode(def.defaultApprovalUnitCode);
                      }
                    }
                  }}
                >
                  <option value="">{t.pvc.filters.activityDefAll}</option>
                  {activityDefinitions.map((def: { id: string; name: string; creditHours?: number }) => (
                    <option key={def.id} value={def.id}>
                      {def.name} ({def.id})
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.label}>
                {t.pvc.form.academicYear}
                <input
                  className={styles.input}
                  name="academicYear"
                  required
                  placeholder="2025-2026"
                />
              </label>
              <label className={styles.label}>
                {t.pvc.form.activityDefId}
                <input className={styles.input} name="activityDefId" required />
              </label>
              <label className={styles.label}>
                {t.pvc.form.activityName}
                <input className={styles.input} name="activityName" required />
              </label>
              <label className={styles.label}>
                {t.pvc.form.creditHours}
                <input
                  className={styles.input}
                  name="creditHours"
                  type="number"
                  min={0}
                  value={creditPerParticipant}
                  onChange={(e) => setBaseCreditHours(Number(e.target.value || 0) * Math.max(participantCount, 1))}
                  required
                />
              </label>
              <label className={styles.label}>
                {t.pvc.form.participants}
                <input
                  className={styles.input}
                  name="participantCount"
                  type="number"
                  min={1}
                  value={participantCount}
                  onChange={(e) => setParticipantCount(Math.max(1, Number(e.target.value || 1)))}
                  required
                />
                <span style={{ fontSize: "0.75rem", color: "#94a3b8" }}>
                  {t.pvc.form.participantHint}
                </span>
              </label>
              <label className={styles.label}>
                {t.pvc.form.approvalUnit}
                <select
                  className={styles.select}
                  name="approvalUnitCode"
                  value={selectedApprovalUnitCode}
                  onChange={(e) => setSelectedApprovalUnitCode(e.target.value)}
                  required
                >
                  <option value="">{t.pvc.form.selectPlaceholder}</option>
                  {orgUnits.map((o: { code: string; name: string }) => (
                    <option key={o.code} value={o.code}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </label>
              {userContext?.secondaryOrgUnitCodes?.length > 0 && (
                <label className={styles.label}>
                  {t.pvc.sendOnBehalf}
                  <select className={styles.select} name="senderUnitCode" defaultValue={userContext.orgUnitId || ""}>
                    {userContext.submitableOrgUnitCodes.map((code: string) => (
                      <option key={code} value={code}>
                        {findOrgUnitNameByCode(code)} {code === userContext.orgUnitId ? `(${t.pvc.mainUnit})` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className={styles.label} style={{ gridColumn: "1 / -1" }}>
                {t.pvc.form.description}
                <textarea className={styles.textarea} name="description" rows={3} />
              </label>
              <label className={styles.label} style={{ gridColumn: "1 / -1" }}>
                {t.pvc.form.files}
                <div
                  className={`${styles.dropZone} ${isDraggingFiles ? styles.dropZoneActive : ""}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingFiles(true);
                  }}
                  onDragLeave={() => setIsDraggingFiles(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingFiles(false);
                    attachFilesToInput(e.dataTransfer.files);
                  }}
                >
                  <input id="pvc-files-input" className={styles.input} name="files" type="file" multiple onChange={(e) => e.target.files && attachFilesToInput(e.target.files)} />
                  <span className={styles.muted}>{t.pvc.dragDropFiles}</span>
                  {selectedFiles.length > 0 && (
                    <span className={styles.muted}>{selectedFiles.map((file) => file.name).join(", ")}</span>
                  )}
                </div>
              </label>
              <div className={styles.formActions}>
                <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`}>
                  {t.pvc.form.submit}
                </button>
              </div>
            </form>
            {submitErr && <p className={styles.err}>{submitErr}</p>}
          </div>
        </section>
      )}

      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>{t.pvc.list.title}</h2>
        </div>
        <div className={styles.split}>
          <div className={styles.splitLeft}>
            {isLoading ? (
              <div className={styles.loadingBox}>{t.pvc.loading}</div>
            ) : activities.length === 0 ? (
              <p className={styles.emptyBox}>{t.pvc.list.empty}</p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>{t.pvc.list.status}</th>
                      <th>{t.pvc.list.activityName}</th>
                      <th>{t.pvc.list.academicYear}</th>
                      <th>{t.pvc.list.submitter}</th>
                      <th>{t.pvc.list.approvalUnit}</th>
                      <th>{t.pvc.list.credits}</th>
                      <th>{t.pvc.list.files}</th>
                      <th>{t.pvc.list.actions}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activities.map((a) => (
                      <tr
                        key={a.id}
                        className={selectedId === a.id ? styles.rowActive : undefined}
                      >
                        <td data-label={t.pvc.list.status}>
                          <span className={statusClass(a.status)}>{getStatusLabel(a.status)}</span>
                        </td>
                        <td data-label={t.pvc.list.activityName}>
                          <div>{a.activityName}</div>
                          {a.submitterPvcOrgUnitCode && a.approvalUnitCode && a.submitterPvcOrgUnitCode !== a.approvalUnitCode && (
                            <span
                              className={styles.badge}
                              style={{
                                display: "inline-block",
                                marginTop: "0.25rem",
                                background: "rgba(249, 115, 22, 0.15)",
                                color: "#fb923c",
                                border: "1px solid rgba(249, 115, 22, 0.4)",
                                fontSize: "0.7rem",
                                padding: "0.1rem 0.35rem",
                              }}
                            >
                              {t.pvc.crossUnit}
                            </span>
                          )}
                        </td>
                        <td data-label={t.pvc.list.academicYear}>{a.academicYear}</td>
                        <td data-label={t.pvc.list.submitter}>{a.submitterName}</td>
                        <td data-label={t.pvc.list.approvalUnit}>
                          {a.approvalUnitName ?? t.pvc.admin.none}
                        </td>
                        <td data-label={t.pvc.list.credits}>{a.creditHours}</td>
                        <td data-label={t.pvc.list.files}>
                          <div className={styles.fileList}>
                            {a.evidence.files.slice(0, 2).map((f) => (
                              <a
                                key={f.id}
                                href={`/api/pvc/files/${f.id}`}
                                target="_blank"
                                rel="noreferrer"
                                className={styles.fileLink}
                              >
                                {f.originalName}
                              </a>
                            ))}
                            {a.evidence.files.length > 2 && (
                              <span className={styles.muted}>
                                {t.pvc.list.moreFiles.replace(
                                  "{n}",
                                  String(a.evidence.files.length - 2)
                                )}
                              </span>
                            )}
                            {!a.evidence.files.length && t.pvc.admin.none}
                          </div>
                        </td>
                        <td data-label={t.pvc.list.actions}>
                          <div className={styles.rowActions}>
                            <button
                              type="button"
                              className={`${styles.btn} ${styles.btnGhost}`}
                              onClick={() => setSelectedId(a.id)}
                            >
                              {t.pvc.actions.view}
                            </button>
                            {!isBoardCatalog && isApprover && (a.status === "pending" || a.status === "pending_final") && a.submittedById !== session?.user?.id && (
                              <>
                                <button
                                  type="button"
                                  className={`${styles.btn} ${styles.btnPrimary}`}
                                  disabled={busyId === a.id}
                                  onClick={() => onDecision(a.id, "approved")}
                                >
                                  {a.status === "pending_final"
                                    ? t.pvc.finalApprove
                                    : t.pvc.list.approve}
                                </button>
                                <button
                                  type="button"
                                  className={`${styles.btn} ${styles.btnDanger}`}
                                  disabled={busyId === a.id}
                                  onClick={() => {
                                    const reason =
                                      window.prompt(t.pvc.list.rejectPrompt, "") ?? "";
                                    if (reason) void onDecision(a.id, "rejected", reason);
                                  }}
                                >
                                  {t.pvc.list.reject}
                                </button>
                              </>
                            )}
                            {a.submittedById === session?.user?.id && isApprover && (a.status === "pending" || a.status === "pending_final") && (
                              <span style={{ display: "inline-flex", alignItems: "center", fontSize: "0.75rem", color: "#64748b", fontStyle: "italic" }}>
                                {t.pvc.selfSubmitted}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <aside className={styles.splitRight}>
            {!selectedId ? (
              <div className={styles.detailEmpty}>{t.pvc.detail.selectHint}</div>
            ) : detailLoading ? (
              <div className={styles.loadingBox}>{t.pvc.loading}</div>
            ) : !detail ? (
              <div className={styles.detailEmpty}>{t.pvc.detail.notFound}</div>
            ) : (
              <div className={styles.detailPanel}>
                <div className={styles.detailHeader}>
                  <div className={styles.detailTitleRow}>
                    <div className={styles.detailTitle}>{detail.activityName}</div>
                    <span className={statusClass(detail.status)}>{getStatusLabel(detail.status)}</span>
                  </div>
                  <div className={styles.detailMeta} style={{ flexWrap: "wrap", gap: "0.5rem 1rem" }}>
                    <span className={styles.muted}>
                      {t.pvc.detail.academicYear}: {detail.academicYear}
                    </span>
                    <span className={styles.muted}>
                      {t.pvc.detail.creditHours}: {detail.creditHours}
                    </span>
                    {detail.submitterPvcOrgUnitCode && detail.approvalUnitCode && detail.submitterPvcOrgUnitCode !== detail.approvalUnitCode && (
                      <span
                        className={styles.badge}
                        style={{
                          background: "rgba(249, 115, 22, 0.15)",
                          color: "#fb923c",
                          border: "1px solid rgba(249, 115, 22, 0.4)",
                          fontSize: "0.75rem",
                        }}
                      >
                        {t.pvc.crossUnit}
                      </span>
                    )}
                  </div>
                </div>

                {/* Lộ trình Phê duyệt (Timeline) */}
                <div className={styles.detailSection} style={{ borderBottom: "1px solid #1e293b", paddingBottom: "1.25rem", marginBottom: "1.25rem" }}>
                  <div className={styles.detailLabel} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
                    <span>{t.pvc.approvalFlowTitle}</span>
                    <span style={{ fontSize: "0.75rem", color: "#64748b", fontWeight: "normal" }}>
                      {detail.approvalFlow === "TWO_STAGE" 
                        ? t.pvc.auto2StageFlow
                        : t.pvc.direct1StageFlow}
                    </span>
                  </div>
                  
                  <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                    {/* Bước 1 */}
                    <div style={{ display: "flex", gap: "0.75rem" }}>
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                        <div style={{ 
                          width: 24, 
                          height: 24, 
                          borderRadius: "50%", 
                          background: detail.status === "pending" ? "#eab308" : (detail.status === "rejected" && !detail.forwards?.length ? "#ef4444" : "#22c55e"),
                          color: "#0f172a",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: "0.75rem",
                          fontWeight: "bold"
                        }}>
                          {detail.status === "pending" ? "1" : (detail.status === "rejected" && !detail.forwards?.length ? "✕" : "✓")}
                        </div>
                        {detail.approvalFlow === "TWO_STAGE" && (
                          <div style={{ width: 2, flex: 1, background: detail.forwards?.length || detail.status === "approved" || (detail.status === "rejected" && detail.forwards?.length) ? "#22c55e" : "#334155", minHeight: 16 }} />
                        )}
                      </div>
                      <div style={{ flex: 1, fontSize: "0.825rem" }}>
                        <div style={{ fontWeight: "bold", color: detail.status === "pending" ? "#fde047" : "#e2e8f0" }}>
                          {t.pvc.step1Title}
                        </div>
                        <div style={{ color: "#94a3b8", fontSize: "0.75rem", marginTop: "0.15rem" }}>
                          {detail.status === "pending" 
                            ? t.pvc.awaitingApprovalAt.replace("{unit}", detail.approvalUnitName || "N/A")
                            : (detail.forwards?.length 
                                ? t.pvc.approvedByAt
                                    .replace("{user}", detail.forwards[0]?.byUserName || "N/A")
                                    .replace("{time}", new Date(detail.forwards[0]?.createdAt).toLocaleString(t.pvc.filters.statusPending === "Chờ duyệt" ? "vi-VN" : undefined))
                                : (detail.status === "approved" 
                                    ? t.pvc.approvedCompleted
                                    : t.pvc.rejectedAtStep1))}
                        </div>
                      </div>
                    </div>

                    {/* Bước 2 */}
                    {detail.approvalFlow === "TWO_STAGE" && (
                      <div style={{ display: "flex", gap: "0.75rem" }}>
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                          <div style={{ 
                            width: 24, 
                            height: 24, 
                            borderRadius: "50%", 
                            background: detail.status === "pending_final" ? "#eab308" : (detail.status === "approved" ? "#22c55e" : (detail.status === "rejected" && detail.forwards?.length ? "#ef4444" : "#1e293b")),
                            color: detail.status === "pending_final" || detail.status === "approved" || (detail.status === "rejected" && detail.forwards?.length) ? "#0f172a" : "#64748b",
                            border: detail.status === "pending_final" || detail.status === "approved" || (detail.status === "rejected" && detail.forwards?.length) ? "none" : "1px solid #334155",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: "0.75rem",
                            fontWeight: "bold"
                          }}>
                            {detail.status === "approved" ? "✓" : (detail.status === "rejected" && detail.forwards?.length ? "✕" : "2")}
                          </div>
                        </div>
                        <div style={{ flex: 1, fontSize: "0.825rem" }}>
                          <div style={{ fontWeight: "bold", color: detail.status === "pending_final" ? "#fde047" : (detail.status === "approved" ? "#86efac" : "#64748b") }}>
                            {t.pvc.step2Title}
                          </div>
                          <div style={{ color: "#94a3b8", fontSize: "0.75rem", marginTop: "0.15rem" }}>
                            {detail.status === "pending" && t.pvc.notStartedStep2}
                            {detail.status === "pending_final" && t.pvc.awaitingFinalReviewAt.replace("{unit}", detail.approvalUnitName || "N/A")}
                            {detail.status === "approved" && t.pvc.finalizedGrantedOffice}
                            {detail.status === "rejected" && detail.forwards?.length && t.pvc.rejectedAtStep2}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {detail.status === "rejected" && detail.rejectionReason && (
                  <div className={styles.calloutDanger}>
                    <div className={styles.calloutTitle}>{t.pvc.detail.rejectionReason}</div>
                    <div className={styles.calloutBody}>{detail.rejectionReason}</div>
                  </div>
                )}

                <div className={styles.detailSection}>
                  <div className={styles.detailLabel}>{t.pvc.detail.description}</div>
                  <div className={styles.detailBody}>
                    {detail.description || <span className={styles.muted}>{t.pvc.detail.none}</span>}
                  </div>
                </div>

                <div className={styles.detailSection}>
                  <div className={styles.detailLabel}>{t.pvc.detail.files}</div>
                  <div className={styles.fileList}>
                    {(detail.evidence?.files ?? []).map((f: { id: string; originalName: string }) => (
                      <a
                        key={f.id}
                        href={`/api/pvc/files/${f.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className={styles.fileLink}
                      >
                        {f.originalName}
                      </a>
                    ))}
                    {!(detail.evidence?.files ?? []).length && (
                      <span className={styles.muted}>{t.pvc.detail.none}</span>
                    )}
                  </div>
                </div>

                {detail.forwards && detail.forwards.length > 0 && (
                  <div className={styles.detailSection}>
                    <div className={styles.detailLabel}>{t.pvc.forwardHistory}</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", marginTop: "0.35rem" }}>
                      {detail.forwards.map((fw: any) => (
                        <div key={fw.id} style={{ padding: "0.6rem", background: "rgba(255,255,255,0.03)", border: "1px solid #1e293b", borderRadius: 8, fontSize: "0.8rem" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", color: "#94a3b8", marginBottom: "0.2rem" }}>
                            <span>
                              {t.pvc.forwardedBy.split("{user}").map((part, index) => (
                                <span key={index}>
                                  {part}
                                  {index === 0 && <strong>{fw.byUserName}</strong>}
                                </span>
                              ))}
                            </span>
                            <span>{new Date(fw.createdAt).toLocaleString(t.pvc.filters.statusPending === "Chờ duyệt" ? "vi-VN" : undefined)}</span>
                          </div>
                          <div style={{ color: "#e2e8f0" }}>
                            {t.pvc.forwardedFromTo
                              .split(/(\{from\}|\{to\})/g)
                              .map((part) => {
                                if (part === "{from}") return <strong key="from">{fw.fromUnitName || "N/A"}</strong>;
                                if (part === "{to}") return <strong key="to">{fw.toUnitName}</strong>;
                                return part;
                              })}
                          </div>
                          {fw.note && (
                            <div style={{ marginTop: "0.35rem", paddingLeft: "0.5rem", borderLeft: "2px solid #ca8a04", color: "#94a3b8", fontStyle: "italic" }}>
                              "{fw.note}"
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className={styles.detailActions} style={{ flexWrap: "wrap", gap: "0.5rem" }}>
                  {isDetailOwner && detail.status === "rejected" && (
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnPrimary}`}
                      onClick={() => setResubmitOpen(true)}
                    >
                      {t.pvc.actions.resubmit}
                    </button>
                  )}
                  {isDetailOwner && (
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnDanger}`}
                      disabled={busyId === detail.id}
                      onClick={() => void onDelete(detail.id)}
                    >
                      {t.pvc.actions.delete}
                    </button>
                  )}
                  {!isBoardCatalog && isApprover && (detail.status === "pending" || detail.status === "pending_final") && detail.submittedBy !== session?.user?.id && (
                    <>
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnPrimary}`}
                        disabled={busyId === detail.id}
                        onClick={() => onDecision(detail.id, "approved")}
                      >
                        {detail.status === "pending_final"
                          ? t.pvc.finalApprove
                          : t.pvc.list.approve}
                      </button>
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnDanger}`}
                        disabled={busyId === detail.id}
                        onClick={() => {
                          const reason =
                            window.prompt(t.pvc.list.rejectPrompt, "") ?? "";
                          if (reason) void onDecision(detail.id, "rejected", reason);
                        }}
                      >
                        {t.pvc.list.reject}
                      </button>
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnPrimary}`}
                        style={{ background: "#ca8a04", borderColor: "#a16207", color: "white" }}
                        onClick={() => {
                          setForwardOpen(true);
                          setForwardUnitCode("");
                          setForwardNote("");
                          setForwardErr(null);
                        }}
                      >
                        {t.pvc.forward}
                      </button>
                    </>
                  )}
                  {detail.submittedBy === session?.user?.id && isApprover && (detail.status === "pending" || detail.status === "pending_final") && (
                    <span style={{ fontSize: "0.85rem", color: "#94a3b8", fontStyle: "italic", width: "100%", margin: "0.5rem 0" }}>
                      {t.pvc.selfSubmittedWarning}
                    </span>
                  )}
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnGhost}`}
                    onClick={() => setSelectedId(null)}
                  >
                    {t.pvc.actions.close}
                  </button>
                </div>

                {detailErr && <p className={styles.err}>{detailErr}</p>}

                {resubmitOpen && (
                  <div className={styles.modalOverlay} role="dialog" aria-modal="true">
                    <div className={styles.modal}>
                      <div className={styles.modalHeader}>
                        <div className={styles.modalTitle}>{t.pvc.actions.resubmitTitle}</div>
                        <button
                          type="button"
                          className={`${styles.btn} ${styles.btnGhost}`}
                          onClick={() => setResubmitOpen(false)}
                        >
                          {t.pvc.actions.close}
                        </button>
                      </div>
                      <form onSubmit={onResubmit} className={styles.formGrid}>
                        <label className={styles.label} style={{ gridColumn: "1 / -1" }}>
                          {t.pvc.filters.activityDefAll}
                          <select
                            className={styles.select}
                            defaultValue=""
                            onChange={(e) => {
                              const def = activityDefinitions.find((item: { id: string }) => item.id === e.target.value);
                              const form = e.currentTarget.form;
                              if (def && form) {
                                (form.elements.namedItem("activityDefId") as HTMLInputElement).value = def.id;
                                (form.elements.namedItem("activityName") as HTMLInputElement).value = def.name;
                                (form.elements.namedItem("creditHours") as HTMLInputElement).value = String(def.creditHours ?? 0);
                              }
                            }}
                          >
                            <option value="">{t.pvc.filters.activityDefAll}</option>
                            {activityDefinitions.map((def: { id: string; name: string; creditHours?: number }) => (
                              <option key={def.id} value={def.id}>
                                {def.name} ({def.id})
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className={styles.label}>
                          {t.pvc.form.academicYear}
                          <input
                            className={styles.input}
                            name="academicYear"
                            required
                            defaultValue={detail.academicYear}
                          />
                        </label>
                        <label className={styles.label}>
                          {t.pvc.form.activityDefId}
                          <input
                            className={styles.input}
                            name="activityDefId"
                            required
                            defaultValue={detail.activityDefId}
                          />
                        </label>
                        <label className={styles.label}>
                          {t.pvc.form.activityName}
                          <input
                            className={styles.input}
                            name="activityName"
                            required
                            defaultValue={detail.activityName}
                          />
                        </label>
                        <label className={styles.label}>
                          {t.pvc.form.creditHours}
                          <input
                            className={styles.input}
                            name="creditHours"
                            type="number"
                            min={0}
                            defaultValue={detail.creditHours}
                            required
                          />
                        </label>
                        <label className={styles.label}>
                          {t.pvc.form.approvalUnit}
                          <select
                            className={styles.select}
                            name="approvalUnitCode"
                            defaultValue={detail.approvalUnitCode || ""}
                            required
                          >
                            <option value="">{t.pvc.form.selectPlaceholder}</option>
                            {orgUnits.map((o: { code: string; name: string }) => (
                              <option key={o.code} value={o.code}>
                                {o.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        {userContext?.secondaryOrgUnitCodes?.length > 0 && (
                          <label className={styles.label}>
                            {t.pvc.sendOnBehalf}
                            <select
                              className={styles.select}
                              name="senderUnitCode"
                              defaultValue={detail.senderUnitCode || userContext.orgUnitId || ""}
                            >
                              {userContext.submitableOrgUnitCodes.map((code: string) => (
                                <option key={code} value={code}>
                                  {findOrgUnitNameByCode(code)} {code === userContext.orgUnitId ? t.pvc.mainUnit : ""}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                        <label className={styles.label} style={{ gridColumn: "1 / -1" }}>
                          {t.pvc.form.description}
                          <textarea
                            className={styles.textarea}
                            name="description"
                            rows={3}
                            defaultValue={detail.description ?? ""}
                          />
                        </label>
                        <label className={styles.label} style={{ gridColumn: "1 / -1" }}>
                          {t.pvc.actions.replaceEvidence}
                          <select
                            className={styles.select}
                            value={replaceEvidence ? "1" : "0"}
                            onChange={(e) => setReplaceEvidence(e.target.value === "1")}
                          >
                            <option value="1">{t.pvc.actions.yes}</option>
                            <option value="0">{t.pvc.actions.no}</option>
                          </select>
                        </label>
                        <label className={styles.label} style={{ gridColumn: "1 / -1" }}>
                          {t.pvc.form.files}
                          <input className={styles.input} name="files" type="file" multiple />
                        </label>
                        <div className={styles.formActions}>
                          <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`}>
                            {t.pvc.actions.resubmit}
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>
                )}

                {forwardOpen && (
                  <div className={styles.modalOverlay} role="dialog" aria-modal="true">
                    <div className={styles.modal}>
                      <div className={styles.modalHeader}>
                        <div className={styles.modalTitle}>{t.pvc.forwardTitle}</div>
                        <button
                          type="button"
                          className={`${styles.btn} ${styles.btnGhost}`}
                          onClick={() => setForwardOpen(false)}
                        >
                          {t.pvc.actions.close}
                        </button>
                      </div>
                      <form onSubmit={onForward} className={styles.formGrid}>
                        <label className={styles.label} style={{ gridColumn: "1 / -1" }}>
                          {t.pvc.targetApprovalUnit}
                          <select
                            className={styles.select}
                            value={forwardUnitCode}
                            onChange={(e) => setForwardUnitCode(e.target.value)}
                            required
                          >
                            <option value="">{t.pvc.searchUnitPlaceholder}</option>
                            {orgUnits.map((o: { code: string; name: string }) => (
                              <option key={o.code} value={o.code}>
                                {o.name}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className={styles.label} style={{ gridColumn: "1 / -1" }}>
                          {t.pvc.forwardNoteLabel}
                          <textarea
                            className={styles.textarea}
                            value={forwardNote}
                            onChange={(e) => setForwardNote(e.target.value)}
                            placeholder={t.pvc.forwardNotePlaceholder}
                            rows={3}
                          />
                        </label>

                        {forwardErr && (
                          <div className={styles.err} style={{ gridColumn: "1 / -1", margin: 0 }}>
                            {forwardErr}
                          </div>
                        )}

                        <div className={styles.formActions} style={{ gridColumn: "1 / -1" }}>
                          <button
                            type="button"
                            className={`${styles.btn} ${styles.btnGhost}`}
                            disabled={forwardBusy}
                            onClick={() => setForwardOpen(false)}
                          >
                            {t.pvc.cancelBtn}
                          </button>
                          <button
                            type="submit"
                            className={`${styles.btn} ${styles.btnPrimary}`}
                            style={{ background: "#ca8a04", borderColor: "#a16207", color: "white" }}
                            disabled={forwardBusy}
                          >
                            {forwardBusy ? t.pvc.actions.working : t.pvc.confirmForward}
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      </section>
      {catalogOpen && (
        <PvcCatalogManager onClose={() => setCatalogOpen(false)} />
      )}
      {assignmentsOpen && (
        <PvcUserAssignmentsManager onClose={() => setAssignmentsOpen(false)} />
      )}
    </div>
  );
}

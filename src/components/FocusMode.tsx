"use client";

import { useMemo, useState, useEffect } from "react";
import styles from "./focus.module.css";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { useSession } from "next-auth/react";

type FocusTask = {
  id: string;
  title: string;
  status: string;
  priority: string;
  dueDate: string | null;
  isBlocked?: boolean;
  isPrivate?: boolean;
  creator: { id: string; name: string } | null;
  assignees: { id: string; name: string }[];
  estimatedHours?: number | null;
};

type Bucket = {
  id: string;
  title: string;
  emoji: string;
  tone: "danger" | "warning" | "info" | "neutral";
  tasks: FocusTask[];
};

interface FocusModeProps {
  tasks: FocusTask[];
  onTaskClick: (task: FocusTask) => void;
  onClose: () => void;
}

export default function FocusMode({ tasks, onTaskClick, onClose }: FocusModeProps) {
  const { t } = useLanguage();
  const { data: session } = useSession();
  const myId = session?.user?.id;
  const focus = (t.board as any).focus || {};

  const [openBuckets, setOpenBuckets] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set(["blocked", "overdue", "today"]);
    const saved = sessionStorage.getItem("focusOpenBuckets");
    if (saved) {
      try { return new Set(JSON.parse(saved)); } catch { /* ignore */ }
    }
    return new Set(["blocked", "overdue", "today"]);
  });

  useEffect(() => {
    sessionStorage.setItem("focusOpenBuckets", JSON.stringify(Array.from(openBuckets)));
  }, [openBuckets]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const buckets = useMemo<Bucket[]>(() => {
    const now = Date.now();
    const in24h = now + 24 * 60 * 60 * 1000;
    const in7d = now + 7 * 24 * 60 * 60 * 1000;
    const in30d = now + 30 * 24 * 60 * 60 * 1000;

    // Personal scope: tasks where I am creator or assignee.
    const mine = tasks.filter((task) => {
      if (!myId) return false;
      if (task.creator?.id === myId) return true;
      return task.assignees.some((a) => a.id === myId);
    });

    const empty: Record<string, FocusTask[]> = {
      blocked: [], overdue: [], today: [], awaiting: [], thisWeek: [],
      highNoDl: [], inProgress: [], next30: [], pending: [], someday: [],
    };

    for (const task of mine) {
      const due = task.dueDate ? new Date(task.dueDate).getTime() : null;
      const isDone = task.status === "Done";
      const isReview = task.status === "Review" || task.status === "External Review";

      if (!isDone && !isReview && task.isBlocked) { empty.blocked.push(task); continue; }
      if (!isDone && !isReview && due !== null && due < now) { empty.overdue.push(task); continue; }
      if (!isDone && !isReview && due !== null && due >= now && due <= in24h) { empty.today.push(task); continue; }
      if (isReview && task.creator?.id === myId) { empty.awaiting.push(task); continue; }
      if (!isDone && !isReview && due !== null && due > in24h && due <= in7d) { empty.thisWeek.push(task); continue; }
      if (!isDone && !isReview && task.priority === "High" && due === null) { empty.highNoDl.push(task); continue; }
      if (task.status === "In Progress" || (isReview && task.creator?.id !== myId)) { empty.inProgress.push(task); continue; }
      if (!isDone && !isReview && due !== null && due > in7d && due <= in30d) { empty.next30.push(task); continue; }
      if (task.status === "Pending") { empty.pending.push(task); continue; }
      if (!isDone && !isReview) empty.someday.push(task);
    }

    const priorityWeight = (p: string) => (p === "High" ? 3 : p === "Medium" ? 2 : 1);
    const sortByPrioThenDue = (a: FocusTask, b: FocusTask) => {
      const w = priorityWeight(b.priority) - priorityWeight(a.priority);
      if (w !== 0) return w;
      const ad = a.dueDate ? new Date(a.dueDate).getTime() : Number.POSITIVE_INFINITY;
      const bd = b.dueDate ? new Date(b.dueDate).getTime() : Number.POSITIVE_INFINITY;
      return ad - bd;
    };
    Object.values(empty).forEach((arr) => arr.sort(sortByPrioThenDue));

    return [
      { id: "blocked",    title: focus.blocked    || "Blocked",            emoji: "🛑", tone: "danger" as const, tasks: empty.blocked },
      { id: "overdue",    title: focus.overdue    || "Overdue",            emoji: "🔴", tone: "danger" as const, tasks: empty.overdue },
      { id: "today",      title: focus.today      || "Due today",          emoji: "🟠", tone: "warning" as const, tasks: empty.today },
      { id: "awaiting",   title: focus.awaiting   || "Awaiting my review", emoji: "👀", tone: "warning" as const, tasks: empty.awaiting },
      { id: "thisWeek",   title: focus.thisWeek   || "This week",          emoji: "⏳", tone: "info" as const, tasks: empty.thisWeek },
      { id: "highNoDl",   title: focus.highNoDl   || "High priority — no deadline", emoji: "🔥", tone: "info" as const, tasks: empty.highNoDl },
      { id: "inProgress", title: focus.inProgress || "In progress",        emoji: "💼", tone: "neutral" as const, tasks: empty.inProgress },
      { id: "next30",     title: focus.next30     || "Next 30 days",       emoji: "📅", tone: "neutral" as const, tasks: empty.next30 },
      { id: "pending",    title: focus.pending    || "Pending",            emoji: "📋", tone: "neutral" as const, tasks: empty.pending },
      { id: "someday",    title: focus.someday    || "Someday",            emoji: "🗂️", tone: "neutral" as const, tasks: empty.someday },
    ];
  }, [tasks, myId, focus]);

  const totals = useMemo(() => ({
    blocked: buckets.find((b) => b.id === "blocked")?.tasks.length ?? 0,
    overdue: buckets.find((b) => b.id === "overdue")?.tasks.length ?? 0,
    today:   buckets.find((b) => b.id === "today")?.tasks.length ?? 0,
    awaiting: buckets.find((b) => b.id === "awaiting")?.tasks.length ?? 0,
  }), [buckets]);

  const totalShown = buckets.reduce((sum, b) => sum + b.tasks.length, 0);

  const toggleBucket = (id: string) => {
    setOpenBuckets((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const scrollTo = (id: string) => {
    setOpenBuckets((current) => new Set([...current, id]));
    requestAnimationFrame(() => {
      document.getElementById(`focus-bucket-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const fmtDue = (iso: string | null) => {
    if (!iso) return null;
    const dt = new Date(iso);
    const ms = dt.getTime() - Date.now();
    const day = 24 * 60 * 60 * 1000;
    if (ms < 0) return { label: dt.toLocaleDateString(), tone: "danger" as const };
    if (ms < day) return { label: focus.dueToday || "Today", tone: "warning" as const };
    if (ms < 7 * day) return { label: `${Math.ceil(ms / day)}d`, tone: "info" as const };
    return { label: dt.toLocaleDateString(), tone: "neutral" as const };
  };

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label={focus.title || "Focus mode"}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <h2 className={styles.title}>🎯 {focus.title || "Focus mode"}</h2>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label={focus.close || "Close"}>×</button>
        </div>
      </header>

      <main className={styles.body}>
        <div className={styles.kpiStrip} role="navigation">
          <button type="button" className={`${styles.kpi} ${styles.kpiDanger}`} onClick={() => scrollTo("blocked")}>
            <span className={styles.kpiNum}>{totals.blocked}</span>
            <span className={styles.kpiLabel}>🛑 {focus.kpiBlocked || "Blocked"}</span>
          </button>
          <button type="button" className={`${styles.kpi} ${styles.kpiDanger}`} onClick={() => scrollTo("overdue")}>
            <span className={styles.kpiNum}>{totals.overdue}</span>
            <span className={styles.kpiLabel}>🔴 {focus.kpiOverdue || "Overdue"}</span>
          </button>
          <button type="button" className={`${styles.kpi} ${styles.kpiWarning}`} onClick={() => scrollTo("today")}>
            <span className={styles.kpiNum}>{totals.today}</span>
            <span className={styles.kpiLabel}>🟠 {focus.kpiToday || "Today"}</span>
          </button>
          <button type="button" className={`${styles.kpi} ${styles.kpiWarning}`} onClick={() => scrollTo("awaiting")}>
            <span className={styles.kpiNum}>{totals.awaiting}</span>
            <span className={styles.kpiLabel}>👀 {focus.kpiAwaiting || "To review"}</span>
          </button>
        </div>
        {totalShown === 0 ? (
          <div className={styles.empty}>
            <div style={{ fontSize: "3rem" }}>🎉</div>
            <p>{focus.allClear || "Nothing demands your attention right now."}</p>
          </div>
        ) : (
          buckets.filter((b) => b.tasks.length > 0).map((bucket) => {
            const open = openBuckets.has(bucket.id);
            return (
              <section
                key={bucket.id}
                id={`focus-bucket-${bucket.id}`}
                className={`${styles.bucket} ${styles[`tone_${bucket.tone}`]}`}
              >
                <button
                  type="button"
                  className={styles.bucketHeader}
                  onClick={() => toggleBucket(bucket.id)}
                  aria-expanded={open}
                >
                  <span className={styles.bucketTitle}>
                    <span className={styles.bucketEmoji}>{bucket.emoji}</span>
                    {bucket.title}
                  </span>
                  <span className={styles.bucketMeta}>
                    <span className={styles.bucketCount}>{bucket.tasks.length}</span>
                    <span className={styles.bucketChevron}>{open ? "▾" : "▸"}</span>
                  </span>
                </button>

                {open && (
                  <ul className={styles.taskList}>
                    {bucket.tasks.map((task) => {
                      const isReview = task.status === "Review" || task.status === "External Review";
                      const due = isReview ? null : fmtDue(task.dueDate);
                      const prioTone =
                        task.priority === "High" ? "danger" :
                        task.priority === "Medium" ? "warning" : "neutral";
                      return (
                        <li key={task.id}>
                          <button
                            type="button"
                            className={styles.taskRow}
                            onClick={() => onTaskClick(task)}
                          >
                            <span className={`${styles.priorityDot} ${styles[`tone_${prioTone}`]}`} aria-hidden />
                            <span className={styles.taskTitle}>{task.title}</span>
                            <span className={styles.taskMeta}>
                              {due && (
                                <span className={`${styles.dueBadge} ${styles[`tone_${due.tone}`]}`}>
                                  {due.label}
                                </span>
                              )}
                              <span className={styles.statusChip}>{task.status}</span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })
        )}
      </main>
    </div>
  );
}
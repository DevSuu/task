"use client";

import {
  Archive,
  ArrowRight,
  AtSign,
  ChevronDown,
  Clock,
  FolderKanban,
  MoreHorizontal,
  Paperclip,
  Play,
  Plus,
  Search,
  Send,
  Sparkles,
  Square,
  Target,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { fmtDate, fmtDateTime, isPrivilegedRole, simRequest, simUploadMultipart, stripHtml } from "./api";
import styles from "./iphone-simulator.module.css";
import {
  applyMentionSelection,
  extractActiveMentionQuery,
  MobileMentionCandidate,
  normalizeViSearch,
  parseHtmlWithMentions,
  serializeMobileMentionsToHtml,
} from "./mention-utils";
import { SimApiTraceItem, SimBoard, SimOrgUnit, SimSimpleUser, SimTask, SimTrashTask, SimUser } from "./types";

function MentionRichText({ html }: { html?: string | null }) {
  const segments = parseHtmlWithMentions(html);
  if (segments.length === 0) return null;
  return (
    <>
      {segments.map((seg, idx) =>
        seg.type === "mention" ? (
          <span key={idx} className={styles.mentionInlineBadge}>
            {seg.label}
          </span>
        ) : (
          <React.Fragment key={idx}>{seg.value}</React.Fragment>
        )
      )}
    </>
  );
}

function MentionSuggestBar({
  text,
  candidates,
  onPick,
}: {
  text: string;
  candidates: MobileMentionCandidate[];
  onPick: (nextText: string, cand: MobileMentionCandidate) => void;
}) {
  const active = extractActiveMentionQuery(text);
  if (!active) return null;
  const q = normalizeViSearch(active.query);
  const matches = candidates
    .filter((c) => !q || normalizeViSearch(c.name).includes(q))
    .slice(0, 8);
  if (matches.length === 0) return null;

  return (
    <div className={styles.mentionPopup}>
      <div style={{ fontSize: 10, color: "#94a3b8", padding: "2px 4px", fontWeight: 700 }}>
        Chạm để tag thành viên / đơn vị:
      </div>
      {matches.map((cand) => (
        <button
          key={`${cand.isGroup ? "g" : "u"}-${cand.id}`}
          type="button"
          className={styles.mentionOption}
          onClick={() => onPick(applyMentionSelection(text, active.triggerIndex, cand), cand)}
        >
          <span>{cand.isGroup ? `🏢 Tag ${cand.name}` : `@ ${cand.name}`}</span>
          <span style={{ fontSize: 10, color: "#38bdf8" }}>{cand.isGroup ? "Đơn vị" : "Thành viên"}</span>
        </button>
      ))}
    </div>
  );
}

const STAGES: { key: string; label: string; color: string }[] = [
  { key: "Pending", label: "Cần làm", color: "#38bdf8" },
  { key: "In Progress", label: "Đang làm", color: "#fbbf24" },
  { key: "Review", label: "Chờ duyệt", color: "#f97316" },
  { key: "External Review", label: "Đối tác", color: "#a855f7" },
  { key: "Done", label: "Hoàn thành", color: "#34d399" },
];

function priorityBorderClass(p: string): string {
  const upper = p.toUpperCase();
  if (upper === "URGENT") return styles.prioUrgent;
  if (upper === "HIGH") return styles.prioHigh;
  if (upper === "MEDIUM") return styles.prioMedium;
  return styles.prioLow;
}

function priorityColor(p: string): string {
  const upper = p.toUpperCase();
  if (upper === "URGENT") return "#f87171";
  if (upper === "HIGH") return "#f97316";
  if (upper === "MEDIUM") return "#fbbf24";
  return "#38bdf8";
}

function relativeDueLabel(due?: string | null, status?: string): { text: string; color: string } {
  if (!due) return { text: "Chưa đặt hạn", color: "#64748b" };
  const d = new Date(due);
  if (Number.isNaN(d.getTime())) return { text: "Chưa đặt hạn", color: "#64748b" };
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dueDay = new Date(d);
  dueDay.setHours(0, 0, 0, 0);
  const diffDays = Math.round((dueDay.getTime() - today.getTime()) / 86400000);
  if (status !== "Done" && diffDays < 0) return { text: `Quá hạn ${Math.abs(diffDays)} ngày`, color: "#f87171" };
  if (diffDays === 0) return { text: "Hạn hôm nay", color: "#fbbf24" };
  if (diffDays === 1) return { text: "Ngày mai", color: "#38bdf8" };
  return { text: fmtDate(due), color: "#94a3b8" };
}

function quickNextStage(status: string, privileged: boolean): { target: string; label: string } | null {
  switch (status) {
    case "Pending":
      return { target: "In Progress", label: "Bắt đầu" };
    case "In Progress":
      return { target: "Review", label: "Gửi duyệt" };
    case "Review":
    case "External Review":
      return privileged ? { target: "Done", label: "Duyệt xong" } : null;
    default:
      return null;
  }
}

interface Props {
  token: string;
  currentUser: SimUser;
  onTrace: (t: SimApiTraceItem) => void;
}

export function NativeSimTasksTab({ token, currentUser, onTrace }: Props) {
  const [tasks, setTasks] = useState<SimTask[]>([]);
  const [boards, setBoards] = useState<SimBoard[]>([]);
  const [members, setMembers] = useState<SimSimpleUser[]>([]);
  const [orgs, setOrgs] = useState<SimOrgUnit[]>([]);
  const [mentionUsers, setMentionUsers] = useState<{ id: string; name: string }[]>([]);
  const [mentionOrgs, setMentionOrgs] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedStage, setSelectedStage] = useState<string>("ALL");
  const [selectedBoardId, setSelectedBoardId] = useState<string>("ALL");
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [search, setSearch] = useState("");

  // Push Detail with 3 segmented sub-tabs
  const [detailTask, setDetailTask] = useState<SimTask | null>(null);
  const [detailTab, setDetailTab] = useState<"overview" | "comments" | "files">("overview");
  const [commentDraft, setCommentDraft] = useState("");
  const [commentMentions, setCommentMentions] = useState<MobileMentionCandidate[]>([]);
  const [subtaskDraft, setSubtaskDraft] = useState("");
  const [subtaskMentions, setSubtaskMentions] = useState<MobileMentionCandidate[]>([]);
  const [subtaskAssigneeId, setSubtaskAssigneeId] = useState("");
  const [isEditingDesc, setIsEditingDesc] = useState(false);
  const [descDraft, setDescDraft] = useState("");
  const [descMentions, setDescMentions] = useState<MobileMentionCandidate[]>([]);
  const [showAssigneeSheet, setShowAssigneeSheet] = useState(false);
  const [editAssigneeIds, setEditAssigneeIds] = useState<string[]>([]);
  const [editGroupIds, setEditGroupIds] = useState<string[]>([]);
  const [extDate, setExtDate] = useState("");
  const [showExtForm, setShowExtForm] = useState(false);

  // Bottom Sheets
  const [sheet, setSheet] = useState<null | "create" | "tools" | "boards" | "ai" | "focus" | "trash">(null);
  const [stagePickerTask, setStagePickerTask] = useState<SimTask | null>(null);

  const [cTitle, setCTitle] = useState("");
  const [cDesc, setCDesc] = useState("");
  const [cDescMentions, setCDescMentions] = useState<MobileMentionCandidate[]>([]);
  const [cType, setCType] = useState("KPI");
  const [cPrio, setCPrio] = useState("Medium");
  const [cHours, setCHours] = useState("2");
  const [cBoardId, setCBoardId] = useState("");
  const [cDueDate, setCDueDate] = useState("");
  const [cAssignees, setCAssignees] = useState<string[]>([]);
  const [cOrgIds, setCOrgIds] = useState<string[]>([]);

  const [newBoardName, setNewBoardName] = useState("");
  const [aiText, setAiText] = useState("");
  const [aiMessage, setAiMessage] = useState<string | null>(null);

  const [trashItems, setTrashItems] = useState<SimTrashTask[]>([]);
  const [focusTaskId, setFocusTaskId] = useState("");
  const [focusSeconds, setFocusSeconds] = useState(25 * 60);
  const [focusRunning, setFocusRunning] = useState(false);

  const privileged = isPrivilegedRole(currentUser);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [taskList, boardList, dir, mUsers, mOrgs] = await Promise.all([
        simRequest<SimTask[]>(`/api/tasks?context=board&archived=${showArchived ? "true" : "false"}`, { token, onTrace }),
        simRequest<SimBoard[]>("/api/boards", { token, onTrace }),
        simRequest<{ members: SimSimpleUser[]; orgs: SimOrgUnit[] }>("/api/directory", { token, onTrace }),
        simRequest<{ id: string; name: string }[]>("/api/users?scope=mention", { token, onTrace }).catch(() => []),
        simRequest<{ id: string; name: string }[]>("/api/orgs?scope=mention", { token, onTrace }).catch(() => []),
      ]);
      setTasks(Array.isArray(taskList) ? taskList : []);
      setBoards(Array.isArray(boardList) ? boardList : []);
      setMembers(dir.members || []);
      setOrgs(dir.orgs || []);
      setMentionUsers(Array.isArray(mUsers) ? mUsers : []);
      setMentionOrgs(Array.isArray(mOrgs) ? mOrgs : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi tải công việc");
    } finally {
      setLoading(false);
    }
  }, [token, showArchived, onTrace]);

  const baseMentionCandidates = useMemo<MobileMentionCandidate[]>(() => {
    const out: MobileMentionCandidate[] = [];
    const seen = new Set<string>();
    const push = (id: string, name?: string | null, isGroup = false) => {
      if (!id || !name || seen.has(`${isGroup ? "g" : "u"}-${id}`)) return;
      seen.add(`${isGroup ? "g" : "u"}-${id}`);
      out.push({ id, name: name.trim(), isGroup });
    };
    mentionOrgs.forEach((o) => push(o.id, o.name, true));
    orgs.forEach((o) => push(o.id, o.name, true));
    mentionUsers.forEach((u) => {
      if (u.id !== currentUser.id) push(u.id, u.name, false);
    });
    members.forEach((m) => {
      if (m.id !== currentUser.id) push(m.id, m.name || m.email, false);
    });
    return out;
  }, [mentionOrgs, orgs, mentionUsers, members, currentUser.id]);

  const taskMentionCandidates = useMemo<MobileMentionCandidate[]>(() => {
    const out = [...baseMentionCandidates];
    const seen = new Set(out.map((c) => `${c.isGroup ? "g" : "u"}-${c.id}`));
    const push = (id?: string | null, name?: string | null, isGroup = false) => {
      if (!id || !name || seen.has(`${isGroup ? "g" : "u"}-${id}`)) return;
      seen.add(`${isGroup ? "g" : "u"}-${id}`);
      out.unshift({ id, name: name.trim(), isGroup });
    };
    if (detailTask?.creator?.id && detailTask.creator.id !== currentUser.id) {
      push(detailTask.creator.id, detailTask.creator.name || detailTask.creator.email, false);
    }
    (detailTask?.assignees || []).forEach((a) => {
      if (a.id !== currentUser.id) push(a.id, a.name || a.email, false);
    });
    (detailTask?.assigneeGroups || []).forEach((g) => push(g.id, g.name, true));
    return out;
  }, [baseMentionCandidates, detailTask, currentUser.id]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!focusRunning || focusSeconds <= 0) return;
    const t = setInterval(() => setFocusSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [focusRunning, focusSeconds]);

  const boardScopedTasks = useMemo(() => {
    if (selectedBoardId === "ALL") return tasks;
    if (selectedBoardId === "UNCLASSIFIED") return tasks.filter((t) => !(t.boards && t.boards.length > 0));
    return tasks.filter((t) => (t.boards || []).some((b) => b.id === selectedBoardId));
  }, [tasks, selectedBoardId]);

  const stageCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: boardScopedTasks.length };
    for (const s of STAGES) counts[s.key] = 0;
    for (const t of boardScopedTasks) {
      counts[t.status] = (counts[t.status] || 0) + 1;
    }
    return counts;
  }, [boardScopedTasks]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    return boardScopedTasks.filter((t) => {
      if (selectedStage !== "ALL" && t.status !== selectedStage) return false;
      if (onlyOverdue && (!t.dueDate || new Date(t.dueDate).getTime() >= now || t.status === "Done")) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        stripHtml(t.description).toLowerCase().includes(q) ||
        (t.assignees?.[0]?.name || t.assignee?.name || "").toLowerCase().includes(q)
      );
    });
  }, [boardScopedTasks, selectedStage, onlyOverdue, search]);

  const activeBoardLabel = useMemo(() => {
    if (selectedBoardId === "ALL") return "Tất cả dự án";
    if (selectedBoardId === "UNCLASSIFIED") return "Chưa phân loại";
    return boards.find((b) => b.id === selectedBoardId)?.name || "Dự án";
  }, [boards, selectedBoardId]);

  const openTaskDetail = async (id: string) => {
    try {
      const [full, subtasks, comments, attachments] = await Promise.all([
        simRequest<SimTask>(`/api/tasks/${id}?context=board`, { token, onTrace }),
        simRequest<SimTask["subtasks"]>(`/api/tasks/${id}/subtasks?context=board`, { token, onTrace }),
        simRequest<SimTask["comments"]>(`/api/tasks/${id}/comments?context=board`, { token, onTrace }),
        simRequest<SimTask["attachments"]>(`/api/tasks/${id}/attachments?context=board`, { token, onTrace }),
      ]);
      setDetailTab("overview");
      setIsEditingDesc(false);
      setCommentMentions([]);
      setSubtaskMentions([]);
      setDescMentions([]);
      setDetailTask({
        ...full,
        subtasks: Array.isArray(subtasks) ? subtasks : [],
        comments: Array.isArray(comments) ? comments : [],
        attachments: Array.isArray(attachments) ? attachments : [],
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi mở chi tiết");
    }
  };

  const quickChangeStatus = async (task: SimTask, nextStatus: string) => {
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t)));
    await simRequest(`/api/tasks/${task.id}?context=board`, {
      method: "PATCH",
      token,
      body: { status: nextStatus },
      onTrace,
    });
    await loadAll();
  };

  const patchTask = async (id: string, body: Record<string, unknown>) => {
    await simRequest(`/api/tasks/${id}?context=board`, { method: "PATCH", token, body, onTrace });
    await openTaskDetail(id);
    await loadAll();
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cTitle.trim()) return;
    const serializedDesc = cDesc.trim() ? serializeMobileMentionsToHtml(cDesc, cDescMentions) : undefined;
    await simRequest("/api/tasks", {
      method: "POST",
      token,
      body: {
        title: cTitle.trim(),
        description: serializedDesc,
        status: "Pending",
        taskType: cType,
        priority: cPrio,
        estimatedHours: Number(cHours) || 2,
        isPrivate: false,
        boardId: cBoardId || undefined,
        dueDate: cDueDate ? new Date(cDueDate).toISOString() : undefined,
        assigneeIds: cAssignees,
        assigneeGroupIds: cOrgIds,
      },
      onTrace,
    });
    setCTitle("");
    setCDesc("");
    setCDescMentions([]);
    setCAssignees([]);
    setCOrgIds([]);
    setSheet(null);
    await loadAll();
  };

  const handleAiIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiText.trim()) return;
    const res = await simRequest<{ success?: boolean; task?: SimTask }>("/api/tasks/ingest", {
      method: "POST",
      token,
      body: {
        rawText: aiText.trim(),
        boardId: selectedBoardId !== "ALL" && selectedBoardId !== "UNCLASSIFIED" ? selectedBoardId : undefined,
      },
      onTrace,
    });
    setAiMessage(res.task?.title ? `Đã tạo: ${res.task.title}` : "Đã bóc tách công việc từ văn bản.");
    setAiText("");
    await loadAll();
  };

  const openTrash = async () => {
    setSheet("trash");
    const items = await simRequest<SimTrashTask[]>("/api/trash", { token, onTrace });
    setTrashItems(Array.isArray(items) ? items : []);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", position: "relative" }}>
      {/* Clean Mobile Top Header */}
      <div className={styles.navHeader}>
        <div className={styles.navTitleGroup}>
          <h3 className={styles.navTitle}>{showArchived ? "Kho lưu trữ" : "Công việc"}</h3>
          <button
            type="button"
            className={styles.boardSelectorPill}
            onClick={() => setSheet("boards")}
          >
            <FolderKanban size={12} />
            <span>{activeBoardLabel}</span>
            <ChevronDown size={12} />
          </button>
        </div>

        <div style={{ display: "flex", gap: 6 }}>
          <button
            type="button"
            className={styles.iconCircleBtn}
            style={showSearch ? { borderColor: "#38bdf8", color: "#38bdf8" } : undefined}
            onClick={() => setShowSearch((v) => !v)}
            title="Tìm kiếm"
          >
            {showSearch ? <X size={16} /> : <Search size={16} />}
          </button>
          <button
            type="button"
            className={styles.iconBtn}
            onClick={() => setSheet("tools")}
          >
            <MoreHorizontal size={16} />
            <span>Tiện ích</span>
          </button>
        </div>
      </div>

      {/* Collapsible Search */}
      {showSearch && (
        <div className={styles.searchBar}>
          <input
            className={styles.simInput}
            placeholder="Tìm tên việc, mô tả hoặc người nhận..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
          />
        </div>
      )}

      {/* Fixed Non-Collapsing 5-Stage Pipeline Bar */}
      <div className={styles.stageBar} data-testid="native-stage-bar">
        <button
          type="button"
          className={`${styles.stagePill} ${selectedStage === "ALL" ? styles.stagePillActive : ""}`}
          onClick={() => setSelectedStage("ALL")}
        >
          Tất cả ({stageCounts.ALL || 0})
        </button>
        {STAGES.map((st) => (
          <button
            key={st.key}
            type="button"
            className={`${styles.stagePill} ${selectedStage === st.key ? styles.stagePillActive : ""}`}
            onClick={() => setSelectedStage(st.key)}
          >
            <span style={{ width: 8, height: 8, borderRadius: 99, background: st.color }} />
            {st.label} ({stageCounts[st.key] || 0})
          </button>
        ))}
        <button
          type="button"
          className={`${styles.stagePill} ${onlyOverdue ? styles.stagePillActive : ""}`}
          onClick={() => setOnlyOverdue((v) => !v)}
        >
          <Clock size={12} />
          Quá hạn
        </button>
      </div>

      {error && <div style={{ padding: "4px 12px", fontSize: 11, color: "#f87171" }}>{error}</div>}

      {/* Mobile Vertical Actionable Card Stream */}
      <div className={styles.scrollBody}>
        {loading && tasks.length === 0 ? (
          <div style={{ textAlign: "center", padding: 36, color: "#94a3b8", fontSize: 13 }}>
            Đang tải công việc...
          </div>
        ) : filteredTasks.length === 0 ? (
          <div style={{ textAlign: "center", padding: "42px 18px", color: "#94a3b8", fontSize: 13 }}>
            Không có công việc nào khớp bộ lọc.
          </div>
        ) : (
          filteredTasks.map((task) => {
            const stageMeta = STAGES.find((s) => s.key === task.status) || STAGES[0];
            const due = relativeDueLabel(task.dueDate, task.status);
            const totalSub = task.subtasks?.length || 0;
            const doneSub = (task.subtasks || []).filter((s) => s.isCompleted).length;
            const subPct = totalSub > 0 ? Math.round((doneSub / totalSub) * 100) : 0;
            const assigneeName = task.assignees?.[0]?.name || task.assignee?.name || "Chưa giao";
            const nextAction = quickNextStage(task.status, privileged);

            return (
              <div
                key={task.id}
                role="button"
                tabIndex={0}
                className={`${styles.card} ${styles.cardInteractive} ${priorityBorderClass(task.priority)}`}
                onClick={() => void openTaskDetail(task.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void openTaskDetail(task.id);
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                  <span className={styles.pill} style={{ background: `${stageMeta.color}22`, color: stageMeta.color }}>
                    {stageMeta.label}
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 700, color: due.color }}>{due.text}</span>
                </div>

                <div style={{ fontSize: 14, fontWeight: 800, color: "#ffffff", lineHeight: 1.35 }}>
                  {task.title}
                </div>

                {task.description && stripHtml(task.description) && (
                  <div
                    style={{
                      fontSize: 12,
                      color: "#94a3b8",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {stripHtml(task.description)}
                  </div>
                )}

                {totalSub > 0 && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <div className={styles.progressTrack} style={{ flex: 1 }}>
                      <div className={styles.progressFill} style={{ width: `${subPct}%` }} />
                    </div>
                    <span style={{ fontSize: 11, color: "#94a3b8", fontWeight: 700 }}>
                      {doneSub}/{totalSub}
                    </span>
                  </div>
                )}

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                    paddingTop: 4,
                    borderTop: "1px solid rgba(255,255,255,0.06)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#cbd5e1" }}>
                    <span
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 99,
                        background: "rgba(56,189,248,0.2)",
                        color: "#38bdf8",
                        fontSize: 10,
                        fontWeight: 800,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {assigneeName.slice(0, 1).toUpperCase()}
                    </span>
                    <span>{assigneeName}</span>
                    {task.isTimerRunning && (
                      <span style={{ color: "#f97316", fontWeight: 800 }}>• Đang chạy</span>
                    )}
                  </div>

                  {/* 1-Tap Mobile Quick Stage Action (replaces drag & drop) */}
                  <div
                    style={{ display: "flex", gap: 5 }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {nextAction && (
                      <button
                        type="button"
                        className={styles.iconBtn}
                        style={{ minHeight: 30, padding: "4px 9px", fontSize: 11, background: "rgba(56,189,248,0.16)", color: "#7dd3fc" }}
                        onClick={() => void quickChangeStatus(task, nextAction.target)}
                      >
                        <ArrowRight size={12} />
                        {nextAction.label}
                      </button>
                    )}
                    <button
                      type="button"
                      className={styles.iconBtn}
                      style={{ minHeight: 30, padding: "4px 8px", fontSize: 11 }}
                      onClick={() => setStagePickerTask(task)}
                      title="Đổi trạng thái bất kỳ"
                    >
                      Đổi bước ▾
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Thumb-zone FAB */}
      <button type="button" className={styles.fab} onClick={() => setSheet("create")}>
        <Plus size={16} strokeWidth={2.6} />
        <span>Việc mới</span>
      </button>

      {/* Pushed Mobile-First TaskDetailView (3 Segmented Sub-tabs) */}
      {detailTask && (
        <div className={styles.pushScreen}>
          <div className={styles.navHeader}>
            <button type="button" className={styles.iconBtn} onClick={() => setDetailTask(null)}>
              ‹ Quay lại
            </button>
            <strong style={{ fontSize: 14 }}>Chi tiết công việc</strong>
            <button
              type="button"
              className={styles.iconCircleBtn}
              style={{ color: "#f87171" }}
              onClick={async () => {
                await simRequest(`/api/tasks/${detailTask.id}`, { method: "DELETE", token, onTrace });
                setDetailTask(null);
                await loadAll();
              }}
              title="Đưa vào thùng rác"
            >
              <Trash2 size={15} />
            </button>
          </div>

          <div style={{ padding: "10px 12px 4px", flexShrink: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: "#fff", lineHeight: 1.3 }}>{detailTask.title}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6, fontSize: 11, color: "#94a3b8" }}>
              <span style={{ color: priorityColor(detailTask.priority), fontWeight: 800 }}>{detailTask.priority}</span>
              <span>• Hạn: {fmtDateTime(detailTask.dueDate)}</span>
              <span>• {(detailTask.loggedHours || 0).toFixed(1)}h</span>
            </div>
          </div>

          {/* 5-step one-tap stage bar */}
          <div className={styles.stageBar} style={{ borderBottom: "none" }}>
            {STAGES.map((st) => (
              <button
                key={st.key}
                type="button"
                className={`${styles.stagePill} ${detailTask.status === st.key ? styles.stagePillActive : ""}`}
                onClick={() => void patchTask(detailTask.id, { status: st.key })}
              >
                <span style={{ width: 7, height: 7, borderRadius: 99, background: st.color }} />
                {st.label}
              </button>
            ))}
          </div>

          {privileged && (detailTask.status === "Review" || detailTask.status === "External Review") && (
            <div style={{ display: "flex", gap: 8, padding: "4px 12px 2px", flexShrink: 0 }}>
              <button
                type="button"
                className={styles.iconBtn}
                style={{ flex: 1, justifyContent: "center", background: "rgba(52,211,153,0.2)", color: "#34d399" }}
                onClick={() => void patchTask(detailTask.id, { status: "Done" })}
              >
                ✓ Duyệt hoàn thành
              </button>
              <button
                type="button"
                className={styles.iconBtn}
                style={{ flex: 1, justifyContent: "center", background: "rgba(248,113,113,0.2)", color: "#f87171" }}
                onClick={() => void patchTask(detailTask.id, { status: "In Progress" })}
              >
                ✕ Trả về sửa
              </button>
            </div>
          )}

          {/* 3-Segment Switcher */}
          <div className={styles.segmentedBar}>
            <button type="button" className={`${styles.segBtn} ${detailTab === "overview" ? styles.segBtnActive : ""}`} onClick={() => setDetailTab("overview")}>
              Tổng quan
            </button>
            <button type="button" className={`${styles.segBtn} ${detailTab === "comments" ? styles.segBtnActive : ""}`} onClick={() => setDetailTab("comments")}>
              Trao đổi ({detailTask.comments?.length || 0})
            </button>
            <button type="button" className={`${styles.segBtn} ${detailTab === "files" ? styles.segBtnActive : ""}`} onClick={() => setDetailTab("files")}>
              Tệp ({detailTask.attachments?.length || 0})
            </button>
          </div>

          {detailTab === "overview" && (
            <div className={styles.scrollBody} style={{ paddingBottom: 20 }}>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className={`${styles.iconBtn} ${detailTask.isTimerRunning ? "" : styles.iconBtnPrimary}`}
                  style={{ flex: 1, minHeight: 42, justifyContent: "center" }}
                  onClick={async () => {
                    await simRequest(`/api/tasks/${detailTask.id}/timer?context=board`, { method: "POST", token, onTrace });
                    await openTaskDetail(detailTask.id);
                    await loadAll();
                  }}
                >
                  {detailTask.isTimerRunning ? <Square size={14} /> : <Play size={14} />}
                  <span>{detailTask.isTimerRunning ? "Dừng đếm giờ" : "Bắt đầu làm việc"}</span>
                </button>
                <button type="button" className={styles.iconBtn} onClick={() => setShowExtForm((v) => !v)}>
                  Xin gia hạn
                </button>
              </div>

              {showExtForm && (
                <div className={styles.card}>
                  <input type="datetime-local" className={styles.simInput} value={extDate} onChange={(e) => setExtDate(e.target.value)} />
                  <button
                    type="button"
                    className={`${styles.iconBtn} ${styles.iconBtnPrimary}`}
                    style={{ justifyContent: "center" }}
                    onClick={async () => {
                      if (!extDate) return;
                      await patchTask(detailTask.id, { pendingDueDate: new Date(extDate).toISOString() });
                      setShowExtForm(false);
                    }}
                  >
                    Gửi yêu cầu gia hạn
                  </button>
                </div>
              )}

              {detailTask.pendingDueDate && (
                <div className={styles.card} style={{ borderColor: "#fbbf24" }}>
                  <div style={{ fontSize: 12, color: "#fbbf24", fontWeight: 700 }}>
                    Xin gia hạn tới: {fmtDateTime(detailTask.pendingDueDate)}
                  </div>
                  {privileged && (
                    <div style={{ display: "flex", gap: 8 }}>
                      <button type="button" className={styles.iconBtn} style={{ flex: 1, justifyContent: "center", color: "#34d399" }} onClick={() => void patchTask(detailTask.id, { approveExtension: true })}>
                        ✓ Duyệt gia hạn
                      </button>
                      <button type="button" className={styles.iconBtn} style={{ flex: 1, justifyContent: "center", color: "#f87171" }} onClick={() => void patchTask(detailTask.id, { rejectExtension: true })}>
                        ✕ Từ chối
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className={styles.card}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong style={{ fontSize: 12, color: "#38bdf8" }}>Phụ trách & Đơn vị phối hợp</strong>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    style={{ minHeight: 30, padding: "4px 9px", fontSize: 11, color: "#7dd3fc" }}
                    onClick={() => {
                      setEditAssigneeIds((detailTask.assignees || []).map((a) => a.id));
                      setEditGroupIds((detailTask.assigneeGroups || []).map((g) => g.id));
                      setShowAssigneeSheet(true);
                    }}
                  >
                    <UserPlus size={12} />
                    <span>Gắn người / đơn vị</span>
                  </button>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                  {(detailTask.assignees || []).map((a) => (
                    <span key={a.id} className={styles.pill} style={{ background: "rgba(56,189,248,0.16)", color: "#7dd3fc" }}>
                      @{a.name || a.email}
                    </span>
                  ))}
                  {(detailTask.assigneeGroups || []).map((g) => (
                    <span key={g.id} className={styles.pill} style={{ background: "rgba(168,85,247,0.18)", color: "#d8b4fe" }}>
                      🏢 {g.name}
                    </span>
                  ))}
                  {(detailTask.assignees || []).length === 0 && (detailTask.assigneeGroups || []).length === 0 && (
                    <span style={{ fontSize: 12, color: "#94a3b8" }}>Chưa gắn người thực hiện.</span>
                  )}
                </div>
              </div>

              <div className={styles.card}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong style={{ fontSize: 12, color: "#38bdf8" }}>Mô tả nhiệm vụ</strong>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    style={{ minHeight: 28, padding: "3px 8px", fontSize: 11 }}
                    onClick={() => {
                      if (!isEditingDesc) {
                        setDescDraft(stripHtml(detailTask.description));
                        setDescMentions([]);
                      }
                      setIsEditingDesc((v) => !v);
                    }}
                  >
                    {isEditingDesc ? "Hủy" : "Sửa & @tag"}
                  </button>
                </div>
                {isEditingDesc ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <MentionSuggestBar
                      text={descDraft}
                      candidates={taskMentionCandidates}
                      onPick={(next, cand) => {
                        setDescDraft(next);
                        setDescMentions((p) => [...p, cand]);
                      }}
                    />
                    <textarea
                      className={styles.simInput}
                      rows={3}
                      placeholder="Nhập mô tả... Gõ @ để nhắc tên thành viên"
                      value={descDraft}
                      onChange={(e) => setDescDraft(e.target.value)}
                    />
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={() => setDescDraft((p) => (p && !/\s$/.test(p) ? `${p} @` : `${p}@`))}
                      >
                        <AtSign size={13} /> Tag tên
                      </button>
                      <button
                        type="button"
                        className={`${styles.iconBtn} ${styles.iconBtnPrimary}`}
                        style={{ flex: 1, justifyContent: "center" }}
                        onClick={async () => {
                          await patchTask(detailTask.id, {
                            description: serializeMobileMentionsToHtml(descDraft, descMentions),
                          });
                          setIsEditingDesc(false);
                        }}
                      >
                        Lưu mô tả
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: 13, color: "#cbd5e1", lineHeight: 1.45, whiteSpace: "pre-wrap" }}>
                    {detailTask.description ? <MentionRichText html={detailTask.description} /> : "Chưa có mô tả."}
                  </div>
                )}
              </div>

              <div className={styles.card}>
                <strong style={{ fontSize: 13 }}>Việc con ({detailTask.subtasks?.length || 0})</strong>
                {(detailTask.subtasks || []).map((sub) => (
                  <div key={sub.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "4px 0" }}>
                    <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, flex: 1 }}>
                      <input
                        type="checkbox"
                        style={{ width: 18, height: 18 }}
                        checked={sub.isCompleted}
                        onChange={async () => {
                          await simRequest(`/api/tasks/subtasks/${sub.id}?context=board`, {
                            method: "PATCH",
                            token,
                            body: { isCompleted: !sub.isCompleted },
                            onTrace,
                          });
                          await openTaskDetail(detailTask.id);
                        }}
                      />
                      <span style={{ textDecoration: sub.isCompleted ? "line-through" : "none", color: sub.isCompleted ? "#64748b" : "#f8fafc" }}>
                        <MentionRichText html={sub.title} />
                      </span>
                    </label>
                    {sub.assignee?.name && (
                      <span className={styles.pill} style={{ background: "rgba(56,189,248,0.14)", color: "#7dd3fc", fontSize: 10 }}>
                        {sub.assignee.name}
                      </span>
                    )}
                  </div>
                ))}
                <MentionSuggestBar
                  text={subtaskDraft}
                  candidates={taskMentionCandidates}
                  onPick={(next, cand) => {
                    setSubtaskDraft(next);
                    setSubtaskMentions((p) => [...p, cand]);
                  }}
                />
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    className={styles.simInput}
                    placeholder="Thêm việc con (gõ @ để giao & tag)..."
                    value={subtaskDraft}
                    onChange={(e) => setSubtaskDraft(e.target.value)}
                  />
                  <button
                    type="button"
                    className={styles.iconCircleBtn}
                    onClick={() => setSubtaskDraft((p) => (p && !/\s$/.test(p) ? `${p} @` : `${p}@`))}
                    title="Tag người vào việc con"
                  >
                    <AtSign size={14} />
                  </button>
                  <button
                    type="button"
                    className={`${styles.iconBtn} ${styles.iconBtnPrimary}`}
                    onClick={async () => {
                      if (!subtaskDraft.trim()) return;
                      await simRequest(`/api/tasks/${detailTask.id}/subtasks?context=board`, {
                        method: "POST",
                        token,
                        body: {
                          title: serializeMobileMentionsToHtml(subtaskDraft, subtaskMentions),
                          assigneeId: subtaskAssigneeId || undefined,
                        },
                        onTrace,
                      });
                      setSubtaskDraft("");
                      setSubtaskMentions([]);
                      setSubtaskAssigneeId("");
                      await openTaskDetail(detailTask.id);
                    }}
                  >
                    Thêm
                  </button>
                </div>
                <select
                  className={styles.simInput}
                  style={{ minHeight: 34, padding: "5px 10px", fontSize: 12 }}
                  value={subtaskAssigneeId}
                  onChange={(e) => setSubtaskAssigneeId(e.target.value)}
                >
                  <option value="">Tự động gán theo @tag (hoặc chọn người)</option>
                  {taskMentionCandidates
                    .filter((c) => !c.isGroup)
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        👤 {u.name}
                      </option>
                    ))}
                </select>
              </div>

              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className={styles.iconBtn}
                  style={{ flex: 1, justifyContent: "center", color: detailTask.isBlocked ? "#f87171" : "#fbbf24" }}
                  onClick={async () => {
                    await simRequest(`/api/tasks/${detailTask.id}/blocker?context=board`, { method: "POST", token, onTrace });
                    await openTaskDetail(detailTask.id);
                  }}
                >
                  {detailTask.isBlocked ? "Gỡ báo kẹt (Blocker)" : "Báo bị chặn"}
                </button>
                <button
                  type="button"
                  className={styles.iconBtn}
                  style={{ flex: 1, justifyContent: "center" }}
                  onClick={() => void patchTask(detailTask.id, { isArchived: !detailTask.isArchived })}
                >
                  {detailTask.isArchived ? "Khôi phục" : "Lưu trữ"}
                </button>
              </div>
            </div>
          )}

          {detailTab === "comments" && (
            <>
              <div className={styles.scrollBody} style={{ paddingBottom: 16 }}>
                {(detailTask.comments || []).length === 0 ? (
                  <div style={{ textAlign: "center", padding: 30, color: "#94a3b8", fontSize: 12 }}>
                    Chưa có bình luận nào. Nhấn @ để tag tên thành viên khi trao đổi!
                  </div>
                ) : (
                  (detailTask.comments || []).map((c) => (
                    <div key={c.id} className={styles.card}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11 }}>
                        <strong style={{ color: "#38bdf8" }}>{c.user?.name || "Thành viên"}</strong>
                        <span style={{ color: "#64748b" }}>{fmtDateTime(c.createdAt)}</span>
                      </div>
                      <div style={{ fontSize: 13, color: "#f8fafc", lineHeight: 1.45, whiteSpace: "pre-wrap" }}>
                        <MentionRichText html={c.content} />
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div style={{ flexShrink: 0, padding: "0 12px" }}>
                <MentionSuggestBar
                  text={commentDraft}
                  candidates={taskMentionCandidates}
                  onPick={(next, cand) => {
                    setCommentDraft(next);
                    setCommentMentions((p) => [...p, cand]);
                  }}
                />
              </div>
              <div className={styles.chatComposer}>
                <button
                  type="button"
                  className={styles.iconCircleBtn}
                  onClick={() => setCommentDraft((p) => (p && !/\s$/.test(p) ? `${p} @` : `${p}@`))}
                  title="Tag @ thành viên"
                >
                  <AtSign size={15} color="#38bdf8" />
                </button>
                <input
                  className={styles.simInput}
                  placeholder="Viết tin nhắn (gõ @ để tag)..."
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                />
                <button
                  type="button"
                  className={`${styles.iconBtn} ${styles.iconBtnPrimary}`}
                  onClick={async () => {
                    if (!commentDraft.trim()) return;
                    await simRequest(`/api/tasks/${detailTask.id}/comments?context=board`, {
                      method: "POST",
                      token,
                      body: { content: serializeMobileMentionsToHtml(commentDraft, commentMentions) },
                      onTrace,
                    });
                    setCommentDraft("");
                    setCommentMentions([]);
                    await openTaskDetail(detailTask.id);
                  }}
                >
                  <Send size={14} />
                </button>
              </div>
            </>
          )}

          {detailTab === "files" && (
            <div className={styles.scrollBody} style={{ paddingBottom: 20 }}>
              <label
                className={styles.card}
                style={{
                  alignItems: "center",
                  justifyContent: "center",
                  borderStyle: "dashed",
                  borderColor: "rgba(56,189,248,0.4)",
                  cursor: "pointer",
                  padding: 18,
                }}
              >
                <Paperclip size={20} color="#38bdf8" />
                <strong style={{ fontSize: 13, color: "#38bdf8" }}>Chọn ảnh hoặc tài liệu để đính kèm</strong>
                <input
                  type="file"
                  style={{ display: "none" }}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const fd = new FormData();
                    fd.append("file", file);
                    await simUploadMultipart(`/api/tasks/${detailTask.id}/attachments?context=board`, fd, token, onTrace);
                    await openTaskDetail(detailTask.id);
                  }}
                />
              </label>

              {(detailTask.attachments || []).map((att) => (
                <div key={att.id} className={styles.card} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 13, color: "#e2e8f0" }}>📎 {att.fileName}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Quick 1-Tap Stage Picker Bottom Sheet */}
      {showAssigneeSheet && detailTask && (
        <div className={styles.sheetOverlay} onClick={() => setShowAssigneeSheet(false)}>
          <div className={styles.sheetPanel} onClick={(e) => e.stopPropagation()}>
            <div className={styles.navHeader}>
              <strong style={{ fontSize: 14 }}>Gắn thành viên / Đơn vị</strong>
              <button type="button" className={styles.iconBtn} onClick={() => setShowAssigneeSheet(false)}>Đóng</button>
            </div>
            <div className={styles.scrollBody} style={{ paddingBottom: 20 }}>
              <div style={{ fontSize: 11, color: "#94a3b8" }}>
                Nhân sự ({editAssigneeIds.length}):
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {members.map((m) => {
                  const checked = editAssigneeIds.includes(m.id);
                  const wasOriginal = (detailTask.assignees || []).some((a) => a.id === m.id);
                  const canRemove = privileged || detailTask.creatorId === currentUser.id || detailTask.creator?.id === currentUser.id;
                  const locked = checked && wasOriginal && !canRemove;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      className={`${styles.stagePill} ${checked ? styles.stagePillActive : ""}`}
                      onClick={() => {
                        if (locked) return;
                        setEditAssigneeIds((prev) => (checked ? prev.filter((x) => x !== m.id) : [...prev, m.id]));
                      }}
                    >
                      {m.name || m.email} {locked ? "🔒" : ""}
                    </button>
                  );
                })}
              </div>

              <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 6 }}>
                Đơn vị ({editGroupIds.length}):
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {orgs.map((o) => {
                  const checked = editGroupIds.includes(o.id);
                  const wasOriginal = (detailTask.assigneeGroups || []).some((g) => g.id === o.id);
                  const canRemove = privileged || detailTask.creatorId === currentUser.id || detailTask.creator?.id === currentUser.id;
                  const locked = checked && wasOriginal && !canRemove;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      className={`${styles.stagePill} ${checked ? styles.stagePillActive : ""}`}
                      onClick={() => {
                        if (locked) return;
                        setEditGroupIds((prev) => (checked ? prev.filter((x) => x !== o.id) : [...prev, o.id]));
                      }}
                    >
                      🏢 {o.name} {locked ? "🔒" : ""}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                className={`${styles.iconBtn} ${styles.iconBtnPrimary}`}
                style={{ justifyContent: "center", minHeight: 44, marginTop: 8 }}
                onClick={async () => {
                  await patchTask(detailTask.id, {
                    assigneeIds: editAssigneeIds,
                    assigneeGroupIds: editGroupIds,
                  });
                  setShowAssigneeSheet(false);
                }}
              >
                Lưu phân công
              </button>
            </div>
          </div>
        </div>
      )}

      {stagePickerTask && (
        <div className={styles.sheetOverlay} onClick={() => setStagePickerTask(null)}>
          <div className={styles.sheetPanel} onClick={(e) => e.stopPropagation()}>
            <div className={styles.navHeader}>
              <strong style={{ fontSize: 14 }}>Chuyển trạng thái nhanh</strong>
              <button type="button" className={styles.iconBtn} onClick={() => setStagePickerTask(null)}>Đóng</button>
            </div>
            <div className={styles.scrollBody} style={{ paddingBottom: 20 }}>
              <div style={{ fontSize: 12, color: "#94a3b8" }}>{stagePickerTask.title}</div>
              {STAGES.map((st) => (
                <button
                  key={st.key}
                  type="button"
                  className={styles.iconBtn}
                  style={{
                    minHeight: 44,
                    justifyContent: "space-between",
                    borderColor: stagePickerTask.status === st.key ? st.color : undefined,
                  }}
                  onClick={() => {
                    const target = stagePickerTask;
                    setStagePickerTask(null);
                    void quickChangeStatus(target, st.key);
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 99, background: st.color }} />
                    {st.label}
                  </span>
                  {stagePickerTask.status === st.key && <span style={{ color: st.color }}>Đang chọn</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tools Grid Sheet & Other Sheets */}
      {sheet && (
        <div className={styles.sheetOverlay} onClick={() => setSheet(null)}>
          <div className={styles.sheetPanel} onClick={(e) => e.stopPropagation()}>
            <div className={styles.navHeader}>
              <strong style={{ fontSize: 14 }}>
                {sheet === "tools" && "Tiện ích Công việc"}
                {sheet === "create" && "Tạo công việc mới"}
                {sheet === "boards" && "Chọn & Quản lý Dự án"}
                {sheet === "ai" && "Tạo việc nhanh từ câu mô tả"}
                {sheet === "focus" && "Chế độ Tập trung"}
                {sheet === "trash" && "Thùng rác (24h)"}
              </strong>
              <button type="button" className={styles.iconBtn} onClick={() => setSheet(null)}>Đóng</button>
            </div>

            {sheet === "tools" && (
              <div className={styles.toolsGrid}>
                <button type="button" className={styles.toolTile} onClick={() => setSheet("ai")}>
                  <Sparkles size={20} color="#c084fc" />
                  <strong style={{ fontSize: 13 }}>Tạo việc nhanh</strong>
                  <span style={{ fontSize: 11, color: "#94a3b8" }}>Tạo việc từ ghi chú</span>
                </button>
                <button type="button" className={styles.toolTile} onClick={() => setSheet("focus")}>
                  <Target size={20} color="#f97316" />
                  <strong style={{ fontSize: 13 }}>Tập trung 25p</strong>
                  <span style={{ fontSize: 11, color: "#94a3b8" }}>Đồng hồ Pomodoro</span>
                </button>
                <button
                  type="button"
                  className={styles.toolTile}
                  onClick={() => {
                    setShowArchived((v) => !v);
                    setSheet(null);
                  }}
                >
                  <Archive size={20} color="#fbbf24" />
                  <strong style={{ fontSize: 13 }}>{showArchived ? "Thoát Kho lưu trữ" : "Kho Lưu trữ"}</strong>
                  <span style={{ fontSize: 11, color: "#94a3b8" }}>Xem việc đã cất</span>
                </button>
                <button type="button" className={styles.toolTile} onClick={() => void openTrash()}>
                  <Trash2 size={20} color="#f87171" />
                  <strong style={{ fontSize: 13 }}>Thùng rác</strong>
                  <span style={{ fontSize: 11, color: "#94a3b8" }}>Khôi phục việc đã xóa</span>
                </button>
                <button type="button" className={styles.toolTile} onClick={() => setSheet("boards")}>
                  <FolderKanban size={20} color="#38bdf8" />
                  <strong style={{ fontSize: 13 }}>Quản lý Bảng</strong>
                  <span style={{ fontSize: 11, color: "#94a3b8" }}>Thêm / Lọc dự án</span>
                </button>
              </div>
            )}

            {sheet === "create" && (
              <form className={styles.scrollBody} style={{ paddingBottom: 20 }} onSubmit={handleCreateTask}>
                <input className={styles.simInput} placeholder="Tiêu đề công việc *" value={cTitle} onChange={(e) => setCTitle(e.target.value)} required />
                <MentionSuggestBar
                  text={cDesc}
                  candidates={baseMentionCandidates}
                  onPick={(next, cand) => {
                    setCDesc(next);
                    setCDescMentions((p) => [...p, cand]);
                  }}
                />
                <div style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
                  <textarea className={styles.simInput} rows={3} placeholder="Mô tả chi tiết (gõ @ để tag thành viên)..." value={cDesc} onChange={(e) => setCDesc(e.target.value)} />
                  <button
                    type="button"
                    className={styles.iconCircleBtn}
                    onClick={() => setCDesc((p) => (p && !/\s$/.test(p) ? `${p} @` : `${p}@`))}
                    title="Tag thành viên trong mô tả"
                  >
                    <AtSign size={14} />
                  </button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <select className={styles.simInput} value={cType} onChange={(e) => setCType(e.target.value)}>
                    <option value="KPI">KPI</option>
                    <option value="Administrative">Hành chính</option>
                    <option value="Personal">Cá nhân</option>
                  </select>
                  <select className={styles.simInput} value={cPrio} onChange={(e) => setCPrio(e.target.value)}>
                    <option value="Low">Ưu tiên Thấp</option>
                    <option value="Medium">Trung bình</option>
                    <option value="High">Ưu tiên Cao</option>
                  </select>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <input className={styles.simInput} type="number" step="0.5" placeholder="Giờ ước tính" value={cHours} onChange={(e) => setCHours(e.target.value)} />
                  <select className={styles.simInput} value={cBoardId} onChange={(e) => setCBoardId(e.target.value)}>
                    <option value="">-- Bảng dự án --</option>
                    {boards.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
                <input type="datetime-local" className={styles.simInput} value={cDueDate} onChange={(e) => setCDueDate(e.target.value)} />
                <div style={{ fontSize: 11, color: "#94a3b8" }}>Giao cho nhân sự ({cAssignees.length}):</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                  {members.slice(0, 12).map((m) => {
                    const checked = cAssignees.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={`${styles.stagePill} ${checked ? styles.stagePillActive : ""}`}
                        onClick={() => setCAssignees((prev) => (checked ? prev.filter((x) => x !== m.id) : [...prev, m.id]))}
                      >
                        {m.name || m.email}
                      </button>
                    );
                  })}
                </div>
                <div style={{ fontSize: 11, color: "#94a3b8" }}>Hoặc giao đơn vị ({cOrgIds.length}):</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                  {orgs.slice(0, 10).map((o) => {
                    const checked = cOrgIds.includes(o.id);
                    return (
                      <button
                        key={o.id}
                        type="button"
                        className={`${styles.stagePill} ${checked ? styles.stagePillActive : ""}`}
                        onClick={() => setCOrgIds((prev) => (checked ? prev.filter((x) => x !== o.id) : [...prev, o.id]))}
                      >
                        {o.name}
                      </button>
                    );
                  })}
                </div>
                <button type="submit" className={`${styles.iconBtn} ${styles.iconBtnPrimary}`} style={{ justifyContent: "center", minHeight: 44 }}>
                  Tạo công việc
                </button>
              </form>
            )}

            {sheet === "boards" && (
              <div className={styles.scrollBody} style={{ paddingBottom: 20 }}>
                <button
                  type="button"
                  className={styles.iconBtn}
                  style={{ minHeight: 42, justifyContent: "space-between", borderColor: selectedBoardId === "ALL" ? "#f97316" : undefined }}
                  onClick={() => {
                    setSelectedBoardId("ALL");
                    setSheet(null);
                  }}
                >
                  <span>Tất cả dự án</span>
                  <span>{tasks.length}</span>
                </button>
                {boards.map((b) => (
                  <div key={b.id} className={styles.card} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <button
                      type="button"
                      style={{ flex: 1, textAlign: "left", background: "none", border: "none", color: "#fff", cursor: "pointer", padding: 0 }}
                      onClick={() => {
                        setSelectedBoardId(b.id);
                        setSheet(null);
                      }}
                    >
                      <strong style={{ fontSize: 13 }}>{b.name}</strong>
                      <div style={{ fontSize: 11, color: "#94a3b8" }}>{b._count?.tasks ?? 0} công việc</div>
                    </button>
                    {!b.isDefault && (
                      <button
                        type="button"
                        className={styles.iconBtn}
                        style={{ color: "#f87171" }}
                        onClick={async () => {
                          await simRequest(`/api/boards/${b.id}`, { method: "DELETE", token, onTrace });
                          await loadAll();
                        }}
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                ))}
                <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                  <input className={styles.simInput} placeholder="Tạo bảng mới..." value={newBoardName} onChange={(e) => setNewBoardName(e.target.value)} />
                  <button
                    type="button"
                    className={`${styles.iconBtn} ${styles.iconBtnPrimary}`}
                    onClick={async () => {
                      if (!newBoardName.trim()) return;
                      await simRequest("/api/boards", { method: "POST", token, body: { name: newBoardName.trim(), color: "#f97316" }, onTrace });
                      setNewBoardName("");
                      await loadAll();
                    }}
                  >
                    Tạo
                  </button>
                </div>
              </div>
            )}

            {sheet === "ai" && (
              <form className={styles.scrollBody} style={{ paddingBottom: 20 }} onSubmit={handleAiIngest}>
                <div style={{ fontSize: 12, color: "#94a3b8" }}>
                  Dán nhanh tin nhắn, chỉ đạo hoặc biên bản họp để tự động tạo công việc.
                </div>
                <textarea className={styles.simInput} rows={5} placeholder="Ví dụ: Giao Minh hoàn thành báo cáo trước thứ 6..." value={aiText} onChange={(e) => setAiText(e.target.value)} />
                {aiMessage && <div style={{ fontSize: 12, color: "#34d399" }}>{aiMessage}</div>}
                <button type="submit" className={`${styles.iconBtn} ${styles.iconBtnPrimary}`} style={{ justifyContent: "center", minHeight: 44 }}>
                  Phân tích & Tạo việc
                </button>
              </form>
            )}

            {sheet === "focus" && (
              <div className={styles.scrollBody} style={{ alignItems: "center", textAlign: "center", paddingBottom: 20 }}>
                <select className={styles.simInput} value={focusTaskId} onChange={(e) => setFocusTaskId(e.target.value)}>
                  <option value="">-- Chọn việc đang làm --</option>
                  {tasks.filter((t) => t.status !== "Done").map((t) => (
                    <option key={t.id} value={t.id}>{t.title}</option>
                  ))}
                </select>
                <div style={{ fontSize: 44, fontWeight: 900, color: "#38bdf8", margin: "14px 0" }}>
                  {String(Math.floor(focusSeconds / 60)).padStart(2, "0")}:{String(focusSeconds % 60).padStart(2, "0")}
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" className={`${styles.iconBtn} ${styles.iconBtnPrimary}`} style={{ minHeight: 42, padding: "0 18px" }} onClick={() => setFocusRunning((r) => !r)}>
                    {focusRunning ? "Tạm dừng" : "Bắt đầu 25p"}
                  </button>
                  <button type="button" className={styles.iconBtn} style={{ minHeight: 42 }} onClick={() => { setFocusRunning(false); setFocusSeconds(25 * 60); }}>
                    Đặt lại
                  </button>
                </div>
              </div>
            )}

            {sheet === "trash" && (
              <div className={styles.scrollBody} style={{ paddingBottom: 20 }}>
                {trashItems.length === 0 ? (
                  <div style={{ textAlign: "center", padding: 24, color: "#94a3b8", fontSize: 12 }}>Thùng rác trống.</div>
                ) : (
                  trashItems.map((item) => (
                    <div key={item.id} className={styles.card}>
                      <strong style={{ fontSize: 13 }}>{item.title}</strong>
                      <div style={{ display: "flex", gap: 8 }}>
                        <button
                          type="button"
                          className={styles.iconBtn}
                          style={{ color: "#34d399" }}
                          onClick={async () => {
                            await simRequest(`/api/trash/${item.id}/restore`, { method: "POST", token, onTrace });
                            await openTrash();
                            await loadAll();
                          }}
                        >
                          Khôi phục
                        </button>
                        <button
                          type="button"
                          className={styles.iconBtn}
                          style={{ color: "#f87171" }}
                          onClick={async () => {
                            await simRequest(`/api/trash/${item.id}`, { method: "DELETE", token, onTrace });
                            await openTrash();
                          }}
                        >
                          Xóa vĩnh viễn
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

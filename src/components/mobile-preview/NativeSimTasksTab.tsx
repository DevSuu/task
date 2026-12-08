"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { fmtDate, fmtDateTime, isPrivilegedRole, simRequest, simUploadMultipart } from "./api";
import styles from "./iphone-simulator.module.css";
import { SimApiTraceItem, SimBoard, SimOrgUnit, SimSimpleUser, SimTask, SimTrashTask, SimUser } from "./types";

const STAGES: { key: string; label: string; color: string }[] = [
  { key: "Pending", label: "Cần làm", color: "#38bdf8" },
  { key: "In Progress", label: "Đang làm", color: "#fbbf24" },
  { key: "Review", label: "Chờ duyệt", color: "#f97316" },
  { key: "External Review", label: "Đối tác", color: "#a855f7" },
  { key: "Done", label: "Hoàn thành", color: "#34d399" },
];

function priorityColor(p: string): string {
  const upper = p.toUpperCase();
  if (upper === "URGENT") return "#f87171";
  if (upper === "HIGH") return "#f97316";
  if (upper === "MEDIUM") return "#fbbf24";
  return "#38bdf8";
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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<"list" | "kanban">("list");
  const [selectedStage, setSelectedStage] = useState<string>("ALL");
  const [selectedBoardId, setSelectedBoardId] = useState<string>("ALL");
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState("");

  // Push Detail
  const [detailTask, setDetailTask] = useState<SimTask | null>(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [subtaskDraft, setSubtaskDraft] = useState("");
  const [extReason, setExtReason] = useState("");
  const [extDate, setExtDate] = useState("");
  const [showExtForm, setShowExtForm] = useState(false);

  // Sheets
  const [sheet, setSheet] = useState<null | "create" | "boards" | "ai" | "focus" | "trash">(null);
  const [cTitle, setCTitle] = useState("");
  const [cDesc, setCDesc] = useState("");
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

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [taskList, boardList, dir] = await Promise.all([
        simRequest<SimTask[]>(`/api/tasks?context=board&archived=${showArchived ? "true" : "false"}`, { token, onTrace }),
        simRequest<SimBoard[]>("/api/boards", { token, onTrace }),
        simRequest<{ members: SimSimpleUser[]; orgs: SimOrgUnit[] }>("/api/directory", { token, onTrace }),
      ]);
      setTasks(Array.isArray(taskList) ? taskList : []);
      setBoards(Array.isArray(boardList) ? boardList : []);
      setMembers(dir.members || []);
      setOrgs(dir.orgs || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi tải công việc");
    } finally {
      setLoading(false);
    }
  }, [token, showArchived, onTrace]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!focusRunning || focusSeconds <= 0) return;
    const t = setInterval(() => setFocusSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [focusRunning, focusSeconds]);

  const stageCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: tasks.length };
    for (const s of STAGES) counts[s.key] = 0;
    for (const t of tasks) {
      counts[t.status] = (counts[t.status] || 0) + 1;
    }
    return counts;
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    return tasks.filter((t) => {
      if (viewMode === "list" && selectedStage !== "ALL" && t.status !== selectedStage) return false;
      if (selectedBoardId !== "ALL" && !(t.boards || []).some((b) => b.id === selectedBoardId)) return false;
      if (onlyOverdue && (!t.dueDate || new Date(t.dueDate).getTime() >= now || t.status === "Done")) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.description || "").toLowerCase().includes(q) ||
        (t.assignee?.name || "").toLowerCase().includes(q)
      );
    });
  }, [tasks, viewMode, selectedStage, selectedBoardId, onlyOverdue, search]);

  const openTaskDetail = async (id: string) => {
    try {
      const [full, subtasks, comments, attachments] = await Promise.all([
        simRequest<SimTask>(`/api/tasks/${id}?context=board`, { token, onTrace }),
        simRequest<SimTask["subtasks"]>(`/api/tasks/${id}/subtasks?context=board`, { token, onTrace }),
        simRequest<SimTask["comments"]>(`/api/tasks/${id}/comments?context=board`, { token, onTrace }),
        simRequest<SimTask["attachments"]>(`/api/tasks/${id}/attachments?context=board`, { token, onTrace }),
      ]);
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

  const patchTask = async (id: string, body: Record<string, unknown>) => {
    await simRequest(`/api/tasks/${id}?context=board`, { method: "PATCH", token, body, onTrace });
    await openTaskDetail(id);
    await loadAll();
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cTitle.trim()) return;
    await simRequest("/api/tasks", {
      method: "POST",
      token,
      body: {
        title: cTitle.trim(),
        description: cDesc.trim() || undefined,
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
        boardId: selectedBoardId !== "ALL" ? selectedBoardId : undefined,
      },
      onTrace,
    });
    setAiMessage(res.task?.title ? `Đã bóc tách công việc: ${res.task.title}` : "Đã bóc tách công việc từ văn bản.");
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
      {/* Nav Header */}
      <div className={styles.navHeader}>
        <h3 className={styles.navTitle}>Công việc</h3>
        <div style={{ display: "flex", gap: 5 }}>
          <button
            type="button"
            className={styles.iconBtn}
            onClick={() => setViewMode(viewMode === "list" ? "kanban" : "list")}
            title="Chuyển List / Kanban"
          >
            {viewMode === "list" ? "Kanban" : "List"}
          </button>
          <button type="button" className={styles.iconBtn} onClick={() => setSheet("boards")}>
            Bảng
          </button>
          <button type="button" className={styles.iconBtn} onClick={() => setSheet("ai")}>
            AI
          </button>
          <button type="button" className={styles.iconBtn} onClick={() => setSheet("focus")}>
            Focus
          </button>
          <button type="button" className={styles.iconBtn} onClick={openTrash}>
            Rác
          </button>
          <button
            type="button"
            className={`${styles.iconBtn} ${styles.iconBtnPrimary}`}
            onClick={() => setSheet("create")}
          >
            + Tạo
          </button>
        </div>
      </div>

      {/* Fixed Non-Collapsing 5 Kanban Status Stages Bar */}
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
            onClick={() => {
              setSelectedStage(st.key);
              setViewMode("list");
            }}
          >
            <span style={{ width: 7, height: 7, borderRadius: 99, background: st.color }} />
            {st.label} ({stageCounts[st.key] || 0})
          </button>
        ))}
      </div>

      {/* Secondary Filters: Board, Overdue, Archive */}
      <div className={styles.chipRow}>
        <button
          type="button"
          className={`${styles.stagePill} ${selectedBoardId === "ALL" ? styles.stagePillActive : ""}`}
          onClick={() => setSelectedBoardId("ALL")}
        >
          Mọi bảng
        </button>
        {boards.map((b) => (
          <button
            key={b.id}
            type="button"
            className={`${styles.stagePill} ${selectedBoardId === b.id ? styles.stagePillActive : ""}`}
            onClick={() => setSelectedBoardId(b.id)}
          >
            {b.name}
          </button>
        ))}
        <button
          type="button"
          className={`${styles.stagePill} ${onlyOverdue ? styles.stagePillActive : ""}`}
          onClick={() => setOnlyOverdue((v) => !v)}
        >
          Quá hạn
        </button>
        <button
          type="button"
          className={`${styles.stagePill} ${showArchived ? styles.stagePillActive : ""}`}
          onClick={() => setShowArchived((v) => !v)}
        >
          {showArchived ? "Đang lưu trữ" : "Lưu trữ"}
        </button>
      </div>

      {/* Search */}
      <div className={styles.searchBar}>
        <input
          className={styles.simInput}
          placeholder="Tìm tiêu đề, mô tả, người làm..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {error && (
        <div style={{ padding: "4px 12px", fontSize: 11, color: "#f87171" }}>{error}</div>
      )}

      {/* Content */}
      {loading && tasks.length === 0 ? (
        <div className={styles.scrollBody} style={{ justifyContent: "center", alignItems: "center", color: "#94a3b8", fontSize: 13 }}>
          Đang tải dữ liệu native từ /api/tasks...
        </div>
      ) : viewMode === "kanban" ? (
        <div className={styles.kanbanRow}>
          {STAGES.map((st) => {
            const colTasks = filteredTasks.filter((t) => t.status === st.key);
            return (
              <div key={st.key} className={styles.kanbanCol}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, fontWeight: 800, color: st.color }}>
                  <span>{st.label}</span>
                  <span>{colTasks.length}</span>
                </div>
                {colTasks.map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    className={`${styles.card} ${styles.cardInteractive}`}
                    onClick={() => void openTaskDetail(task.id)}
                  >
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#fff" }}>{task.title}</div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "#94a3b8" }}>
                      <span style={{ color: priorityColor(task.priority), fontWeight: 700 }}>{task.priority}</span>
                      <span>{fmtDate(task.dueDate)}</span>
                    </div>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      ) : (
        <div className={styles.scrollBody}>
          {filteredTasks.length === 0 ? (
            <div style={{ textAlign: "center", padding: "36px 16px", color: "#94a3b8", fontSize: 12 }}>
              Không có công việc nào khớp bộ lọc hiện tại.
            </div>
          ) : (
            filteredTasks.map((task) => {
              const stageMeta = STAGES.find((s) => s.key === task.status) || STAGES[0];
              return (
                <button
                  key={task.id}
                  type="button"
                  className={`${styles.card} ${styles.cardInteractive}`}
                  onClick={() => void openTaskDetail(task.id)}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "flex-start" }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#ffffff", lineHeight: 1.35 }}>{task.title}</div>
                    <span className={styles.pill} style={{ background: `${stageMeta.color}25`, color: stageMeta.color }}>
                      {stageMeta.label}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "#94a3b8" }}>
                    <span>{task.assignee?.name || task.assignees?.[0]?.name || "Chưa giao"}</span>
                    <span>
                      <strong style={{ color: priorityColor(task.priority) }}>{task.priority}</strong> • {fmtDate(task.dueDate)}
                    </span>
                  </div>
                  {(task.boards || [])[0] && (
                    <div style={{ fontSize: 10, color: "#38bdf8" }}>Bảng: {task.boards![0].name}</div>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}

      {/* Pushed Native TaskDetailView */}
      {detailTask && (
        <div className={styles.pushScreen}>
          <div className={styles.navHeader}>
            <button type="button" className={styles.iconBtn} onClick={() => setDetailTask(null)}>
              ‹ Quay lại
            </button>
            <strong style={{ fontSize: 13 }}>Chi tiết Công việc</strong>
            <button
              type="button"
              className={styles.iconBtn}
              style={{ color: "#f87171" }}
              onClick={async () => {
                await simRequest(`/api/tasks/${detailTask.id}`, { method: "DELETE", token, onTrace });
                setDetailTask(null);
                await loadAll();
              }}
            >
              Xóa
            </button>
          </div>
          <div className={styles.scrollBody}>
            <div className={styles.card}>
              <div style={{ fontSize: 15, fontWeight: 800 }}>{detailTask.title}</div>
              {detailTask.description && (
                <div style={{ fontSize: 12, color: "#cbd5e1", lineHeight: 1.4 }}>{detailTask.description}</div>
              )}
              <div style={{ fontSize: 11, color: "#94a3b8" }}>
                Hạn: {fmtDateTime(detailTask.dueDate)} • Ước tính: {detailTask.estimatedHours || 0}h • Thực tế:{" "}
                {(detailTask.loggedHours || 0).toFixed(1)}h
              </div>

              {/* Stage Quick Switch */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 4 }}>
                {STAGES.map((st) => (
                  <button
                    key={st.key}
                    type="button"
                    className={`${styles.stagePill} ${detailTask.status === st.key ? styles.stagePillActive : ""}`}
                    onClick={() => void patchTask(detailTask.id, { status: st.key })}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              {/* QA Approval */}
              {isPrivilegedRole(currentUser) && (detailTask.status === "Review" || detailTask.status === "External Review") && (
                <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    style={{ background: "rgba(52,211,153,0.2)", color: "#34d399" }}
                    onClick={() => void patchTask(detailTask.id, { status: "Done" })}
                  >
                    ✓ Duyệt hoàn thành
                  </button>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    style={{ background: "rgba(248,113,113,0.2)", color: "#f87171" }}
                    onClick={() => void patchTask(detailTask.id, { status: "In Progress" })}
                  >
                    ✕ Trả về sửa
                  </button>
                </div>
              )}

              {/* Timer + Archive + Extension */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={async () => {
                    await simRequest(`/api/tasks/${detailTask.id}/timer?context=board`, {
                      method: "POST",
                      token,
                      onTrace,
                    });
                    await openTaskDetail(detailTask.id);
                    await loadAll();
                  }}
                >
                  {detailTask.isTimerRunning ? "⏹ Dừng đếm giờ" : "▶ Bắt đầu đếm giờ"}
                </button>
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={() =>
                    void patchTask(detailTask.id, {
                      isArchived: !detailTask.isArchived,
                    })
                  }
                >
                  {detailTask.isArchived ? "Khôi phục lưu trữ" : "Lưu trữ"}
                </button>
                <button type="button" className={styles.iconBtn} onClick={() => setShowExtForm((v) => !v)}>
                  Xin gia hạn
                </button>
              </div>

              {detailTask.pendingDueDate && (
                <div style={{ marginTop: 6, fontSize: 11, color: "#fbbf24" }}>
                  Đang xin gia hạn tới: {fmtDateTime(detailTask.pendingDueDate)}
                  {isPrivilegedRole(currentUser) && (
                    <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        style={{ color: "#34d399" }}
                        onClick={() => void patchTask(detailTask.id, { approveExtension: true })}
                      >
                        ✓ Duyệt gia hạn
                      </button>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        style={{ color: "#f87171" }}
                        onClick={() => void patchTask(detailTask.id, { rejectExtension: true })}
                      >
                        ✕ Từ chối gia hạn
                      </button>
                    </div>
                  )}
                </div>
              )}

              {showExtForm && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
                  <input
                    type="datetime-local"
                    className={styles.simInput}
                    value={extDate}
                    onChange={(e) => setExtDate(e.target.value)}
                  />
                  <input
                    className={styles.simInput}
                    placeholder="Lý do xin gia hạn (tùy chọn)..."
                    value={extReason}
                    onChange={(e) => setExtReason(e.target.value)}
                  />
                  <button
                    type="button"
                    className={`${styles.iconBtn} ${styles.iconBtnPrimary}`}
                    onClick={async () => {
                      if (!extDate) return;
                      await patchTask(detailTask.id, {
                        pendingDueDate: new Date(extDate).toISOString(),
                      });
                      setShowExtForm(false);
                    }}
                  >
                    Gửi yêu cầu gia hạn
                  </button>
                </div>
              )}
            </div>

            {/* Subtasks */}
            <div className={styles.card}>
              <strong style={{ fontSize: 12 }}>Việc con ({detailTask.subtasks?.length || 0})</strong>
              {(detailTask.subtasks || []).map((sub) => (
                <label key={sub.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                  <input
                    type="checkbox"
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
                    {sub.title}
                  </span>
                </label>
              ))}
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  className={styles.simInput}
                  placeholder="Thêm việc con..."
                  value={subtaskDraft}
                  onChange={(e) => setSubtaskDraft(e.target.value)}
                />
                <button
                  type="button"
                  className={`${styles.iconBtn} ${styles.iconBtnPrimary}`}
                  onClick={async () => {
                    if (!subtaskDraft.trim()) return;
                    await simRequest(`/api/tasks/${detailTask.id}/subtasks?context=board`, {
                      method: "POST",
                      token,
                      body: { title: subtaskDraft.trim() },
                      onTrace,
                    });
                    setSubtaskDraft("");
                    await openTaskDetail(detailTask.id);
                  }}
                >
                  Thêm
                </button>
              </div>
            </div>

            {/* Attachments */}
            <div className={styles.card}>
              <strong style={{ fontSize: 12 }}>Tệp đính kèm ({detailTask.attachments?.length || 0})</strong>
              {(detailTask.attachments || []).map((att) => (
                <div key={att.id} style={{ fontSize: 11, color: "#38bdf8" }}>
                  📎 {att.fileName}
                </div>
              ))}
              <input
                type="file"
                style={{ fontSize: 11, color: "#94a3b8" }}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const fd = new FormData();
                  fd.append("file", file);
                  await simUploadMultipart(`/api/tasks/${detailTask.id}/attachments?context=board`, fd, token, onTrace);
                  await openTaskDetail(detailTask.id);
                }}
              />
            </div>

            {/* Comments */}
            <div className={styles.card}>
              <strong style={{ fontSize: 12 }}>Bình luận ({detailTask.comments?.length || 0})</strong>
              {(detailTask.comments || []).map((c) => (
                <div key={c.id} style={{ fontSize: 11, padding: "4px 0", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                  <strong style={{ color: "#38bdf8" }}>{c.user?.name || "Thành viên"}:</strong> {c.content}
                </div>
              ))}
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  className={styles.simInput}
                  placeholder="Viết bình luận..."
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
                      body: { content: commentDraft.trim() },
                      onTrace,
                    });
                    setCommentDraft("");
                    await openTaskDetail(detailTask.id);
                  }}
                >
                  Gửi
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sheets */}
      {sheet && (
        <div className={styles.sheetOverlay} onClick={() => setSheet(null)}>
          <div className={styles.sheetPanel} onClick={(e) => e.stopPropagation()}>
            <div className={styles.navHeader}>
              <strong style={{ fontSize: 14 }}>
                {sheet === "create" && "Tạo công việc mới"}
                {sheet === "boards" && "Quản lý Bảng (Boards)"}
                {sheet === "ai" && "AI Auto-Log (Giao việc từ văn bản)"}
                {sheet === "focus" && "Chế độ Tập trung (Pomodoro)"}
                {sheet === "trash" && "Thùng rác công việc"}
              </strong>
              <button type="button" className={styles.iconBtn} onClick={() => setSheet(null)}>
                Đóng
              </button>
            </div>

            {sheet === "create" && (
              <form className={styles.scrollBody} onSubmit={handleCreateTask}>
                <input className={styles.simInput} placeholder="Tiêu đề công việc *" value={cTitle} onChange={(e) => setCTitle(e.target.value)} required />
                <textarea className={styles.simInput} rows={3} placeholder="Mô tả chi tiết..." value={cDesc} onChange={(e) => setCDesc(e.target.value)} />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <select className={styles.simInput} value={cType} onChange={(e) => setCType(e.target.value)}>
                    <option value="KPI">KPI</option>
                    <option value="Administrative">Hành chính</option>
                    <option value="Personal">Cá nhân</option>
                  </select>
                  <select className={styles.simInput} value={cPrio} onChange={(e) => setCPrio(e.target.value)}>
                    <option value="Low">Thấp</option>
                    <option value="Medium">Trung bình</option>
                    <option value="High">Cao</option>
                  </select>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <input className={styles.simInput} type="number" step="0.5" placeholder="Giờ ước tính" value={cHours} onChange={(e) => setCHours(e.target.value)} />
                  <select className={styles.simInput} value={cBoardId} onChange={(e) => setCBoardId(e.target.value)}>
                    <option value="">-- Bảng --</option>
                    {boards.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
                <input type="datetime-local" className={styles.simInput} value={cDueDate} onChange={(e) => setCDueDate(e.target.value)} />
                <div style={{ fontSize: 11, color: "#94a3b8" }}>Giao cho nhân sự ({cAssignees.length}):</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                  {members.slice(0, 12).map((m) => {
                    const checked = cAssignees.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={`${styles.stagePill} ${checked ? styles.stagePillActive : ""}`}
                        onClick={() =>
                          setCAssignees((prev) => (checked ? prev.filter((x) => x !== m.id) : [...prev, m.id]))
                        }
                      >
                        {m.name || m.email}
                      </button>
                    );
                  })}
                </div>
                <div style={{ fontSize: 11, color: "#94a3b8" }}>Hoặc giao đơn vị ({cOrgIds.length}):</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                  {orgs.slice(0, 10).map((o) => {
                    const checked = cOrgIds.includes(o.id);
                    return (
                      <button
                        key={o.id}
                        type="button"
                        className={`${styles.stagePill} ${checked ? styles.stagePillActive : ""}`}
                        onClick={() =>
                          setCOrgIds((prev) => (checked ? prev.filter((x) => x !== o.id) : [...prev, o.id]))
                        }
                      >
                        {o.name}
                      </button>
                    );
                  })}
                </div>
                <button type="submit" className={`${styles.iconBtn} ${styles.iconBtnPrimary}`} style={{ justifyContent: "center", padding: 10 }}>
                  Tạo công việc
                </button>
              </form>
            )}

            {sheet === "boards" && (
              <div className={styles.scrollBody}>
                <div style={{ display: "flex", gap: 6 }}>
                  <input className={styles.simInput} placeholder="Tên bảng mới..." value={newBoardName} onChange={(e) => setNewBoardName(e.target.value)} />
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
                {boards.map((b) => (
                  <div key={b.id} className={styles.card} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <strong style={{ fontSize: 13 }}>{b.name}</strong>
                      <div style={{ fontSize: 11, color: "#94a3b8" }}>{b._count?.tasks ?? 0} công việc</div>
                    </div>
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
              </div>
            )}

            {sheet === "ai" && (
              <form className={styles.scrollBody} onSubmit={handleAiIngest}>
                <div style={{ fontSize: 12, color: "#94a3b8" }}>
                  Dán nội dung tin nhắn, chỉ đạo hoặc ghi chú họp để AI tự động tách thành công việc.
                </div>
                <textarea className={styles.simInput} rows={5} placeholder="Ví dụ: Giao Minh hoàn thành báo cáo kiểm định trước thứ 6 tuần này..." value={aiText} onChange={(e) => setAiText(e.target.value)} />
                {aiMessage && <div style={{ fontSize: 12, color: "#34d399" }}>{aiMessage}</div>}
                <button type="submit" className={`${styles.iconBtn} ${styles.iconBtnPrimary}`} style={{ justifyContent: "center", padding: 10 }}>
                  Phân tích & Tạo việc tự động
                </button>
              </form>
            )}

            {sheet === "focus" && (
              <div className={styles.scrollBody} style={{ alignItems: "center", textAlign: "center" }}>
                <select className={styles.simInput} value={focusTaskId} onChange={(e) => setFocusTaskId(e.target.value)}>
                  <option value="">-- Chọn việc đang làm --</option>
                  {tasks.filter((t) => t.status !== "Done").map((t) => (
                    <option key={t.id} value={t.id}>{t.title}</option>
                  ))}
                </select>
                <div style={{ fontSize: 42, fontWeight: 900, color: "#38bdf8", margin: "14px 0" }}>
                  {String(Math.floor(focusSeconds / 60)).padStart(2, "0")}:{String(focusSeconds % 60).padStart(2, "0")}
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" className={`${styles.iconBtn} ${styles.iconBtnPrimary}`} onClick={() => setFocusRunning((r) => !r)}>
                    {focusRunning ? "Tạm dừng" : "Bắt đầu 25p"}
                  </button>
                  <button type="button" className={styles.iconBtn} onClick={() => { setFocusRunning(false); setFocusSeconds(25 * 60); }}>
                    Đặt lại
                  </button>
                </div>
              </div>
            )}

            {sheet === "trash" && (
              <div className={styles.scrollBody}>
                {trashItems.length === 0 ? (
                  <div style={{ textAlign: "center", padding: 20, color: "#94a3b8", fontSize: 12 }}>Thùng rác trống.</div>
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

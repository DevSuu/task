"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  Circle,
  Lock,
  MessageSquare,
  Plus,
  Search,
  Send,
  Trash2,
} from "lucide-react";
import styles from "./iphone-simulator.module.css";
import { formatShortDateTime, mobileRequest, type ApiTrace } from "./api";
import type { DirectoryMember, SubtaskItem, TaskCommentItem, TaskItem } from "./types";

interface Props {
  token: string;
  onTrace: (trace: ApiTrace) => void;
  onUnauthorized: () => void;
  onToast: (msg: string, tone?: "success" | "error") => void;
}

const STATUS_BADGE: Record<string, { label: string; bg: string; color: string }> = {
  Todo: { label: "Cần làm", bg: "rgba(56, 189, 248, 0.16)", color: "#38BDF8" },
  InProgress: { label: "Đang làm", bg: "rgba(251, 191, 36, 0.16)", color: "#FBBF24" },
  "In Progress": { label: "Đang làm", bg: "rgba(251, 191, 36, 0.16)", color: "#FBBF24" },
  Done: { label: "Hoàn thành", bg: "rgba(52, 211, 153, 0.16)", color: "#34D399" },
};

const PRIORITY_COLORS: Record<string, string> = {
  Urgent: "#F87171",
  High: "#F97316",
  Medium: "#FBBF24",
  Low: "#38BDF8",
};

function normalizeStatus(status: string): "Todo" | "InProgress" | "Done" {
  const s = status.toLowerCase();
  if (s.includes("done")) return "Done";
  if (s.includes("progress")) return "InProgress";
  return "Todo";
}

export function SimTasksTab({ token, onTrace, onUnauthorized, onToast }: Props) {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [members, setMembers] = useState<DirectoryMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"ALL" | "Todo" | "InProgress" | "Done">("ALL");

  const [selectedTask, setSelectedTask] = useState<TaskItem | null>(null);
  const [subtasks, setSubtasks] = useState<SubtaskItem[]>([]);
  const [comments, setComments] = useState<TaskCommentItem[]>([]);
  const [newSubtask, setNewSubtask] = useState("");
  const [newComment, setNewComment] = useState("");

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState("Medium");
  const [dueDate, setDueDate] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [selectedAssignees, setSelectedAssignees] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const data = await mobileRequest<TaskItem[]>("/api/tasks?context=board", {
        token,
        onTrace,
        onUnauthorized,
      });
      setTasks(Array.isArray(data) ? data : []);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Không tải được công việc", "error");
    } finally {
      setLoading(false);
    }
  }, [token, onTrace, onUnauthorized, onToast]);

  const loadDirectory = useCallback(async () => {
    try {
      const data = await mobileRequest<{ members?: DirectoryMember[] }>("/api/directory", {
        token,
        onTrace,
        onUnauthorized,
      });
      setMembers(Array.isArray(data.members) ? data.members : []);
    } catch {
      // Optional directory list
    }
  }, [token, onTrace, onUnauthorized]);

  useEffect(() => {
    void loadTasks();
    void loadDirectory();
  }, [loadTasks, loadDirectory]);

  const openTaskDetail = async (task: TaskItem) => {
    setSelectedTask(task);
    try {
      const [subs, comms] = await Promise.all([
        mobileRequest<SubtaskItem[]>(`/api/tasks/${task.id}/subtasks?context=board`, {
          token,
          onTrace,
          onUnauthorized,
        }),
        mobileRequest<TaskCommentItem[]>(`/api/tasks/${task.id}/comments?context=board`, {
          token,
          onTrace,
          onUnauthorized,
        }),
      ]);
      setSubtasks(Array.isArray(subs) ? subs : []);
      setComments(Array.isArray(comms) ? comms : []);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Lỗi tải chi tiết công việc", "error");
    }
  };

  const handleStatusChange = async (task: TaskItem, nextStatus: "Todo" | "InProgress" | "Done") => {
    try {
      const updated = await mobileRequest<TaskItem>(`/api/tasks/${task.id}?context=board`, {
        method: "PATCH",
        token,
        body: { status: nextStatus },
        onTrace,
        onUnauthorized,
      });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: updated.status ?? nextStatus } : t)));
      setSelectedTask((prev) => (prev ? { ...prev, status: updated.status ?? nextStatus } : prev));
      onToast("Đã cập nhật trạng thái", "success");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Lỗi cập nhật trạng thái", "error");
    }
  };

  const handleAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask || !newSubtask.trim()) return;
    try {
      const created = await mobileRequest<SubtaskItem>(
        `/api/tasks/${selectedTask.id}/subtasks?context=board`,
        {
          method: "POST",
          token,
          body: { title: newSubtask.trim() },
          onTrace,
          onUnauthorized,
        },
      );
      setSubtasks((prev) => [...prev, created]);
      setNewSubtask("");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Lỗi thêm việc con", "error");
    }
  };

  const handleToggleSubtask = async (sub: SubtaskItem) => {
    try {
      const updated = await mobileRequest<SubtaskItem>(
        `/api/tasks/subtasks/${sub.id}?context=board`,
        {
          method: "PATCH",
          token,
          body: { isCompleted: !sub.isCompleted },
          onTrace,
          onUnauthorized,
        },
      );
      setSubtasks((prev) => prev.map((s) => (s.id === sub.id ? updated : s)));
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Lỗi cập nhật việc con", "error");
    }
  };

  const handleDeleteSubtask = async (subId: string) => {
    try {
      await mobileRequest(`/api/tasks/subtasks/${subId}?context=board`, {
        method: "DELETE",
        token,
        onTrace,
        onUnauthorized,
      });
      setSubtasks((prev) => prev.filter((s) => s.id !== subId));
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Lỗi xóa việc con", "error");
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask || !newComment.trim()) return;
    try {
      const created = await mobileRequest<TaskCommentItem>(
        `/api/tasks/${selectedTask.id}/comments?context=board`,
        {
          method: "POST",
          token,
          body: { content: newComment.trim() },
          onTrace,
          onUnauthorized,
        },
      );
      setComments((prev) => [...prev, created]);
      setNewComment("");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Lỗi gửi bình luận", "error");
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      await mobileRequest("/api/tasks", {
        method: "POST",
        token,
        body: {
          title: title.trim(),
          description: description.trim() || undefined,
          status: "Todo",
          taskType: "Normal",
          priority,
          dueDate: dueDate ? new Date(dueDate).toISOString() : undefined,
          isPrivate,
          assigneeIds: selectedAssignees,
        },
        onTrace,
        onUnauthorized,
      });
      setShowCreate(false);
      setTitle("");
      setDescription("");
      setDueDate("");
      setSelectedAssignees([]);
      onToast("Đã tạo công việc mới", "success");
      await loadTasks();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Không tạo được công việc", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      const norm = normalizeStatus(t.status);
      if (filter !== "ALL" && norm !== filter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          t.title.toLowerCase().includes(q) ||
          (t.description || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [tasks, filter, search]);

  if (selectedTask) {
    const normStatus = normalizeStatus(selectedTask.status);
    return (
      <>
        <div className={styles.navHeader}>
          <button
            type="button"
            className={styles.navBackBtn}
            onClick={() => setSelectedTask(null)}
          >
            <ChevronLeft size={18} />
            Công việc
          </button>
          <span style={{ fontSize: 13, fontWeight: 700, color: "#94a3b8" }}>Chi tiết</span>
        </div>

        <div className={styles.viewport}>
          <div className={styles.card}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
              <span
                className={styles.pill}
                style={{
                  background: "rgba(249, 115, 22, 0.16)",
                  color: PRIORITY_COLORS[selectedTask.priority || "Medium"] || "#F97316",
                }}
              >
                {selectedTask.priority || "Medium"}
              </span>
              {selectedTask.isPrivate && (
                <span className={styles.pill} style={{ background: "rgba(148,163,184,0.16)", color: "#cbd5e1" }}>
                  <Lock size={11} /> Riêng tư
                </span>
              )}
              {selectedTask.dueDate && (
                <span style={{ fontSize: 11, color: "#94a3b8", marginLeft: "auto" }}>
                  Hạn: {formatShortDateTime(selectedTask.dueDate)}
                </span>
              )}
            </div>

            <div style={{ fontSize: 17, fontWeight: 800, color: "#fff", marginBottom: 6 }}>
              {selectedTask.title}
            </div>
            {selectedTask.description && (
              <div style={{ fontSize: 13, color: "#cbd5e1", lineHeight: 1.5 }}>
                {selectedTask.description}
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6, marginTop: 12 }}>
              {(["Todo", "InProgress", "Done"] as const).map((st) => {
                const active = normStatus === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => void handleStatusChange(selectedTask, st)}
                    style={{
                      padding: "8px 6px",
                      borderRadius: 10,
                      border: active ? "1px solid #f97316" : "1px solid rgba(255,255,255,0.1)",
                      background: active ? "rgba(249,115,22,0.22)" : "#20273f",
                      color: active ? "#fb923c" : "#cbd5e1",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {STATUS_BADGE[st].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className={styles.card}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#f8fafc", marginBottom: 8 }}>
              Checklist công việc ({subtasks.filter((s) => s.isCompleted).length}/{subtasks.length})
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {subtasks.map((sub) => (
                <div
                  key={sub.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "7px 9px",
                    borderRadius: 10,
                    background: "#20273f",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => void handleToggleSubtask(sub)}
                    style={{ background: "none", border: "none", color: sub.isCompleted ? "#34D399" : "#94a3b8", cursor: "pointer", padding: 0, display: "flex" }}
                  >
                    {sub.isCompleted ? <CheckCircle2 size={17} /> : <Circle size={17} />}
                  </button>
                  <span
                    style={{
                      flex: 1,
                      fontSize: 13,
                      color: sub.isCompleted ? "#94a3b8" : "#f8fafc",
                      textDecoration: sub.isCompleted ? "line-through" : "none",
                    }}
                  >
                    {sub.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSubtask(sub.id)}
                    style={{ background: "none", border: "none", color: "#f87171", cursor: "pointer", padding: 2, display: "flex" }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
            <form onSubmit={handleAddSubtask} style={{ display: "flex", gap: 6, marginTop: 9 }}>
              <input
                className={styles.input}
                placeholder="Thêm việc con..."
                value={newSubtask}
                onChange={(e) => setNewSubtask(e.target.value)}
                style={{ padding: "8px 10px", fontSize: 13 }}
              />
              <button
                type="submit"
                className={styles.navActionBtn}
                style={{ borderRadius: 10, height: 36, padding: "0 12px" }}
              >
                <Plus size={15} />
              </button>
            </form>
          </div>

          <div className={styles.card}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#f8fafc", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
              <MessageSquare size={14} /> Bình luận ({comments.length})
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {comments.map((c) => (
                <div key={c.id} style={{ background: "#20273f", borderRadius: 10, padding: "8px 10px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#94a3b8", marginBottom: 3 }}>
                    <span style={{ fontWeight: 700, color: "#38BDF8" }}>
                      {c.author?.name || c.author?.email || "Thành viên"}
                    </span>
                    <span>{formatShortDateTime(c.createdAt)}</span>
                  </div>
                  <div style={{ fontSize: 13, color: "#f1f5f9" }}>{c.content}</div>
                </div>
              ))}
              {comments.length === 0 && (
                <div style={{ fontSize: 12, color: "#94a3b8" }}>Chưa có bình luận nào.</div>
              )}
            </div>
            <form onSubmit={handleAddComment} style={{ display: "flex", gap: 6, marginTop: 9 }}>
              <input
                className={styles.input}
                placeholder="Nhập bình luận..."
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                style={{ padding: "8px 10px", fontSize: 13 }}
              />
              <button
                type="submit"
                className={styles.navActionBtn}
                style={{ borderRadius: 10, height: 36, padding: "0 12px" }}
              >
                <Send size={14} />
              </button>
            </form>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className={styles.navHeader}>
        <div className={styles.navTitle}>Công việc</div>
        <button type="button" className={styles.navActionBtn} onClick={() => setShowCreate(true)}>
          <Plus size={15} /> Mới
        </button>
      </div>

      <div className={styles.viewport}>
        <div style={{ position: "relative" }}>
          <Search size={15} style={{ position: "absolute", left: 11, top: 12, color: "#94a3b8" }} />
          <input
            className={styles.input}
            placeholder="Tìm công việc..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ paddingLeft: 34 }}
          />
        </div>

        <div className={styles.chipRow}>
          {(
            [
              ["ALL", "Tất cả"],
              ["Todo", "Cần làm"],
              ["InProgress", "Đang làm"],
              ["Done", "Hoàn thành"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`${styles.chip} ${filter === key ? styles.chipActive : ""}`}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {loading ? (
          <div style={{ textAlign: "center", padding: 32, color: "#94a3b8", fontSize: 13 }}>
            Đang tải bảng công việc...
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className={styles.card} style={{ textAlign: "center", color: "#94a3b8", fontSize: 13 }}>
            Không có công việc phù hợp.
          </div>
        ) : (
          filteredTasks.map((task) => {
            const st = STATUS_BADGE[task.status] ?? STATUS_BADGE.Todo;
            return (
              <div
                key={task.id}
                className={styles.card}
                onClick={() => void openTaskDetail(task)}
                style={{ cursor: "pointer" }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                  <span className={styles.pill} style={{ background: st.bg, color: st.color }}>
                    {st.label}
                  </span>
                  <span
                    className={styles.pill}
                    style={{
                      background: "rgba(255,255,255,0.06)",
                      color: PRIORITY_COLORS[task.priority || "Medium"] || "#cbd5e1",
                    }}
                  >
                    {task.priority || "Medium"}
                  </span>
                  {task.isPrivate && <Lock size={12} color="#94a3b8" />}
                </div>
                <div style={{ fontSize: 14.5, fontWeight: 700, color: "#ffffff", marginBottom: 4 }}>
                  {task.title}
                </div>
                {task.description && (
                  <div
                    style={{
                      fontSize: 12.5,
                      color: "#94a3b8",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                  >
                    {task.description}
                  </div>
                )}
                {task.dueDate && (
                  <div style={{ fontSize: 11.5, color: "#38BDF8", marginTop: 8, fontWeight: 600 }}>
                    Hạn chót: {formatShortDateTime(task.dueDate)}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {showCreate && (
        <div className={styles.sheetOverlay} onClick={() => setShowCreate(false)}>
          <div className={styles.sheetBody} onClick={(e) => e.stopPropagation()}>
            <div className={styles.sheetHandle} />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 16, fontWeight: 800 }}>Tạo công việc mới</span>
              <button
                type="button"
                className={styles.navBackBtn}
                onClick={() => setShowCreate(false)}
              >
                Đóng
              </button>
            </div>
            <form onSubmit={handleCreateTask} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <input
                className={styles.input}
                placeholder="Tiêu đề công việc *"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
              <textarea
                className={styles.input}
                placeholder="Mô tả chi tiết..."
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <select
                  className={styles.input}
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                >
                  <option value="Low">Thấp</option>
                  <option value="Medium">Trung bình</option>
                  <option value="High">Cao</option>
                  <option value="Urgent">Khẩn cấp</option>
                </select>
                <input
                  type="datetime-local"
                  className={styles.input}
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </div>
              {members.length > 0 && (
                <div>
                  <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 5 }}>
                    Giao cho ({selectedAssignees.length} người)
                  </div>
                  <div style={{ maxHeight: 100, overflowY: "auto", display: "flex", flexWrap: "wrap", gap: 5 }}>
                    {members.slice(0, 18).map((m) => {
                      const chosen = selectedAssignees.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            setSelectedAssignees((prev) =>
                              chosen ? prev.filter((id) => id !== m.id) : [...prev, m.id],
                            )
                          }
                          className={`${styles.chip} ${chosen ? styles.chipActive : ""}`}
                        >
                          {m.name || m.email}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#cbd5e1" }}>
                <input
                  type="checkbox"
                  checked={isPrivate}
                  onChange={(e) => setIsPrivate(e.target.checked)}
                />
                Công việc riêng tư
              </label>
              <button type="submit" className={styles.primaryBtn} disabled={submitting}>
                {submitting ? "Đang lưu..." : "Tạo công việc"}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

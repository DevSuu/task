"use client";

import RichTextEditor from "./RichTextEditor";
import { useState, useEffect } from "react";
import styles from "./subtasks.module.css";
import { sanitizeHtml } from "@/lib/sanitizer";
import { useLanguage } from "@/lib/i18n/LanguageContext";

interface Subtask {
  id: string;
  title: string;
  isCompleted: boolean;
  assigneeId?: string | null;
  assignee?: { id: string; name: string; email?: string | null } | null;
  dueDate?: string | null;
}

export default function SubtaskList({
  taskId,
  allowedUserIds,
  allowedGroupIds,
  taskMentionPool,
  accessContext = "general",
}: {
  taskId: string,
  allowedUserIds?: string[],
  allowedGroupIds?: string[],
  taskMentionPool?: { users?: { id: string; name: string }[]; groups?: { id: string; name: string }[] },
  accessContext?: "general" | "board" | "calendar",
}) {
  const { language } = useLanguage();
  const isVi = language === 'vi';

  const formatDate = (dateStr: string) => {
    if (!dateStr) return "";
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      return isVi ? `${parts[2]}/${parts[1]}/${parts[0]}` : `${parts[1]}/${parts[2]}/${parts[0]}`;
    }
    return dateStr;
  };

  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [newSubtask, setNewSubtask] = useState("");
  const [newAssigneeId, setNewAssigneeId] = useState("");
  const [newDueDate, setNewDueDate] = useState("");
  const [fetching, setFetching] = useState(true);
  
  const [loading, setLoading] = useState(false);
  const [editingSubtaskId, setEditingSubtaskId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState("");
  const [editingAssigneeId, setEditingAssigneeId] = useState("");
  const [editingDueDate, setEditingDueDate] = useState("");
  
  const [savingSubtaskId, setSavingSubtaskId] = useState<string | null>(null);
  const contextQuery = accessContext !== "general" ? `?context=${accessContext}` : "";

  useEffect(() => {
    setFetching(true);
    fetch(`/api/tasks/${taskId}/subtasks${contextQuery}`)
      .then((res) => res.json())
      .then((data) => setSubtasks(Array.isArray(data) ? data : []))
      .finally(() => setFetching(false));
  }, [taskId, contextQuery]);

  const handleAdd = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newSubtask.replace(/<[^>]*>/g, '').trim()) return;

    // Auto assign via @mention if assigneeId is not chosen
    const match = newSubtask.match(/data-id="([^"]+)"/);
    const resolvedAssigneeId = newAssigneeId || (match ? match[1] : "");

    setLoading(true);
    try {
      const res = await fetch(`/api/tasks/${taskId}/subtasks${contextQuery}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          title: newSubtask,
          assigneeId: resolvedAssigneeId || null,
          dueDate: newDueDate || null
        }),
      });
      if (res.ok) {
        const added = await res.json();
        setSubtasks([...subtasks, added]);
        setNewSubtask("");
        setNewAssigneeId("");
        setNewDueDate("");
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleToggle = async (subtaskId: string, isCompleted: boolean) => {
    // Optimistic UI update
    setSubtasks((prev) =>
      prev.map((s) => (s.id === subtaskId ? { ...s, isCompleted } : s))
    );

    try {
      await fetch(`/api/tasks/subtasks/${subtaskId}${contextQuery}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isCompleted }),
      });
    } catch (e) {
      console.error(e);
      // Revert if fetch fails
      setSubtasks((prev) =>
        prev.map((s) => (s.id === subtaskId ? { ...s, isCompleted: !isCompleted } : s))
      );
    }
  };

  const handleDelete = async (subtaskId: string) => {
    const subtask = subtasks.find(s => s.id === subtaskId);
    const label = subtask?.title?.replace(/<[^>]*>/g, '').trim() || '';
    const confirmMsg = isVi
      ? `Bạn có chắc chắn muốn xóa mục "${label}"?`
      : `Are you sure you want to delete "${label}"?`;
    if (!window.confirm(confirmMsg)) return;

    const backup = [...subtasks];
    setSubtasks((prev) => prev.filter((s) => s.id !== subtaskId));

    try {
      await fetch(`/api/tasks/subtasks/${subtaskId}${contextQuery}`, {
        method: "DELETE",
      });
    } catch (e) {
      console.error(e);
      setSubtasks(backup);
    }
  };

  const handleStartEdit = (subtask: Subtask) => {
    setEditingSubtaskId(subtask.id);
    setEditingValue(subtask.title);
    setEditingAssigneeId(subtask.assigneeId || "");
    setEditingDueDate(subtask.dueDate ? new Date(subtask.dueDate).toISOString().split('T')[0] : "");
  };

  const handleCancelEdit = () => {
    setEditingSubtaskId(null);
    setEditingValue("");
    setEditingAssigneeId("");
    setEditingDueDate("");
  };

  const handleSaveEdit = async (subtaskId: string) => {
    const cleanedValue = editingValue.replace(/<[^>]*>/g, "").trim();
    if (!cleanedValue) return;

    const original = subtasks.find((subtask) => subtask.id === subtaskId);
    if (!original) {
      handleCancelEdit();
      return;
    }

    const backup = [...subtasks];
    setSavingSubtaskId(subtaskId);

    // Optimistic UI update
    setSubtasks((prev) =>
      prev.map((subtask) =>
        subtask.id === subtaskId 
          ? { 
              ...subtask, 
              title: editingValue, 
              assigneeId: editingAssigneeId || null, 
              dueDate: editingDueDate || null,
              assignee: editingAssigneeId 
                ? { id: editingAssigneeId, name: taskMentionPool?.users?.find(u => u.id === editingAssigneeId)?.name || "User" } 
                : null
            } 
          : subtask
      )
    );

    try {
      const res = await fetch(`/api/tasks/subtasks/${subtaskId}${contextQuery}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          title: editingValue,
          assigneeId: editingAssigneeId || null,
          dueDate: editingDueDate || null
        }),
      });

      if (!res.ok) {
        throw new Error("Failed to update checklist item");
      }

      const updated = await res.json();
      setSubtasks((prev) =>
        prev.map((subtask) => (subtask.id === subtaskId ? updated : subtask))
      );
      handleCancelEdit();
    } catch (e) {
      console.error(e);
      setSubtasks(backup);
    } finally {
      setSavingSubtaskId(null);
    }
  };

  const completionPercentage = subtasks.length === 0 
    ? 0 
    : Math.round((subtasks.filter(s => s.isCompleted).length / subtasks.length) * 100);

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h3>Checklist</h3>
        <span className={styles.percentage}>{completionPercentage}%</span>
      </div>

      <div className={styles.progressBarWrapper}>
        <div 
          className={styles.progressBarFill} 
          style={{ width: `${completionPercentage}%`, backgroundColor: completionPercentage === 100 ? '#10b981' : '#f97316' }} 
        />
      </div>

      <div className={styles.list}>
        {fetching && subtasks.length === 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {[1, 2].map(i => (
              <div key={i} style={{ background: 'rgba(255,255,255,0.03)', borderRadius: '0.375rem', padding: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.75rem', border: '1px solid rgba(255,255,255,0.04)' }}>
                <div style={{ width: '1rem', height: '1rem', borderRadius: '3px', background: 'rgba(255,255,255,0.06)', flexShrink: 0 }} />
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  <div style={{ height: '0.8rem', borderRadius: '4px', background: 'rgba(255,255,255,0.06)', width: '70%', animation: 'pulse 1.5s ease-in-out infinite' }} />
                  <div style={{ height: '0.6rem', borderRadius: '4px', background: 'rgba(255,255,255,0.04)', width: '40%', animation: 'pulse 1.5s ease-in-out 0.3s infinite' }} />
                </div>
              </div>
            ))}
            <style dangerouslySetInnerHTML={{__html: `@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }`}} />
          </div>
        )}
        {subtasks.map((subtask) => (
          <div key={subtask.id} className={styles.subtaskItem} style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', width: '100%' }}>
              <input
                type="checkbox"
                checked={subtask.isCompleted}
                onChange={(e) => handleToggle(subtask.id, e.target.checked)}
                className={styles.checkbox}
                style={{ marginTop: '0.15rem' }}
              />
              {editingSubtaskId === subtask.id ? (
                <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                  <RichTextEditor
                    value={editingValue}
                    onChange={setEditingValue}
                    placeholder="Edit item..."
                    hideToolbar={true}
                    onSubmit={() => {
                      void handleSaveEdit(subtask.id);
                    }}
                    allowedUserIds={allowedUserIds}
                    allowedGroupIds={allowedGroupIds}
                    taskMentionPool={taskMentionPool}
                  />
                  
                  {/* Select Assignee & DueDate in Edit Mode */}
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <select
                      value={editingAssigneeId}
                      onChange={e => setEditingAssigneeId(e.target.value)}
                      style={{
                        background: 'rgba(0, 0, 0, 0.25)',
                        border: '1px solid rgba(255, 255, 255, 0.08)',
                        color: '#cbd5e1',
                        padding: '0.35rem 0.5rem',
                        borderRadius: '4px',
                        fontSize: '0.8rem',
                        outline: 'none',
                        cursor: 'pointer'
                      }}
                    >
                      <option value="">{isVi ? '👤 Chưa gán' : '👤 Unassigned'}</option>
                      {taskMentionPool?.users?.map(u => (
                        <option key={u.id} value={u.id}>{u.name}</option>
                      ))}
                    </select>

                    <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                      <div
                        style={{
                          background: 'rgba(0, 0, 0, 0.25)',
                          border: '1px solid rgba(255, 255, 255, 0.08)',
                          color: '#cbd5e1',
                          padding: '0.35rem 0.5rem',
                          borderRadius: '4px',
                          fontSize: '0.8rem',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          cursor: 'pointer',
                          minWidth: '140px',
                          minHeight: '28px',
                          boxSizing: 'border-box'
                        }}
                      >
                        📅 {editingDueDate ? formatDate(editingDueDate) : (isVi ? 'Chọn ngày' : 'Due date')}
                      </div>
                      <input
                        type="date"
                        value={editingDueDate}
                        onChange={e => setEditingDueDate(e.target.value)}
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: '100%',
                          height: '100%',
                          opacity: 0,
                          cursor: 'pointer',
                          zIndex: 1
                        }}
                      />
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      onClick={handleCancelEdit}
                      disabled={savingSubtaskId === subtask.id}
                      style={{
                        background: "transparent",
                        color: "#94a3b8",
                        border: "1px solid rgba(148, 163, 184, 0.35)",
                        borderRadius: "6px",
                        padding: "0.4rem 0.75rem",
                        cursor: "pointer",
                        fontSize: "0.8rem",
                        minHeight: '36px',
                        minWidth: '44px',
                      }}
                    >
                      {isVi ? 'Hủy' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void handleSaveEdit(subtask.id);
                      }}
                      disabled={savingSubtaskId === subtask.id || editingValue.replace(/<[^>]*>/g, "").trim() === ""}
                      style={{
                        background: "#f97316",
                        color: "white",
                        border: "none",
                        borderRadius: "6px",
                        padding: "0.4rem 0.75rem",
                        cursor: "pointer",
                        fontSize: "0.8rem",
                        minHeight: '36px',
                        minWidth: '44px',
                      }}
                    >
                      {savingSubtaskId === subtask.id ? (isVi ? 'Đang lưu...' : 'Saving...') : (isVi ? 'Lưu' : 'Save')}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <span 
                    className={`${styles.title} ${subtask.isCompleted ? styles.completed : ''}`} 
                    dangerouslySetInnerHTML={{ __html: sanitizeHtml(subtask.title) }} 
                  />
                  <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
                    <button
                      type="button"
                      onClick={() => handleStartEdit(subtask)}
                      className={styles.deleteBtn}
                      style={{ color: "#94a3b8", fontSize: "0.8rem", padding: '0.3rem 0.5rem', minHeight: '36px', minWidth: '44px' }}
                      title={isVi ? 'Sửa mục checklist' : 'Edit checklist item'}
                    >
                      {isVi ? 'Sửa' : 'Edit'}
                    </button>
                    <button onClick={() => handleDelete(subtask.id)} className={styles.deleteBtn} style={{ fontSize: "1.1rem", padding: '0.3rem 0.5rem', minHeight: '36px', minWidth: '36px' }}>
                      &times;
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Badges for Assignee and DueDate in Normal View */}
            {editingSubtaskId !== subtask.id && (subtask.assignee || subtask.dueDate) && (
              <div style={{ display: 'flex', gap: '0.5rem', paddingLeft: '1.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
                {subtask.assignee && (
                  <span
                    style={{
                      background: 'rgba(249, 115, 22, 0.12)',
                      color: '#fb923c',
                      padding: '2px 8px',
                      borderRadius: '4px',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      border: '1px solid rgba(249, 115, 22, 0.2)',
                      whiteSpace: 'nowrap'
                    }}
                    title={`Assigned to: ${subtask.assignee.name}`}
                  >
                    👤 {subtask.assignee.name}
                  </span>
                )}
                
                {subtask.dueDate && (() => {
                  const isOverdue = !subtask.isCompleted && new Date(subtask.dueDate) < new Date();
                  return (
                    <span
                      style={{
                        background: isOverdue ? 'rgba(239, 68, 68, 0.12)' : 'rgba(255, 255, 255, 0.04)',
                        color: isOverdue ? '#f87171' : '#94a3b8',
                        padding: '2px 8px',
                        borderRadius: '4px',
                        fontSize: '0.75rem',
                        fontFamily: 'var(--eq-font-mono)',
                        fontWeight: 600,
                        border: `1px solid ${isOverdue ? 'rgba(239, 68, 68, 0.2)' : 'rgba(255,255,255,0.06)'}`,
                        whiteSpace: 'nowrap'
                      }}
                    >
                      📅 {new Date(subtask.dueDate).toLocaleDateString("vi-VN")}
                      {isOverdue && " ⚠️ Trễ hạn"}
                    </span>
                  );
                })()}
              </div>
            )}
          </div>
        ))}
      </div>

      <form onSubmit={handleAdd} className={styles.addForm}>
        <RichTextEditor
          value={newSubtask}
          onChange={setNewSubtask}
          placeholder="Add an item... type @ to tag"
          hideToolbar={true}
          onSubmit={handleAdd}
          allowedUserIds={allowedUserIds}
          allowedGroupIds={allowedGroupIds}
          taskMentionPool={taskMentionPool}
        />
        
        {/* Assignee & DueDate in Add Form */}
        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.25rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            value={newAssigneeId}
            onChange={e => setNewAssigneeId(e.target.value)}
            style={{
              background: 'rgba(0, 0, 0, 0.25)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              color: '#cbd5e1',
              padding: '0.35rem 0.5rem',
              borderRadius: '4px',
              fontSize: '0.8rem',
              outline: 'none',
              cursor: 'pointer'
            }}
          >
            <option value="">{isVi ? '👤 Gán người thực hiện' : '👤 Assign person'}</option>
            {taskMentionPool?.users?.map(u => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>

          <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
            <div
              style={{
                background: 'rgba(0, 0, 0, 0.25)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                color: '#cbd5e1',
                padding: '0.35rem 0.5rem',
                borderRadius: '4px',
                fontSize: '0.8rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                cursor: 'pointer',
                minWidth: '140px',
                minHeight: '28px',
                boxSizing: 'border-box'
              }}
            >
              📅 {newDueDate ? formatDate(newDueDate) : (isVi ? 'Chọn ngày' : 'Due date')}
            </div>
            <input
              type="date"
              value={newDueDate}
              onChange={e => setNewDueDate(e.target.value)}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: '100%',
                opacity: 0,
                cursor: 'pointer',
                zIndex: 1
              }}
            />
          </div>

          <button type="submit" disabled={loading || newSubtask.replace(/<[^>]*>/g, '').trim() === ""} className={styles.addBtn} style={{ marginLeft: 'auto', minHeight: '36px', minWidth: '44px' }}>
            {isVi ? 'Thêm' : 'Add'}
          </button>
        </div>
      </form>
    </div>
  );
}

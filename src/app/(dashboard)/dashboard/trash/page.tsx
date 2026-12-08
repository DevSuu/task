"use client";

import { useEffect, useState } from "react";
import { formatDistanceToNow, addHours } from "date-fns";
import { vi, enUS } from "date-fns/locale";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import toast from "react-hot-toast";

export default function TrashPage() {
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { t, language } = useLanguage();
  const locale = language === 'vi' ? vi : enUS;

  useEffect(() => {
    fetchTasks();
  }, []);

  const fetchTasks = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/trash");
      if (res.ok) {
        const data = await res.json();
        setTasks(data);
      }
    } catch (e) {
      console.error(e);
      toast.error(language === 'vi' ? "Tải thùng rác thất bại" : "Failed to load trash");
    } finally {
      setLoading(false);
    }
  };

  const handleRestore = async (id: string) => {
    try {
      const res = await fetch(`/api/trash/${id}/restore`, { method: "POST" });
      if (res.ok) {
        toast.success(t.trash.toastRestored);
        fetchTasks();
      } else {
        toast.error(language === 'vi' ? "Khôi phục thất bại" : "Failed to restore");
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleDeletePermanently = async (id: string) => {
    if (!confirm(t.trash.confirmDelete)) return;

    try {
      const res = await fetch(`/api/trash/${id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success(t.trash.toastDeleted);
        fetchTasks();
      } else {
        toast.error(language === 'vi' ? "Xóa thất bại" : "Failed to delete");
      }
    } catch (e) {
      console.error(e);
    }
  };

  const getRemainingTime = (deletedAt: string) => {
    const expiryDate = addHours(new Date(deletedAt), 24);
    if (new Date() > expiryDate) return t.trash.expiredState;
    return formatDistanceToNow(expiryDate, { addSuffix: true, locale });
  };

  if (loading) return <div style={{ padding: '2rem', color: '#94a3b8' }}>{t.trash.loading}</div>;

  return (
    <div style={{ padding: "2rem", maxWidth: "1200px", margin: "0 auto" }}>
      <h1 style={{ fontSize: "2rem", marginBottom: "1.5rem", color: "#f97316" }}>
        {t.trash.title}
      </h1>
      <p style={{ color: "#94a3b8", marginBottom: "2rem" }}>
        {t.trash.subtitle}
      </p>

      {tasks.length === 0 ? (
        <div style={{ padding: "3rem", textAlign: "center", background: "rgba(255,255,255,0.02)", borderRadius: "12px", border: "1px dashed rgba(255,255,255,0.1)" }}>
          <p style={{ color: "#64748b" }}>{t.trash.emptyState}</p>
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", background: "rgba(255,255,255,0.03)", borderRadius: "12px", overflow: "hidden" }}>
            <thead style={{ background: "rgba(255,255,255,0.05)" }}>
              <tr>
                <th style={{ textAlign: "left", padding: "1rem", color: "#94a3b8" }}>{t.trash.columnTitle}</th>
                <th style={{ textAlign: "left", padding: "1rem", color: "#94a3b8" }}>{t.trash.columnCreator}</th>
                <th style={{ textAlign: "left", padding: "1rem", color: "#94a3b8" }}>{t.trash.columnDeletedAt}</th>
                <th style={{ textAlign: "left", padding: "1rem", color: "#94a3b8" }}>{t.trash.columnTimeRemaining}</th>
                <th style={{ textAlign: "right", padding: "1rem", color: "#94a3b8" }}>{t.trash.columnActions}</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((task) => (
                <tr key={task.id} style={{ borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
                  <td data-label={t.trash.columnTitle} style={{ padding: "1rem", fontWeight: "500", overflowWrap: "anywhere" }}>{task.title}</td>
                  <td data-label={t.trash.columnCreator} style={{ padding: "1rem", color: "#cbd5e1" }}>{task.creator?.name}</td>
                  <td data-label={t.trash.columnDeletedAt} style={{ padding: "1rem", color: "#64748b" }}>{new Date(task.deletedAt).toLocaleString(language === 'vi' ? 'vi-VN' : 'en-US')}</td>
                  <td data-label={t.trash.columnTimeRemaining} style={{ padding: "1rem", color: "#f59e0b" }}>{getRemainingTime(task.deletedAt)}</td>
                  <td data-label={t.trash.columnActions} style={{ padding: "1rem", textAlign: "right" }}>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", justifyContent: "flex-end" }}>
                    <button 
                      onClick={() => handleRestore(task.id)}
                      style={{ 
                        background: "rgba(34, 197, 94, 0.1)", color: "#22c55e", border: "none", 
                        padding: "0.4rem 0.8rem", borderRadius: "6px", cursor: "pointer" 
                      }}
                    >
                      {t.trash.actionRestore}
                    </button>
                    <button 
                      onClick={() => handleDeletePermanently(task.id)}
                      style={{ 
                        background: "rgba(239, 68, 68, 0.1)", color: "#ef4444", border: "none", 
                        padding: "0.4rem 0.8rem", borderRadius: "6px", cursor: "pointer" 
                      }}
                    >
                      {t.trash.actionDelete}
                    </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

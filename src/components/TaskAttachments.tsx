"use client";

import { useEffect, useState } from "react";
import styles from "./attachments.module.css";

interface Attachment {
  id: string;
  fileName: string;
  fileUrl: string;
  canDelete?: boolean;
}

export default function TaskAttachments({
  taskId,
  onUpload,
  accessContext = "general",
}: {
  taskId: string;
  onUpload?: () => void;
  accessContext?: "general" | "board" | "calendar";
}) {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [loading, setLoading] = useState(false);
  const contextQuery = accessContext !== "general" ? `context=${accessContext}` : "";
  const getDownloadUrl = (attachmentId: string) =>
    `/api/tasks/${taskId}/attachments/${attachmentId}/download${contextQuery ? `?${contextQuery}` : ""}`;

  const fetchAttachments = () => {
    return fetch(`/api/tasks/${taskId}/attachments${contextQuery ? `?${contextQuery}` : ""}`)
      .then((res) => res.json())
      .then((data) => setAttachments(Array.isArray(data) ? data : []));
  };

  useEffect(() => {
    fetchAttachments();
  }, [taskId]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoading(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch(`/api/tasks/${taskId}/attachments${contextQuery ? `?${contextQuery}` : ""}`, {
        method: "POST",
        body: formData,
      });

      if (res.ok) {
        const newAttachment = await res.json();
        setAttachments((current) => [newAttachment, ...current]);
        fetchAttachments();
        if (onUpload) onUpload();
      }
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
      e.target.value = "";
    }
  };

  const handleDelete = async (attachment: Attachment) => {
    if (!attachment.canDelete) return;
    if (!confirm(`Delete attachment "${attachment.fileName}"?`)) return;

    try {
      const query = new URLSearchParams();
      query.set("attachmentId", attachment.id);
      if (accessContext !== "general") query.set("context", accessContext);
      const res = await fetch(`/api/tasks/${taskId}/attachments?${query.toString()}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        return alert(data?.error || "Failed to delete attachment");
      }
      setAttachments((current) => current.filter((item) => item.id !== attachment.id));
      if (onUpload) onUpload();
    } catch (error) {
      console.error(error);
      alert("Failed to delete attachment");
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h3>Attachments</h3>
        <label className={styles.uploadBtnLabel}>
          {loading ? "Uploading..." : "+ Add"}
          <input type="file" style={{ display: "none" }} onChange={handleUpload} disabled={loading} />
        </label>
      </div>

      <div className={styles.list}>
        {attachments.map((att) => (
          <div key={att.id} className={styles.attachmentRow}>
            <a href={getDownloadUrl(att.id)} className={styles.attachmentItem}>
              File: {att.fileName}
            </a>
            {att.canDelete && (
              <button
                type="button"
                className={styles.deleteBtn}
                onClick={() => handleDelete(att)}
                aria-label={`Delete ${att.fileName}`}
                title="Delete attachment"
              >
                x
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

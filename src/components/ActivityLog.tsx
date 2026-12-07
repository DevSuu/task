"use client";

import { useState, useEffect } from "react";

import { sanitizeHtml } from "@/lib/sanitizer";

interface Activity {
  id: string;
  actionText: string;
  createdAt: string;
  user: { name: string };
}

export default function ActivityLog({
  taskId,
  refreshTrigger,
  accessContext = "general",
}: {
  taskId: string,
  refreshTrigger?: number,
  accessContext?: "general" | "board" | "calendar",
}) {
  const [activities, setActivities] = useState<Activity[]>([]);

  useEffect(() => {
    fetch(`/api/tasks/${taskId}/activities${accessContext !== "general" ? `?context=${accessContext}` : ""}`)
      .then(res => res.json())
      .then(data => setActivities(Array.isArray(data) ? data : []));
  }, [taskId, refreshTrigger, accessContext]);

  if (activities.length === 0) return null;

  return (
    <div style={{ marginTop: '0' }}>
      <h3>Activity History</h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', maxHeight: '200px', overflowY: 'auto' }}>
        {activities.map(activity => (
          <div key={activity.id} style={{ fontSize: '0.85rem', color: '#94a3b8' }}>
            <strong style={{ color: '#f97316' }}>{activity.user.name}</strong>{" "}
            <span dangerouslySetInnerHTML={{ __html: sanitizeHtml(activity.actionText.replace(/<[^>]+>/g, '')) }} />
            <span style={{ fontSize: '0.75rem', opacity: 0.6, display: 'block', marginTop: '0.2rem' }}>
              {new Date(activity.createdAt).toLocaleString()}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

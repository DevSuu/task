"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export default function RoadmapPage() {
  const { t } = useLanguage();
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedTaskKey, setExpandedTaskKey] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/roadmap")
      .then(res => res.json())
      .then(d => {
        setData(d || []);
        setLoading(false);
      })
      .catch(e => {
        console.error(e);
        setLoading(false);
      });
  }, []);

  if (loading) return <div style={{ padding: "2rem", color: "white" }}>{t.roadmap.loading}</div>;

  return (
    <div className="roadmapPageContainer" style={{ padding: "2rem", color: "white", maxWidth: "1600px", margin: "0 auto", boxSizing: "border-box", width: "100%" }}>
      <h1 style={{ fontSize: "1.75rem", marginBottom: "0.5rem" }}>{t.roadmap.title}</h1>
      <p style={{ color: "#9ca3af", marginBottom: "2rem" }}>
        {t.roadmap.subtitle}
      </p>

      <div style={{ background: "rgba(0,0,0,0.3)", borderRadius: "8px", overflowX: "auto", WebkitOverflowScrolling: "touch", width: "100%", boxSizing: "border-box" }}>
         <table className="dx-table" style={{ width: "100%", minWidth: "640px", borderCollapse: "collapse", textAlign: "left" }}>
            <thead>
               <tr style={{ background: "#0f172a", borderBottom: "1px solid #334155" }}>
                  <th style={{ padding: "1rem", width: "250px" }}>{t.roadmap.personnel}</th>
                  <th style={{ padding: "1rem", width: "150px" }}>{t.roadmap.capacity}</th>
                  <th style={{ padding: "1rem" }}>{t.roadmap.distribution}</th>
               </tr>
            </thead>
            <tbody>
               {data.map(user => (
                  <tr key={user.id} style={{ borderBottom: "1px solid #1e293b", background: user.isOverbooked ? "rgba(239, 68, 68, 0.05)" : "transparent" }}>
                     <td style={{ padding: "1rem" }}>
                        <div style={{ fontWeight: "bold", fontSize: "1rem" }}>{user.name}</div>
                        <div style={{ fontSize: "0.75rem", color: "#64748b", whiteSpace: "pre-line" }}>{user.org}</div>
                     </td>
                     <td style={{ padding: "1rem" }}>
                        <div style={{ 
                           position: "relative",
                           display: "inline-block",
                           padding: "0.4rem 0.8rem", 
                           borderRadius: "4px",
                           background: user.isOverbooked ? "rgba(239, 68, 68, 0.2)" : "rgba(34, 197, 94, 0.2)",
                           color: user.isOverbooked ? "#fca5a5" : "#86efac",
                           fontWeight: "bold",
                           border: `1px solid ${user.isOverbooked ? "rgba(239,68,68,0.5)" : "rgba(34,197,94,0.5)"}`,
                           animation: user.isOverbooked ? "flash 2s infinite" : "none"
                        }}>
                           {Number(user.activeHours).toFixed(2)} / 40 hrs
                           {user.isOverbooked && (
                             <span style={{ position: "absolute", top: "-10px", right: "-10px", background: "#ef4444", color: "white", fontSize: "0.6rem", padding: "2px 5px", borderRadius: "4px" }}>
                               {t.roadmap.overbooked}
                             </span>
                           )}
                        </div>
                     </td>
                     <td style={{ padding: "1rem" }}>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", paddingBottom: "0.5rem", alignItems: "center" }}>
                           {user.tasks.length === 0 && <span style={{ color: "#64748b", fontSize: "0.85rem", fontStyle: "italic" }}>{t.roadmap.noAssignments}</span>}
                            {user.tasks.map((task: any) => {
                              const isLate = task.dueDate && new Date(task.dueDate) < new Date();
                              
                              let statusColor = "#f97316"; // Review
                              if (task.status === "Pending") statusColor = "#64748b";
                              if (task.status === "In Progress") statusColor = "#eab308";
                              if (isLate) statusColor = "#ef4444"; 

                              // Build advanced tooltip showing subtask progress and blocks
                              let tooltip = `${task.title}\n${t.roadmap.statusLabel} ${task.status}\n${t.roadmap.dueLabel} ${task.dueDate ? new Date(task.dueDate).toLocaleDateString() : t.roadmap.noneLabel}`;
                              if (task.totalSub > 0) {
                                 tooltip += `\n📊 Checklist: ${task.doneSub}/${task.totalSub} (${task.progress}%) completed`;
                              }
                              if (task.stuckSubtasks && task.stuckSubtasks.length > 0) {
                                 tooltip += `\n\n🚨 ĐANG NGHẼN TẠI BƯỚC:`;
                                 task.stuckSubtasks.forEach((s: any) => {
                                    tooltip += `\n- "${s.title}"\n  👤 Phụ trách: ${s.assigneeName} (Trễ ${s.overdueDays} ngày)`;
                                 });
                              }

                              const hasStuck = task.stuckSubtasks && task.stuckSubtasks.length > 0;
                              const pillKey = `${user.id}:${task.id}`;
                              const isExpanded = expandedTaskKey === pillKey;

                              return (
                                <div key={task.id} style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                                <div 
                                  title={tooltip}
                                  onClick={() => setExpandedTaskKey(isExpanded ? null : pillKey)}
                                  style={{ 
                                    background: `rgba(0,0,0,0.4)`,
                                    padding: "0.4rem 0.6rem",
                                    borderRadius: "4px",
                                    borderLeft: `3px solid ${statusColor}`,
                                    fontSize: "0.8rem",
                                    cursor: "pointer",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "0.5rem",
                                    border: hasStuck ? '1px solid rgba(239, 68, 68, 0.4)' : '1px solid transparent',
                                    boxShadow: hasStuck ? '0 0 8px rgba(239, 68, 68, 0.25)' : 'none'
                                  }}
                                >
                                   <span style={{ fontWeight: "600", color: "#e2e8f0" }}>
                                     {task.title} {task.progress !== null && `(${task.progress}%)`}
                                   </span>
                                   <span style={{ color: statusColor, fontWeight: "bold" }}>({Number(task.hours).toFixed(1)}h)</span>
                                   {isLate && <span style={{ color: "#ef4444", fontSize: "0.7rem", fontWeight: "bold" }} title="Task mẹ quá hạn">⚠️</span>}
                                   {hasStuck && <span style={{ color: "#ef4444", fontSize: "0.75rem", fontWeight: "bold" }} title="Nhiệm vụ con đang bị nghẽn!">🚨</span>}
                                </div>
                                {isExpanded && (
                                  <pre style={{ margin: 0, whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: "0.75rem", lineHeight: 1.45, color: "#cbd5e1", background: "#0f172a", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "6px", padding: "0.5rem 0.65rem" }}>
                                    {tooltip}
                                  </pre>
                                )}
                                </div>
                              );
                            })}
                        </div>
                     </td>
                  </tr>
               ))}
               {data.length === 0 && (
                 <tr>
                    <td colSpan={3} style={{ padding: "2rem", textAlign: "center", color: "#64748b" }}>{t.roadmap.noUnits}</td>
                 </tr>
               )}
            </tbody>
         </table>
      </div>

      <style dangerouslySetInnerHTML={{__html: `
        @keyframes flash {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.6; box-shadow: 0 0 15px rgba(239, 68, 68, 0.5); }
        }
        @media (max-width: 768px) {
          .roadmapPageContainer {
            padding: 0.75rem !important;
          }
        }
      `}} />
    </div>
  );
}

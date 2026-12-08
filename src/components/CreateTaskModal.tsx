"use client";

import { useState, useEffect, useMemo, useDeferredValue } from "react";
import styles from "./modal.module.css";
import { normalizeSearch } from "@/lib/stringUtils";
import { useSession } from "next-auth/react";
import { useLanguage } from "@/lib/i18n/LanguageContext";

import RichTextEditor from "./RichTextEditor";

interface CreateTaskModalProps {
  onClose: () => void;
  onCreate: (task: any) => void;
  defaultBoardId?: string | null;
}

function sanitizeBoardSelection(boardId?: string | null) {
  if (!boardId || boardId === "unclassified") return "";
  return boardId;
}

export default function CreateTaskModal({ onClose, onCreate, defaultBoardId }: CreateTaskModalProps) {
  const { data: session } = useSession();
  const { t } = useLanguage();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [assignees, setAssignees] = useState<string[]>([]);
  const [assigneeGroups, setAssigneeGroups] = useState<string[]>([]);
  const [isPrivate, setIsPrivate] = useState(false);
  const [dueDate, setDueDate] = useState("");
  const [estimatedHours, setEstimatedHours] = useState("");
  const [priority, setPriority] = useState("Medium");
  const [taskType, setTaskType] = useState("KPI");
  const [showAssigneeSelect, setShowAssigneeSelect] = useState(false);
  const [assigneeSearch, setAssigneeSearch] = useState("");
  const [users, setUsers] = useState<any[]>([]);
  const [orgUnits, setOrgUnits] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [myBoards, setMyBoards] = useState<any[]>([]);
  const [selectedBoardId, setSelectedBoardId] = useState(() => sanitizeBoardSelection(defaultBoardId));
  const deferredAssigneeSearch = useDeferredValue(assigneeSearch);
  const deferredDescription = useDeferredValue(description);
  const normalizedAssigneeSearch = useMemo(
    () => normalizeSearch(deferredAssigneeSearch),
    [deferredAssigneeSearch]
  );

  useEffect(() => {
    setSelectedBoardId((current) => {
      const next = sanitizeBoardSelection(defaultBoardId);
      return current === next ? current : next;
    });
  }, [defaultBoardId]);

  useEffect(() => {
    // Use /api/directory (full member list) so the assignee picker can offer users from any
    // org unit, not just the caller's mentionable tree. The mention popup keeps using the
    // narrower /api/users?scope=mention so @-tagging stays org-scoped.
    fetch("/api/directory")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setUsers(Array.isArray(data?.members) ? data.members : []));

    fetch("/api/orgs?scope=mention")
      .then((res) => res.json())
      .then((data) => setOrgUnits(Array.isArray(data) ? data : []));

    fetch("/api/boards")
      .then((res) => res.json())
      .then((data) => setMyBoards(Array.isArray(data) ? data : []));
      
    // Hydrate Draft
    const draft = localStorage.getItem("taskDraft");
    if (draft) {
      try {
        const parsed = JSON.parse(draft);
        if (parsed.title) setTitle(parsed.title);
        if (parsed.description) setDescription(parsed.description);
      } catch(e) {}
    }
  }, []);

  useEffect(() => {
    if (session?.user?.id && assignees.length === 0) {
      setAssignees([session.user.id]);
    }
  }, [session?.user?.id]);

  useEffect(() => {
    const save = setTimeout(() => {
       if (title || description) localStorage.setItem("taskDraft", JSON.stringify({ title, description }));
    }, 1000);
    return () => clearTimeout(save);
  }, [title, description]);

  // Real-time synchronization of @mentions from RichText to Assignee state
  useEffect(() => {
    if (!deferredDescription) return;
    const regex = /data-id="([^"]+)"/g;
    let match;
    const mentionedIds = new Set<string>();
    while ((match = regex.exec(deferredDescription)) !== null) {
      mentionedIds.add(match[1]);
    }
    if (mentionedIds.size > 0) {
      const orgIdSet = new Set(orgUnits.map((org: any) => org.id));
      const userIdSet = new Set(users.map((user: any) => user.id));
      const mentionedUserIds = Array.from(mentionedIds).filter((id) => userIdSet.has(id));
      const mentionedGroupIds = Array.from(mentionedIds).filter((id) => orgIdSet.has(id));
      if (mentionedUserIds.length > 0) {
        setAssignees((prev) => Array.from(new Set([...prev, ...mentionedUserIds])));
      }
      if (mentionedGroupIds.length > 0) {
        setAssigneeGroups((prev) => Array.from(new Set([...prev, ...mentionedGroupIds])));
      }
    }
  }, [deferredDescription, orgUnits, users]);

  const selectedAssigneeIds = useMemo(() => new Set(assignees), [assignees]);
  const selectedGroupIds = useMemo(() => new Set(assigneeGroups), [assigneeGroups]);
  const knownOrgUnitIds = useMemo(() => new Set(orgUnits.map((org: any) => org.id)), [orgUnits]);

  const assigneeOptionSections = useMemo(() => {
    return orgUnits.flatMap((org: any) => {
      const groupMatches = normalizeSearch(String(org.name)).includes(normalizedAssigneeSearch);
      const matchingUsers = users.filter((user: any) => {
        if (selectedAssigneeIds.has(user.id) || user.orgUnit?.id !== org.id) return false;
        return groupMatches || normalizeSearch(String(user.name)).includes(normalizedAssigneeSearch);
      });

      const groupCanBeAdded = !selectedGroupIds.has(org.id);
      if (!groupCanBeAdded && matchingUsers.length === 0 && !groupMatches) {
        return [];
      }

      return [{ org, groupMatches, groupCanBeAdded, matchingUsers }];
    });
  }, [orgUnits, users, selectedAssigneeIds, selectedGroupIds, normalizedAssigneeSearch]);

  const unassignedAssigneeOptions = useMemo(() => {
    return users.filter((user: any) => {
      if (selectedAssigneeIds.has(user.id)) return false;
      if (user.orgUnit?.id && knownOrgUnitIds.has(user.orgUnit.id)) return false;
      return normalizeSearch(String(user.name)).includes(normalizedAssigneeSearch);
    });
  }, [users, selectedAssigneeIds, knownOrgUnitIds, normalizedAssigneeSearch]);

  const suggestAssignee = async () => {
    if (!users || users.length === 0) return;

    let rankingSource = users;
    if (!users.some((user) => Array.isArray(user.tasksAssigned))) {
      try {
        const res = await fetch("/api/users");
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data) && data.length > 0) {
            rankingSource = data;
          }
        }
      } catch (error) {
        console.error("Failed to load workload data for suggestion:", error);
      }
    }

    const ranked = [...rankingSource].map(u => {
      const activeTasks = u.tasksAssigned || [];
      const totalLoad = activeTasks.reduce((sum: number, t: any) => sum + (t.estimatedHours || 0), 0);
      return { ...u, totalLoad };
    }).sort((a, b) => a.totalLoad - b.totalLoad);

    // Pick top user and alert
    if (ranked[0]) {
      setAssignees(prev => Array.from(new Set([...prev, ranked[0].id])));
      alert(`✨ Added ${ranked[0].name} (Lowest current workload: ${ranked[0].totalLoad} estimated hours remaining)`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      // Phase 4: Capacity Matrix Validation Intercept
      if (assignees.length > 0) {
          const capRes = await fetch("/api/users/capacity", {
             method: "POST",
             headers: { "Content-Type": "application/json" },
             body: JSON.stringify({ userIds: assignees })
          });
          
          if (capRes.ok) {
             const capData = await capRes.json();
             if (capData.overload) {
                const warningsStr = capData.warnings.map((w: any) => `- ${w.name}: ${w.currentLoad} Active Hours`).join("\n");
                const proceed = window.confirm(
                  t.modal.createTask.overloadWarning +
                  warningsStr +
                  t.modal.createTask.overloadPrompt
                );
                
                if (!proceed) {
                   setLoading(false);
                   return; // Abort matrix execution
                }
             }
          }
      }

      let finalDueDate: string | null = null;
      if (dueDate) {
        const d = new Date(dueDate);
        d.setHours(23, 59, 59, 999);
        finalDueDate = d.toISOString();
      }

      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          assigneeIds: assignees,
          assigneeGroupIds: assigneeGroups,
          isPrivate,
          dueDate: finalDueDate,
          estimatedHours: estimatedHours ? Number(estimatedHours) : null,
          priority,
          taskType,
          status: "Pending",
          boardIds: selectedBoardId ? [selectedBoardId] : [],
        }),
      });

      if (res.ok) {
        const newTask = await res.json();
        localStorage.removeItem("taskDraft");
        onCreate(newTask);
      } else {
        const err = await res.text();
        console.error(err);
        alert(`${t.modal.createTask.failedToCreate} ${err}`);
      }
    } catch (e) {
      console.error(e);
      alert(`${t.modal.createTask.failedToCreate} ${e}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h2>{t.modal.createTask.title}</h2>
          <button onClick={onClose} className={styles.closeBtn}>&times;</button>
        </div>

        <form onSubmit={handleSubmit} className={styles.form}>
          {myBoards.length > 0 && (
          <div className={styles.inputGroup} style={{ background: 'rgba(249, 115, 22, 0.1)', padding: '0.75rem', borderRadius: '4px', border: '1px solid rgba(249, 115, 22, 0.3)' }}>
            <label style={{ color: '#fb923c' }}>{t.modal.createTask.personalBoardScope}</label>
            <select value={selectedBoardId} onChange={e => setSelectedBoardId(e.target.value)} style={{ background: 'rgba(0,0,0,0.2)', color: 'white', border: '1px solid #334155', padding: '0.5rem', borderRadius: '4px' }}>
               <option value="">{t.modal.createTask.noneEverything}</option>
               {myBoards.map(board => (
                  <option key={board.id} value={board.id}>📁 {board.name}</option>
               ))}
            </select>
          </div>
          )}

          <div className={styles.inputGroup}>
            <label>{t.modal.createTask.taskTitleLabel}</label>
            <input 
              required 
              type="text" 
              value={title} 
              onChange={(e) => setTitle(e.target.value)} 
              placeholder={t.modal.createTask.taskTitlePlaceholder}
            />
          </div>

          <div className={styles.inputGroup}>
            <label>{t.modal.createTask.descriptionLabel}</label>
            <RichTextEditor 
              value={description} 
              onChange={setDescription} 
              placeholder={t.modal.createTask.descriptionPlaceholder}
            />
          </div>
          
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
            <div className={styles.inputGroup}>
              <label>{t.modal.createTask.taskTypeLabel}</label>
              <select value={taskType} onChange={(e) => setTaskType(e.target.value)}>
                <option value="KPI">{t.modal.createTask.kpiReward}</option>
                <option value="Administrative">{t.modal.createTask.adminReward}</option>
                <option value="Personal">{t.modal.createTask.personalReward}</option>
              </select>
            </div>

            <div className={styles.inputGroup}>
              <label>{t.modal.createTask.priorityLabel}</label>
            <select value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="Low">{t.board.taskCard.priority.low}</option>
              <option value="Medium">{t.board.taskCard.priority.medium}</option>
              <option value="High">{t.board.taskCard.priority.high}</option>
            </select>
          </div>
          </div>
          
          <div className={styles.inputGroup}>
            <label>{t.modal.createTask.assigneesLabel}</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ display: 'flex', gap: '0.5rem', position: 'relative' }}>
                 {!showAssigneeSelect ? (
                   <button 
                     type="button" 
                     onClick={() => setShowAssigneeSelect(true)}
                     style={{ flex: 1, background: '#0f111a', border: '1px solid rgba(255, 255, 255, 0.1)', color: 'white', padding: '0.75rem', borderRadius: '0.5rem', textAlign: 'left', cursor: 'pointer' }}
                   >
                     {t.modal.createTask.addAssigneeBtn}
                   </button>
                 ) : (
                   <div style={{ flex: 1, position: 'relative' }}>
                     <div style={{ display: 'flex', gap: '0.5rem' }}>
                       <input 
                         autoFocus
                         placeholder={t.modal.createTask.searchAssigneePlaceholder}
                         value={assigneeSearch}
                         onChange={e => setAssigneeSearch(e.target.value)}
                         style={{ width: '100%', background: '#0f111a', border: '1px solid #f97316', color: 'white', padding: '0.75rem', borderRadius: '0.5rem', outline: 'none' }}
                       />
                       <button type="button" onClick={() => { setShowAssigneeSelect(false); setAssigneeSearch(""); }} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '0 0.5rem' }}>✖</button>
                     </div>
                     <div style={{ width: '100%', background: '#1e293b', border: '1px solid #334155', borderRadius: '4px', maxHeight: '200px', overflowY: 'auto', zIndex: 50, boxShadow: '0 10px 15px -3px rgba(0,0,0,0.5)', marginTop: '4px' }}>
                        {assigneeOptionSections.map(({ org, groupMatches, groupCanBeAdded, matchingUsers }) => (
                           <div key={org.id}>
                              {groupMatches && groupCanBeAdded && (
                                 <div 
                                   onClick={() => { setAssigneeGroups(prev => Array.from(new Set([...prev, org.id]))); setShowAssigneeSelect(false); setAssigneeSearch(""); }}
                                   style={{ padding: '0.5rem', paddingLeft: `${Math.min(org.level - 1, 3) * 0.65 + 0.5}rem`, cursor: 'pointer', background: 'rgba(168, 85, 247, 0.1)', color: '#d8b4fe', fontWeight: 'bold', borderBottom: '1px solid rgba(255,255,255,0.05)' }}
                                 >
                                   {t.modal.createTask.tagAllOf} {String(org.name)}
                                 </div>
                              )}
                              {matchingUsers.map((u: any) => (
                                 <div 
                                   key={u.id}
                                   onClick={() => { setAssignees(prev => Array.from(new Set([...prev, u.id]))); setShowAssigneeSelect(false); setAssigneeSearch(""); }}
                                   style={{ padding: '0.5rem', paddingLeft: `${Math.min(org.level - 1, 3) * 0.65 + 0.85}rem`, cursor: 'pointer', color: '#e2e8f0', display: 'flex', justifyContent: 'space-between', gap: '0.5rem', borderBottom: '1px solid rgba(255,255,255,0.02)' }}
                                 >
                                   <span>{u.name}</span>
                                   <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{String(org.name)}</span>
                                 </div>
                              ))}
                           </div>
                        ))}
                        {unassignedAssigneeOptions.length > 0 && (
                           <div key="unassigned">
                              {unassignedAssigneeOptions.map((u: any) => (
                                 <div 
                                   key={u.id}
                                   onClick={() => { setAssignees(prev => Array.from(new Set([...prev, u.id]))); setShowAssigneeSelect(false); setAssigneeSearch(""); }}
                                   style={{ padding: '0.5rem', cursor: 'pointer', color: '#e2e8f0', display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.02)' }}
                                 >
                                   <span>{u.name}</span>
                                   <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{t.board.filters.unassigned}</span>
                                 </div>
                              ))}
                           </div>
                        )}
                        </div>
                   </div>
                 )}
                <button 
                  type="button" 
                  onClick={suggestAssignee}
                  style={{ background: 'rgba(249, 115, 22, 0.2)', color: '#f97316', border: '1px solid rgba(249, 115, 22, 0.5)', borderRadius: '0.25rem', padding: '0 0.5rem', cursor: 'pointer', fontSize: '0.8rem', whiteSpace: 'nowrap' }}
                  title={t.modal.createTask.suggestTitle}
                >
                  {t.modal.createTask.suggestBtn}
                </button>
              </div>
              
              {(assignees.length > 0 || assigneeGroups.length > 0) && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  {assigneeGroups.map(id => {
                    const org = orgUnits.find(o => o.id === id);
                    const sampleUser = users.find(u => u.orgUnit?.id === id);
                    const gName = org ? `${org.name}${org.parent?.name ? `\n${org.parent.name}` : ''}` : sampleUser ? `${sampleUser.orgUnit?.name}${sampleUser.orgUnit?.parent?.name ? `\n${sampleUser.orgUnit.parent.name}` : ''}` : "Group";
                    return (
                      <span key={id} style={{ whiteSpace: 'pre-line', background: 'rgba(168, 85, 247, 0.3)', color: '#d8b4fe', padding: '0.2rem 0.6rem', borderRadius: '12px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '4px', border: '1px solid rgba(168, 85, 247, 0.5)' }}>
                        🎫 {String(gName)}
                        <button type="button" onClick={() => setAssigneeGroups(prev => prev.filter(x => x !== id))} style={{ background: 'none', border: 'none', color: '#e9d5ff', cursor: 'pointer', padding: 0 }}>×</button>
                      </span>
                    );
                  })}
                  {assignees.map(id => {
                    const u = users.find(x => x.id === id);
                    return u ? (
                      <span key={id} style={{ background: 'rgba(249, 115, 22, 0.3)', color: '#fb923c', padding: '0.2rem 0.6rem', borderRadius: '12px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        {u.name}
                        <button type="button" onClick={() => setAssignees(prev => prev.filter(x => x !== id))} style={{ background: 'none', border: 'none', color: '#fdba74', cursor: 'pointer', padding: 0 }}>×</button>
                      </span>
                    ) : null;
                  })}
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
            <div className={styles.inputGroup}>
              <label>{t.modal.createTask.dueDateLabel}</label>
              <input 
                type="date" 
                value={dueDate} 
                onChange={(e) => setDueDate(e.target.value)} 
                onClick={(e) => {
                  try {
                    (e.target as HTMLInputElement).showPicker();
                  } catch (err) {}
                }}
              />
            </div>
            
            <div className={styles.inputGroup}>
              <label>{t.modal.createTask.estHoursLabel}</label>
              <input 
                type="number" 
                min="0"
                step="0.5"
                placeholder={`${t.modal.createTask.estHoursPlaceholder} (Optional)`}
                value={estimatedHours} 
                onChange={(e) => setEstimatedHours(e.target.value)} 
              />
            </div>
          </div>

          <div className={styles.inputGroup}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.9rem', width: 'fit-content' }}>
              <input 
                type="checkbox" 
                checked={isPrivate}
                onChange={(e) => setIsPrivate(e.target.checked)}
              />
              {t.modal.createTask.makePrivate}
            </label>
          </div>

          <div className={styles.actions}>
            <button type="button" onClick={onClose} className={styles.cancelBtn}>{t.modal.createTask.cancel}</button>
            <button type="submit" disabled={loading} className={styles.submitBtn}>
              {loading ? t.modal.createTask.creating : t.modal.createTask.createTaskBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

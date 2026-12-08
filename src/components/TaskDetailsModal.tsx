"use client";

import { useState, useEffect, useMemo, useDeferredValue } from "react";
import styles from "./modal.module.css";
import { useSession } from "next-auth/react";
import { normalizeSearch } from "@/lib/stringUtils";

interface Task {
  id: string;
  title: string;
  _count?: { comments: number };
  description: string | null;
  status: string;
  taskType?: string;
  priority: string;
  dueDate: string | null;
  pendingDueDate?: string | null;
  extensionRequestedBy?: string | null;
  estimatedHours?: number | null;
  loggedHours?: number | null;
  isArchived?: boolean;
  isPrivate?: boolean;
  assignees: { id: string; name: string }[];
  assigneeGroups?: { id: string; name: string }[];
  creator: { id: string; name: string; orgUnit?: { name: string } } | null;
  blockedBy?: { id: string; title: string; status: string }[];
  pendingDurationMs?: number;
  inProgressDurationMs?: number;
  reviewDurationMs?: number;
  isTimerRunning?: boolean;
  timerStartedAt?: string | null;
  isBlocked?: boolean;
  boards?: { id: string; name: string }[];
}

interface MiniTask {
  id: string;
  title: string;
}

interface Comment {
  id: string;
  content: string;
  createdAt: string;
  user: { name: string; role: string };
}

interface TaskDetailsModalProps {
  task: Task;
  accessContext?: "general" | "board" | "calendar";
  onClose: () => void;
  onUpdate: (updatedTask: Task) => void;
}

const COLUMNS = ["Pending", "In Progress", "External Review", "Review", "Done"];

import RichTextEditor from "./RichTextEditor";
import SubtaskList from "./SubtaskList";
import TaskAttachments from "./TaskAttachments";
import ActivityLog from "./ActivityLog";
import { sanitizeHtml } from "@/lib/sanitizer";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import richTextStyles from "./richtext.module.css";

function TaskDescriptionEditor({
  description,
  isEditing,
  onStartEdit,
  onCancel,
  onSave,
  allowedUserIds,
  allowedGroupIds,
  taskMentionPool,
  labels,
}: {
  description: string | null;
  isEditing: boolean;
  onStartEdit: () => void;
  onCancel: () => void;
  onSave: (value: string) => void;
  allowedUserIds?: string[];
  allowedGroupIds?: string[];
  taskMentionPool?: { users?: { id: string; name: string }[]; groups?: { id: string; name: string }[] };
  labels: {
    title: string;
    edit: string;
    cancel: string;
    save: string;
    noDescription: string;
  };
}) {
  const [draft, setDraft] = useState(description || "");

  useEffect(() => {
    if (!isEditing) {
      setDraft(description || "");
    }
  }, [description, isEditing]);

  return (
    <div className={`${styles.descSection} ${styles.sectionZone}`}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
        <h3 style={{ margin: 0 }}>{labels.title}</h3>
        {!isEditing ? (
          <button onClick={onStartEdit} style={{ background: 'none', border: 'none', color: '#f97316', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 'bold' }}>{labels.edit}</button>
        ) : (
          <div style={{ display: 'flex', gap: '0.5rem' }}>
             <button onClick={onCancel} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '0.85rem' }}>{labels.cancel}</button>
             <button onClick={() => onSave(draft)} style={{ background: '#f97316', border: 'none', color: 'white', cursor: 'pointer', fontSize: '0.85rem', padding: '0.2rem 0.6rem', borderRadius: '4px' }}>{labels.save}</button>
          </div>
        )}
      </div>
      <RichTextEditor
        readOnly={!isEditing}
        value={isEditing ? draft : (description || `<p>${labels.noDescription}</p>`)}
        onChange={setDraft}
        allowedUserIds={allowedUserIds}
        allowedGroupIds={allowedGroupIds}
        taskMentionPool={taskMentionPool}
      />
    </div>
  );
}

function TaskCommentComposer({
  loading,
  placeholder,
  sendLabel,
  allowedUserIds,
  allowedGroupIds,
  taskMentionPool,
  onSubmitComment,
}: {
  loading: boolean;
  placeholder: string;
  sendLabel: string;
  allowedUserIds?: string[];
  allowedGroupIds?: string[];
  taskMentionPool?: { users?: { id: string; name: string }[]; groups?: { id: string; name: string }[] };
  onSubmitComment: (value: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState("");
  const isEmpty = draft.replace(/<[^>]*>/g, "").trim() === "";

  const handleSubmit = async () => {
    if (loading || isEmpty) return;
    const didSave = await onSubmitComment(draft);
    if (didSave) {
      setDraft("");
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void handleSubmit();
      }}
      className={styles.commentForm}
      style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}
    >
      <RichTextEditor
        value={draft}
        onChange={setDraft}
        onSubmit={() => {
          void handleSubmit();
        }}
        placeholder={placeholder}
        allowedUserIds={allowedUserIds}
        allowedGroupIds={allowedGroupIds}
        taskMentionPool={taskMentionPool}
      />
      <button type="submit" disabled={loading || isEmpty} className={styles.commentBtn}>
        {loading ? "..." : sendLabel}
      </button>
    </form>
  );
}

export default function TaskDetailsModal({
  task,
  accessContext = "general",
  onClose,
  onUpdate,
}: TaskDetailsModalProps) {
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(task.title);
  const [status, setStatus] = useState(task.status);
  const [priority, setPriority] = useState(task.priority);
  const [taskType, setTaskType] = useState(task.taskType || "KPI");
  const [isPrivate, setIsPrivate] = useState<boolean>(Boolean(task.isPrivate));
  const [estimatedHours, setEstimatedHours] = useState(task.estimatedHours || 0);
  const [loggedHours, setLoggedHours] = useState(task.loggedHours || 0);
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(false);
  const [availableTasks, setAvailableTasks] = useState<MiniTask[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [orgUnits, setOrgUnits] = useState<any[]>([]);
  const [myBoards, setMyBoards] = useState<any[]>([]);
  const [showBoardSelect, setShowBoardSelect] = useState(false);
  const [showBlockerSelect, setShowBlockerSelect] = useState(false);
  const [showAssigneeSelect, setShowAssigneeSelect] = useState(false);
  const [assigneeSearch, setAssigneeSearch] = useState("");
  const [isEditingDesc, setIsEditingDesc] = useState(false);
  const { data: session } = useSession();
  const { t } = useLanguage();
  const taskContextQuery = accessContext !== "general" ? `?context=${accessContext}` : "";
  const buildTaskUrl = (suffix: string = "") => `/api/tasks/${task.id}${suffix}${taskContextQuery}`;
  const canEditTitle = session?.user?.id === task.creator?.id;
  const deferredAssigneeSearch = useDeferredValue(assigneeSearch);
  const normalizedAssigneeSearch = useMemo(
    () => normalizeSearch(deferredAssigneeSearch),
    [deferredAssigneeSearch]
  );

  const formatDuration = (seconds: number | undefined) => {
     if (!seconds) return "0h 0m";
     const totalMin = Math.floor(seconds / 60);
     if (totalMin === 0) return "Just now";
     const hours = Math.floor(totalMin / 60);
     const days = Math.floor(hours / 24);
     const rHours = hours % 24;
     const rMins = totalMin % 60;
     
     if (days > 0) return `${days}d ${rHours}h`;
     return `${hours}h ${rMins}m`;
  };

  useEffect(() => {
    if (!isEditingTitle) {
      setTitleDraft(task.title);
    }
  }, [task.title, isEditingTitle]);

  useEffect(() => {
    fetch(buildTaskUrl("/comments"))
      .then((res) => res.json())
      .then((data) => setComments(Array.isArray(data) ? data : []));

    // Use /api/directory (full member list) so the assignee picker can offer users from any
    // org unit, not just the caller's mentionable tree. The mention popup keeps using the
    // narrower /api/users?scope=mention so @-tagging stays org-scoped.
    fetch(`/api/directory`)
      .then(res => res.ok ? res.json() : null)
      .then(data => setUsers(Array.isArray(data?.members) ? data.members : []));

    fetch(`/api/orgs?scope=mention`)
      .then(res => res.json())
      .then(data => setOrgUnits(Array.isArray(data) ? data : []));

  }, [task.id, accessContext]);

  useEffect(() => {
    if (!showBlockerSelect || availableTasks.length > 0) return;
    fetch(`/api/tasks${accessContext !== "general" ? `?context=${accessContext}` : ""}`)
      .then(res => res.json())
      .then(data => {
         if (Array.isArray(data)) {
           setAvailableTasks(data.filter((item: any) => item.id !== task.id));
         }
      });
  }, [showBlockerSelect, availableTasks.length, accessContext, task.id]);

  useEffect(() => {
    if (!showBoardSelect || myBoards.length > 0) return;
    fetch(`/api/boards`)
      .then(res => res.json())
      .then(data => setMyBoards(Array.isArray(data) ? data : []));
  }, [showBoardSelect, myBoards.length]);

  const [activeAssigneeIds, setActiveAssigneeIds] = useState<string[] | undefined>(() => {
    const allowed = new Set<string>();
    task.assignees.forEach(a => allowed.add(a.id));
    if (task.creator?.id) allowed.add(task.creator.id);
    return Array.from(allowed);
  });
  const [activeGroupIds, setActiveGroupIds] = useState<string[]>(() => {
    return task.assigneeGroups?.map(g => g.id) || [];
  });
  const [activityTick, setActivityTick] = useState(0);

  useEffect(() => {
    const allowed = new Set<string>();
    const allowedGroups = new Set<string>();
    
    task.assignees.forEach(a => allowed.add(a.id));
    if (task.creator?.id) allowed.add(task.creator.id);
    orgUnits.forEach((org: any) => allowedGroups.add(org.id));

    if (users.length > 0) {
      if (task.assigneeGroups) {
         task.assigneeGroups.forEach(g => {
            users.forEach(u => {
               if (u.orgUnit?.name === g.name || u.orgUnit?.id === g.id) {
                  allowed.add(u.id);
               }
            });
         });
      }
    }
    
    // Safety: If the current user is an Admin, they should always be allowed to mention
    if (session?.user?.role === "Admin" && session.user.id) {
      allowed.add(session.user.id);
    }

    setActiveAssigneeIds(Array.from(allowed));
    setActiveGroupIds(Array.from(allowedGroups));
  }, [users, orgUnits, task, session?.user]);

  // Pool of users/groups already attached to this task. Passed to RichTextEditor so the
  // @-mention popup always includes task collaborators, even cross-org ones the actor's
  // directory call would otherwise exclude.
  const taskMentionPool = useMemo(() => {
    const userMap = new Map();
    task.assignees.forEach((a) => userMap.set(a.id, { id: a.id, name: a.name }));
    if (task.creator?.id) userMap.set(task.creator.id, { id: task.creator.id, name: task.creator.name });
    
    const users = Array.from(userMap.values());
    const groups = (task.assigneeGroups || []).map((g) => ({ id: g.id, name: g.name }));
    return { users, groups };
  }, [task.assignees, task.creator?.id, task.creator?.name, task.assigneeGroups]);

  const assignedUserIds = useMemo(() => new Set(task.assignees.map((assignee) => assignee.id)), [task.assignees]);
  const assignedGroupIds = useMemo(
    () => new Set(task.assigneeGroups?.map((group) => group.id) || []),
    [task.assigneeGroups]
  );
  const knownOrgUnitIds = useMemo(() => new Set(orgUnits.map((org: any) => org.id)), [orgUnits]);

  const assigneeOptionSections = useMemo(() => {
    return orgUnits.flatMap((org: any) => {
      const groupMatches = normalizeSearch(String(org.name)).includes(normalizedAssigneeSearch);
      const matchingUsers = users.filter((user: any) => {
        if (assignedUserIds.has(user.id) || user.orgUnit?.id !== org.id) return false;
        return groupMatches || normalizeSearch(String(user.name)).includes(normalizedAssigneeSearch);
      });

      const groupCanBeAdded = !assignedGroupIds.has(org.id);
      if (!groupCanBeAdded && matchingUsers.length === 0 && !groupMatches) {
        return [];
      }

      return [{ org, groupMatches, groupCanBeAdded, matchingUsers }];
    });
  }, [orgUnits, users, assignedUserIds, assignedGroupIds, normalizedAssigneeSearch]);

  const unassignedAssigneeOptions = useMemo(() => {
    return users.filter((user: any) => {
      if (assignedUserIds.has(user.id)) return false;
      if (user.orgUnit?.id && knownOrgUnitIds.has(user.orgUnit.id)) return false;
      return normalizeSearch(String(user.name)).includes(normalizedAssigneeSearch);
    });
  }, [users, assignedUserIds, knownOrgUnitIds, normalizedAssigneeSearch]);

  const handleAddBlocker = async (blockerId: string) => {
    if (!blockerId) return;
    try {
      const res = await fetch(buildTaskUrl(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addBlockerId: blockerId })
      });
      if (res.ok) {
        const updated = await res.json();
        onUpdate(updated);
        setShowBlockerSelect(false);
      }
    } catch(e) {}
  };

  const handleToggleBoard = async (boardId: string, isRemoving: boolean) => {
    try {
      const res = await fetch(buildTaskUrl(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isRemoving ? { removeBoardId: boardId } : { addBoardId: boardId })
      });
      if (res.ok) {
        onUpdate(await res.json());
      }
    } catch(e) {}
  };

  const handleRemoveBlocker = async (blockerId: string) => {
    try {
      const res = await fetch(buildTaskUrl(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ removeBlockerId: blockerId })
      });
      if (res.ok) {
        const updated = await res.json();
        onUpdate(updated);
      }
    } catch(e) {}
  };

  const handleUpdate = async (updates: any) => {
    try {
      const res = await fetch(buildTaskUrl(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      if (res.ok) {
        const updatedTask = await res.json();
        onUpdate(updatedTask);
      }
    } catch (e) {}
  };

  const handleAddAssignee = async (val: string) => {
    if (!val) return;
    
    let updatedAssigneeIds = task.assignees.map(a => a.id);
    let updatedGroupIds = task.assigneeGroups?.map(g => g.id) || [];
    
    if (val.startsWith("GROUP_")) {
      updatedGroupIds.push(val.replace("GROUP_", ""));
    } else {
      updatedAssigneeIds.push(val);
    }
    
    try {
      const res = await fetch(buildTaskUrl(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assigneeIds: updatedAssigneeIds, assigneeGroupIds: updatedGroupIds }),
      });
      if (res.ok) {
        const updated = await res.json();
        onUpdate(updated);
        setShowAssigneeSelect(false);
      }
    } catch (e) {}
  };

  const handleRemoveAssignee = async (id: string, isGroup: boolean) => {
    let updatedAssigneeIds = task.assignees.map(a => a.id);
    let updatedGroupIds = task.assigneeGroups?.map(g => g.id) || [];
    
    if (isGroup) {
      updatedGroupIds = updatedGroupIds.filter(gId => gId !== id);
    } else {
      updatedAssigneeIds = updatedAssigneeIds.filter(aId => aId !== id);
    }
    
    try {
      const res = await fetch(buildTaskUrl(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assigneeIds: updatedAssigneeIds, assigneeGroupIds: updatedGroupIds }),
      });
      if (res.ok) {
        const updated = await res.json();
        onUpdate(updated);
      }
    } catch (e) {}
  };


  const handleSaveDescription = async (nextDescription: string) => {
    setIsEditingDesc(false);
    if (nextDescription === (task.description || "")) return;

    try {
      const res = await fetch(buildTaskUrl(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: nextDescription }),
      });
      if (res.ok) {
        const updated = await res.json();
        onUpdate(updated);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleSaveTitle = async () => {
    const nextTitle = titleDraft.trim();
    if (!canEditTitle) return;
    if (!nextTitle || nextTitle === task.title) {
      setIsEditingTitle(false);
      setTitleDraft(task.title);
      return;
    }

    try {
      const res = await fetch(buildTaskUrl(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: nextTitle }),
      });
      if (res.ok) {
        onUpdate(await res.json());
        setIsEditingTitle(false);
        return;
      }
      const err = await res.json().catch(() => null);
      alert(err?.error || "Failed to update title");
    } catch (e) {
      console.error(e);
      alert("Failed to update title");
    }
  };

  const handleStatusChange = async (newStatus: string) => {
    if (task.status === "Pending" && newStatus !== "Pending" && task.blockedBy?.some(b => b.status !== "Done")) {
      alert(t.board.alerts.waterfallLock);
      return; // Reject 
    }
    
    setStatus(newStatus);
    try {
      const res = await fetch(buildTaskUrl(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (res.ok) {
        const updated = await res.json();
        onUpdate(updated);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleTimeChange = async (field: "estimatedHours" | "loggedHours", value: string) => {
    const numValue = Number(value);
    if (field === "estimatedHours") setEstimatedHours(numValue);
    if (field === "loggedHours") setLoggedHours(numValue);
    
    try {
      const res = await fetch(buildTaskUrl(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: numValue }),
      });
      if (res.ok) {
        const updated = await res.json();
        onUpdate(updated);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handlePriorityChange = async (newPriority: string) => {
    setPriority(newPriority);
    try {
      const res = await fetch(buildTaskUrl(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ priority: newPriority }),
      });
      if (res.ok) {
        const updated = await res.json();
        onUpdate(updated);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleVisibilityChange = async (newIsPrivate: boolean) => {
    const previous = isPrivate;
    setIsPrivate(newIsPrivate);
    try {
      const res = await fetch(buildTaskUrl(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPrivate: newIsPrivate }),
      });
      if (res.ok) {
        const updated = await res.json();
        onUpdate(updated);
      } else {
        // Roll back the toggle on server-side rejection so the UI matches reality.
        setIsPrivate(previous);
      }
    } catch (e) {
      console.error(e);
      setIsPrivate(previous);
    }
  };
  const handleTaskTypeChange = async (newType: string) => {
    setTaskType(newType);
    try {
      const res = await fetch(buildTaskUrl(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskType: newType }),
      });
      if (res.ok) {
        const updated = await res.json();
        onUpdate(updated);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleDueDateChange = async (newDate: string) => {
    try {
      const res = await fetch(buildTaskUrl(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dueDate: newDate }),
      });
      if (res.ok) {
        const updated = await res.json();
        onUpdate(updated);
      } else {
        const err = await res.json();
        alert(err.error || "Failed to update date");
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleRequestExtension = async (newDate: string) => {
    if (!newDate) return;
    try {
      const res = await fetch(buildTaskUrl(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pendingDueDate: newDate }),
      });
      if (res.ok) onUpdate(await res.json());
    } catch (e) { console.error(e); }
  };

  const handleApproveExtension = async () => {
    try {
      const res = await fetch(buildTaskUrl(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approveExtension: true }),
      });
      if (res.ok) onUpdate(await res.json());
    } catch (e) { console.error(e); }
  };

  const handleRejectExtension = async () => {
    try {
      const res = await fetch(buildTaskUrl(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rejectExtension: true }),
      });
      if (res.ok) onUpdate(await res.json());
    } catch (e) { console.error(e); }
  };

  const handleToggleTimer = async () => {
    try {
      const res = await fetch(buildTaskUrl("/timer"), { method: "POST" });
      if (res.ok) onUpdate(await res.json());
    } catch (e) { console.error(e); }
  };

  const handleToggleBlocker = async () => {
    try {
      const res = await fetch(buildTaskUrl("/blocker"), { method: "POST" });
      if (res.ok) onUpdate(await res.json());
    } catch (e) { console.error(e); }
  };

  const handleToggleArchive = async () => {
    const action = task.isArchived ? "restore" : "archive";
    if (!confirm(`${t.board.alerts.deleteConfirm} ${action}?`)) return;
    try {
      const res = await fetch(buildTaskUrl(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isArchived: !task.isArchived }),
      });
      if (res.ok) {
        onUpdate(await res.json());
        onClose();
      }
    } catch (e) { console.error(e); }
  };

  const handleAddComment = async (content: string) => {
    if (!content.trim()) return false;
    setLoading(true);
    try {
      const res = await fetch(buildTaskUrl("/comments"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      if (res.ok) {
        const added = await res.json();
        setComments([...comments, added]);
        return true;
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
    return false;
  };

  const canApprove = session?.user?.role === "Admin" || session?.user?.id === task.creator?.id;

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={`${styles.modal} ${styles.largeModal}`} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header} style={{ alignItems: 'center', gap: '0.75rem', paddingBottom: '0.9rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, flex: 1 }}>
            {isEditingTitle ? (
              <>
                <input
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleSaveTitle();
                    } else if (e.key === "Escape") {
                      setIsEditingTitle(false);
                      setTitleDraft(task.title);
                    }
                  }}
                  autoFocus
                  style={{ flex: 1, minWidth: 0, background: 'rgba(0,0,0,0.2)', border: '1px solid #f97316', color: 'white', padding: '0.35rem 0.55rem', borderRadius: '0.4rem', fontSize: '1.1rem', fontWeight: 600 }}
                />
                <button onClick={() => void handleSaveTitle()} style={{ background: 'none', border: 'none', color: '#22c55e', cursor: 'pointer', fontSize: '0.9rem', fontWeight: 700, minHeight: '32px' }}>Save</button>
                <button onClick={() => { setIsEditingTitle(false); setTitleDraft(task.title); }} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '0.9rem', minHeight: '32px' }}>Cancel</button>
              </>
            ) : (
              <>
                <h2 style={{ fontSize: '1.25rem', margin: 0, minWidth: 0, overflowWrap: 'anywhere' }}>{task.title}</h2>
                {canEditTitle && (
                  <button
                    type="button"
                    onClick={() => setIsEditingTitle(true)}
                    aria-label="Edit task title"
                    title="Edit task title"
                    style={{ background: 'none', border: 'none', color: '#f97316', cursor: 'pointer', fontSize: '1rem', lineHeight: 1, padding: '0.25rem', minHeight: '32px' }}
                  >
                    ✎
                  </button>
                )}
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className={styles.closeBtn}
            style={{ minHeight: '36px', width: '36px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
          >
            ✕
          </button>
        </div>

        <div className={styles.detailsContent}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', width: '100%' }}>
            {/* Top Row: Dropdown + Start Work */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              <select 
                value={status} 
                onChange={(e) => handleStatusChange(e.target.value)}
                className={styles.statusBadge}
                style={{ width: '100%', boxSizing: 'border-box' }}
              >
                {COLUMNS.map(col => {
                   const isDone = col === "Done";
                   return <option key={col} value={col} disabled={isDone && !canApprove}>{col}</option>;
                })}
              </select>
              
              <button 
                onClick={handleToggleTimer}
                style={{
                  padding: '8px', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.85rem',
                  background: task.isTimerRunning ? 'rgba(239, 68, 68, 0.2)' : 'rgba(249, 115, 22, 0.2)',
                  color: task.isTimerRunning ? '#ef4444' : '#f97316',
                  border: task.isTimerRunning ? '1px solid #ef4444' : '1px solid #f97316',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px'
                }}
              >
                {task.isTimerRunning ? t.modal.taskDetails.pauseTimer : t.modal.taskDetails.startWork}
              </button>
            </div>

            {/* Bottom Row: Flag + Close */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              <button 
                onClick={handleToggleBlocker}
                style={{
                  padding: '8px', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.85rem',
                  background: task.isBlocked ? 'rgba(239, 68, 68, 0.8)' : 'rgba(71, 85, 105, 0.2)',
                  color: task.isBlocked ? 'white' : '#cbd5e1',
                  border: task.isBlocked ? '1px solid #ef4444' : '1px solid #475569',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px'
                }}
              >
                {task.isBlocked ? t.modal.taskDetails.activeBlocker : t.modal.taskDetails.flagBlocker}
              </button>
              
              <button 
                onClick={onClose}
                style={{
                  padding: '8px', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.85rem',
                  background: 'rgba(148, 163, 184, 0.2)', color: '#94a3b8', border: '1px solid #64748b',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px'
                }}
              >
                {t.modal.taskDetails.closePanel}
              </button>
            </div>
            
            {/* Conditional Archive Button */}
            {(task.status === "Done" || task.isArchived) && (
              <button 
                onClick={handleToggleArchive}
                style={{
                  padding: '8px', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.85rem', width: '100%', marginTop: '0.25rem',
                  background: task.isArchived ? 'rgba(16, 185, 129, 0.2)' : 'rgba(245, 158, 11, 0.2)', 
                  color: task.isArchived ? '#10b981' : '#f59e0b', 
                  border: task.isArchived ? '1px solid #10b981' : '1px solid #f59e0b'
                }}
              >
                {task.isArchived ? t.modal.taskDetails.restoreTask : t.modal.taskDetails.archiveTask}
              </button>
            )}
          </div>

          {/* QA Required Banner */}
          {status === "Review" && canApprove && (
            <div style={{ background: 'rgba(234, 179, 8, 0.1)', border: '1px solid rgba(234, 179, 8, 0.4)', borderRadius: '8px', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem', alignItems: 'center' }}>
              <div style={{ color: '#fde047', fontWeight: 'bold', fontSize: '1rem', textAlign: 'center' }}>
                 {t.modal.taskDetails.qaApprovalRequired}
                 <div style={{ fontSize: '0.82rem', color: '#fef08a', marginTop: '0.2rem', fontWeight: 'normal' }}>
                    {t.modal.taskDetails.qaApprovalDesc}
                 </div>
              </div>
               <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', width: '100%', justifyContent: 'center' }}>
                 <button 
                   onClick={() => handleStatusChange("Done")}
                   style={{ flex: '1 1 130px', maxWidth: '200px', background: '#10b981', color: 'white', padding: '0.75rem', borderRadius: '4px', border: 'none', fontWeight: 'bold', cursor: 'pointer', boxShadow: '0 4px 6px -1px rgba(16, 185, 129, 0.4)' }}
                 >
                   {t.modal.taskDetails.approveAndClose}
                 </button>
                 <button 
                   onClick={() => handleStatusChange("In Progress")}
                   style={{ flex: '1 1 130px', maxWidth: '200px', background: '#ef4444', color: 'white', padding: '0.75rem', borderRadius: '4px', border: 'none', fontWeight: 'bold', cursor: 'pointer', boxShadow: '0 4px 6px -1px rgba(239, 68, 68, 0.4)' }}
                 >
                   {t.modal.taskDetails.rejectNeedsWork}
                 </button>
               </div>
            </div>
          )}
          <div className={styles.mainInfo}>
            <TaskDescriptionEditor
              description={task.description}
              isEditing={isEditingDesc}
              onStartEdit={() => setIsEditingDesc(true)}
              onCancel={() => setIsEditingDesc(false)}
              onSave={(value) => {
                void handleSaveDescription(value);
              }}
              allowedUserIds={activeAssigneeIds}
              allowedGroupIds={activeGroupIds}
              taskMentionPool={taskMentionPool}
              labels={{
                title: t.modal.taskDetails.description,
                edit: t.modal.taskDetails.edit,
                cancel: t.modal.taskDetails.cancel,
                save: t.modal.taskDetails.save,
                noDescription: t.modal.taskDetails.noDescription,
              }}
            />

            <div className={styles.sectionZone}>
              <SubtaskList taskId={task.id} allowedUserIds={activeAssigneeIds} allowedGroupIds={activeGroupIds} taskMentionPool={taskMentionPool} accessContext={accessContext} />
            </div>
            
            <div className={styles.sectionZone}>
              <TaskAttachments taskId={task.id} onUpload={() => setActivityTick(t => t + 1)} accessContext={accessContext} />
            </div>

            <div className={`${styles.commentsSection} ${styles.sectionZone}`}>
              <h3>{t.modal.taskDetails.comments}</h3>
              <div className={styles.commentsList}>
                {comments.map((comment) => (
                  <div key={comment.id} className={styles.commentItem}>
                    <div className={styles.commentHeader}>
                      <strong>{comment.user.name}</strong> 
                      <span className={styles.commentTime}>
                        {new Date(comment.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <div
                      className={`${styles.commentContent} ${richTextStyles.renderedContent}`}
                      dangerouslySetInnerHTML={{ __html: sanitizeHtml(comment.content) }}
                    />
                  </div>
                ))}
              </div>

              <TaskCommentComposer
                loading={loading}
                placeholder={t.modal.taskDetails.dropComment}
                sendLabel={t.modal.taskDetails.send}
                allowedUserIds={activeAssigneeIds}
                allowedGroupIds={activeGroupIds}
                taskMentionPool={taskMentionPool}
                onSubmitComment={handleAddComment}
              />
            </div>

            <div className={styles.sectionZone}>
              <ActivityLog taskId={task.id} refreshTrigger={activityTick} accessContext={accessContext} />
            </div>
          </div>

          <div className={styles.sideInfo}>
            <div style={{ marginBottom: '1rem', color: '#94a3b8', fontWeight: 'bold' }}>{t.modal.taskDetails.taskConfig}</div>
            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>{t.modal.taskDetails.priority}</span>
              <select 
                value={priority} 
                onChange={(e) => handlePriorityChange(e.target.value)}
                style={{ background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.1)', color: 'white', padding: '0.5rem', borderRadius: '0.25rem', outline: 'none' }}
              >
                <option value="Low">{t.board.taskCard.priority.low}</option>
                <option value="Medium">{t.board.taskCard.priority.medium}</option>
                <option value="High">{t.board.taskCard.priority.high}</option>
              </select>
            </div>
            
            {(session?.user?.role === "Admin" || session?.user?.id === task.creator?.id) && (
            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>{t.modal.taskDetails.gamificationType}</span>
              <select 
                value={taskType} 
                onChange={(e) => handleTaskTypeChange(e.target.value)}
                style={{ background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.4)', color: '#10b981', padding: '0.5rem', borderRadius: '0.25rem', outline: 'none' }}
              >
                <option value="KPI">{t.modal.taskDetails.kpi}</option>
                <option value="Administrative">{t.modal.taskDetails.administrative}</option>
                <option value="Personal">{t.modal.taskDetails.personal}</option>
              </select>
            </div>
            )}
            {(session?.user?.role === "Admin" || session?.user?.id === task.creator?.id) && (
            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>Visibility</span>
              <select
                value={isPrivate ? "private" : "public"}
                onChange={(e) => handleVisibilityChange(e.target.value === "private")}
                style={{ background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.1)', color: 'white', padding: '0.5rem', borderRadius: '0.25rem', outline: 'none' }}
              >
                <option value="public">🌐 Public</option>
                <option value="private">🔒 Private</option>
              </select>
            </div>
            )}
            <div className={styles.metaItem} style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', marginBottom: '0.2rem' }}>
                <span className={styles.metaLabel}>{t.modal.taskDetails.assignees}</span>
                {!showAssigneeSelect && (
                  <button onClick={() => setShowAssigneeSelect(true)} style={{ background: 'none', border: 'none', color: '#f97316', cursor: 'pointer', fontSize: '0.8rem' }}>{t.modal.taskDetails.add}</button>
                )}
              </div>
              
              {showAssigneeSelect && (
                <div style={{ width: '100%', marginBottom: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', position: 'relative' }}>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                     <input 
                       autoFocus
                       placeholder={t.modal.taskDetails.searchAssignee}
                       value={assigneeSearch}
                       onChange={e => setAssigneeSearch(e.target.value)}
                       style={{ width: '100%', background: 'rgba(0,0,0,0.2)', border: '1px solid #f97316', color: 'white', padding: '0.4rem', borderRadius: '0.25rem', outline: 'none' }}
                     />
                     <button onClick={() => { setShowAssigneeSelect(false); setAssigneeSearch(""); }} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}>✖</button>
                  </div>
                  
                  <div style={{ width: '100%', background: '#1e293b', border: '1px solid #334155', borderRadius: '4px', maxHeight: '200px', overflowY: 'auto', zIndex: 50, boxShadow: '0 10px 15px -3px rgba(0,0,0,0.5)' }}>
                     {assigneeOptionSections.map(({ org, groupMatches, groupCanBeAdded, matchingUsers }) => (
                        <div key={org.id}>
                          {groupMatches && groupCanBeAdded && (
                             <div 
                               onClick={() => {
                                 if (!task) return;
                                 const newGroups = [...(task.assigneeGroups || []).map(g => g.id), org.id];
                                 handleUpdate({ assigneeGroupIds: newGroups });
                                 setShowAssigneeSelect(false);
                                 setAssigneeSearch("");
                               }}
                               style={{ padding: '0.5rem', paddingLeft: `${(org.level - 1) * 1.5}rem`, cursor: 'pointer', background: 'rgba(168, 85, 247, 0.1)', color: '#d8b4fe', fontWeight: 'bold', borderBottom: '1px solid rgba(255,255,255,0.05)' }}
                             >
                               🎫 {t.modal.taskDetails.tagAll} {String(org.name)}
                             </div>
                          )}
                          {matchingUsers.map((u: any) => (
                             <div 
                               key={u.id}
                               onClick={() => {
                                 if (!task) return;
                                 const newAssignees = [...(task.assignees || []).map(a => a.id), u.id];
                                 handleUpdate({ assigneeIds: newAssignees });
                                 setShowAssigneeSelect(false);
                                 setAssigneeSearch("");
                               }}
                               style={{ padding: '0.5rem', paddingLeft: `${((org.level - 1) * 1.5) + 1}rem`, cursor: 'pointer', color: '#e2e8f0', display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.02)' }}
                             >
                               <span>{u.name}</span>
                               <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{String(org.name)}</span>
                             </div>
                          ))}
                        </div>
                     ))}
                     {unassignedAssigneeOptions.length > 0 && (
                        <div key="unassigned-users">
                          {unassignedAssigneeOptions.map((u: any) => (
                             <div 
                               key={u.id}
                               onClick={() => {
                                 if (!task) return;
                                 const newAssignees = [...(task.assignees || []).map(a => a.id), u.id];
                                 handleUpdate({ assigneeIds: newAssignees });
                                 setShowAssigneeSelect(false);
                                 setAssigneeSearch("");
                               }}
                               style={{ padding: '0.5rem', paddingLeft: '1rem', cursor: 'pointer', color: '#e2e8f0', display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.02)' }}
                             >
                               <span>{u.name}</span>
                               <span style={{ fontSize: '0.75rem', color: '#64748b' }}>No Unit</span>
                             </div>
                          ))}
                        </div>
                     )}
                    </div>
                </div>
              )}

              <div className={styles.metaValue} style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                {task.assigneeGroups && task.assigneeGroups.map(g => (
                  <span key={g.id} style={{ fontSize: '0.8rem', background: 'rgba(168, 85, 247, 0.2)', padding: '2px 6px', borderRadius: '4px', color: '#d8b4fe', border: '1px solid rgba(168, 85, 247, 0.5)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    🎫 {g.name}
                    {session?.user && (session.user.id === task.creator?.id || session.user.role === "Admin") && (
                      <button onClick={() => handleRemoveAssignee(g.id, true)} style={{ background: 'none', border: 'none', color: '#e9d5ff', cursor: 'pointer', padding: 0 }}>×</button>
                    )}
                  </span>
                ))}
                {task.assignees && task.assignees.length > 0 
                  ? task.assignees.map(a => (
                     <span key={a.id} style={{ fontSize: '0.8rem', background: 'rgba(249, 115, 22, 0.2)', padding: '2px 6px', borderRadius: '4px', color: '#fb923c', display: 'flex', alignItems: 'center', gap: '4px' }}>
                       {a.name}
                       {session?.user && (session.user.id === task.creator?.id || session.user.role === "Admin") && (
                         <button onClick={() => handleRemoveAssignee(a.id, false)} style={{ background: 'none', border: 'none', color: '#fdba74', cursor: 'pointer', padding: 0 }}>×</button>
                       )}
                     </span>
                   )) 
                  : (!task.assigneeGroups || task.assigneeGroups.length === 0) && t.board.filters.unassigned}
              </div>
            </div>

            <div className={styles.metaItem} style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
               <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', marginBottom: '0.2rem' }}>
                  <span className={styles.metaLabel}>{t.modal.taskDetails.personalBoards}</span>
                  {!showBoardSelect && (
                     <button onClick={() => setShowBoardSelect(true)} style={{ background: 'none', border: 'none', color: '#f97316', cursor: 'pointer', fontSize: '0.8rem' }}>{t.modal.taskDetails.manage}</button>
                  )}
               </div>
               
               {showBoardSelect && (
                  <div style={{ width: '100%', marginBottom: '0.5rem', background: '#1e293b', border: '1px solid #334155', borderRadius: '4px', overflow: 'hidden' }}>
                     {myBoards.length === 0 ? (
                        <div style={{ padding: '0.8rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.8rem' }}>
                           {t.modal.taskDetails.noBoards}
                        </div>
                     ) : (
                         myBoards.map(board => {
                            const isSelected = task.boards?.some(b => b.id === board.id);
                            return (
                              <div 
                                key={board.id}
                                onClick={() => {
                                   handleToggleBoard(board.id, !!isSelected);
                                   setShowBoardSelect(false);
                                }}
                                style={{ padding: '0.5rem', cursor: 'pointer', color: isSelected ? '#f97316' : '#e2e8f0', borderBottom: '1px solid rgba(255,255,255,0.02)', display: 'flex', justifyContent: 'space-between' }}
                              >
                                <span>📁 {board.name}</span>
                                {isSelected && <span>✓</span>}
                              </div>
                            );
                         })
                     )}
                     <div onClick={() => setShowBoardSelect(false)} style={{ padding: '0.5rem', textAlign: 'center', cursor: 'pointer', color: '#ef4444', borderTop: '1px solid rgba(255,255,255,0.05)' }}>{t.modal.taskDetails.close}</div>
                  </div>
               )}
               
               <div className={styles.metaValue} style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                 {(task.boards && task.boards.length > 0) ? task.boards.map(b => (
                    <span key={b.id} style={{ fontSize: '0.8rem', background: 'rgba(249, 115, 22, 0.2)', padding: '2px 6px', borderRadius: '4px', color: '#fb923c', border: '1px solid rgba(249, 115, 22, 0.5)' }}>
                       📁 {b.name}
                    </span>
                 )) : <span style={{ color: '#64748b', fontSize: '0.8rem' }}>{t.modal.taskDetails.none}</span>}
               </div>
            </div>

            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>{t.modal.taskDetails.creator}</span>
              <span className={styles.metaValue}>
                {task.creator?.name || t.modal.taskDetails.unknown}
                {task.creator?.orgUnit && ` (${task.creator.orgUnit.name})`}
              </span>
            </div>
            <div className={styles.metaItem} style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
              <span className={styles.metaLabel} style={{ marginBottom: '0.5rem' }}>{t.modal.taskDetails.dueDate}</span>
              
              {session?.user && (session.user.id === task.creator?.id || session.user.role === "Admin") ? (
                <>
                  {task.pendingDueDate && (
                    <div style={{ background: 'rgba(234, 179, 8, 0.1)', border: '1px solid #eab308', padding: '0.5rem', borderRadius: '4px', marginBottom: '0.5rem', width: '100%', fontSize: '0.85rem' }}>
                      <strong style={{ color: '#fef08a' }}>{t.modal.taskDetails.extensionRequested}</strong><br/>
                      {new Date(task.pendingDueDate).toLocaleDateString()}
                      <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                        <button onClick={handleApproveExtension} style={{ background: '#22c55e', border: 'none', color: 'white', padding: '0.2rem 0.5rem', borderRadius: '4px', cursor: 'pointer' }}>{t.modal.taskDetails.approve}</button>
                        <button onClick={handleRejectExtension} style={{ background: '#ef4444', border: 'none', color: 'white', padding: '0.2rem 0.5rem', borderRadius: '4px', cursor: 'pointer' }}>{t.modal.taskDetails.reject}</button>
                      </div>
                    </div>
                  )}
                  <input 
                    type="date" 
                    value={task.dueDate ? new Date(task.dueDate).toISOString().split('T')[0] : ""}
                    onChange={(e) => handleDueDateChange(e.target.value)}
                    style={{ background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.1)', color: 'white', padding: '0.4rem', borderRadius: '0.25rem', width: '100%', fontFamily: 'var(--eq-font-mono)', fontWeight: 600 }}
                  />
                </>
              ) : (
                <>
                  <span className={styles.metaValue} style={{ marginBottom: '0.5rem', display: 'block', fontFamily: 'var(--eq-font-mono)', fontWeight: 600 }}>
                    {task.dueDate ? new Date(task.dueDate).toLocaleDateString() : t.modal.taskDetails.none}
                  </span>
                  {!task.pendingDueDate ? (
                    <div style={{ width: '100%' }}>
                      <span className={styles.metaLabel} style={{ fontSize: '0.75rem', color: '#9ca3af' }}>{t.modal.taskDetails.requestExtension}</span>
                      <input 
                        type="date" 
                        onChange={(e) => handleRequestExtension(e.target.value)}
                        style={{ background: 'rgba(249, 115, 22, 0.1)', border: '1px solid rgba(249, 115, 22, 0.5)', color: 'white', padding: '0.3rem', borderRadius: '0.25rem', width: '100%', fontSize: '0.85rem', marginTop: '0.2rem', fontFamily: 'var(--eq-font-mono)', fontWeight: 600 }}
                      />
                    </div>
                  ) : (
                    <span style={{ fontSize: '0.8rem', color: '#eab308', background: 'rgba(234, 179, 8, 0.1)', padding: '0.2rem 0.5rem', borderRadius: '4px', display: 'block', width: '100%', textAlign: 'center', fontFamily: 'var(--eq-font-mono)', fontWeight: 600 }}>
                      {t.modal.taskDetails.pendingApprovalFor} {new Date(task.pendingDueDate).toLocaleDateString()}
                    </span>
                  )}
                </>
              )}
            </div>

            <hr style={{ borderColor: 'rgba(255,255,255,0.05)', margin: '1rem 0' }} />

            <div className={styles.metaItem} style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', marginBottom: '0.5rem' }}>
                 <span className={styles.metaLabel}>{t.modal.taskDetails.blockedBy}</span>
                 {!showBlockerSelect && (
                   <button onClick={() => setShowBlockerSelect(true)} style={{ background: 'none', border: 'none', color: '#f97316', cursor: 'pointer', fontSize: '0.8rem' }}>{t.modal.taskDetails.add}</button>
                 )}
              </div>
              
              {showBlockerSelect && (
                <div style={{ width: '100%', marginBottom: '0.5rem', display: 'flex', gap: '0.5rem' }}>
                  <select onChange={(e) => handleAddBlocker(e.target.value)} style={{ width: '100%', background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.1)', color: 'white', padding: '0.3rem', borderRadius: '0.25rem' }}>
                     <option value="">{t.modal.taskDetails.selectTask}</option>
                     {availableTasks.filter(t => !task.blockedBy?.some(b => b.id === t.id)).map(t => (
                       <option key={t.id} value={t.id}>{t.title}</option>
                     ))}
                  </select>
                  <button onClick={() => setShowBlockerSelect(false)} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}>✖</button>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', width: '100%' }}>
                {task.blockedBy && task.blockedBy.length > 0 ? (
                  task.blockedBy.map(blocker => (
                    <div key={blocker.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', background: 'rgba(239, 68, 68, 0.1)', borderLeft: '3px solid #ef4444', padding: '0.3rem 0.5rem', borderRadius: '0.2rem', fontSize: '0.85rem' }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, minWidth: 0 }} title={blocker.title}>
                         {blocker.title}
                      </span>
                      <button onClick={() => handleRemoveBlocker(blocker.id)} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.5)', cursor: 'pointer' }}>×</button>
                    </div>
                  ))
                ) : (
                  <span style={{ fontSize: '0.85rem', color: 'rgba(255,255,255,0.4)' }}>{t.modal.taskDetails.noBlockers}</span>
                )}
              </div>
            </div>
            
            <hr style={{ borderColor: 'rgba(255,255,255,0.05)', margin: '1rem 0' }} />

            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>{t.modal.taskDetails.estHours}</span>
              <input 
                type="number" 
                min="0"
                step="0.5"
                value={estimatedHours} 
                onBlur={(e) => handleTimeChange("estimatedHours", e.target.value)}
                onChange={(e) => setEstimatedHours(Number(e.target.value))}
                style={{ background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.1)', color: 'white', padding: '0.4rem', borderRadius: '0.25rem', fontFamily: 'var(--eq-font-mono)', fontWeight: 600 }}
              />
            </div>

            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>{t.modal.taskDetails.loggedHours}</span>
              <input 
                type="number" 
                min="0"
                step="0.5"
                value={loggedHours} 
                onBlur={(e) => handleTimeChange("loggedHours", e.target.value)}
                onChange={(e) => setLoggedHours(Number(e.target.value))}
                style={{ background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.1)', color: 'white', padding: '0.4rem', borderRadius: '0.25rem', fontFamily: 'var(--eq-font-mono)', fontWeight: 600 }}
              />
            </div>
            
            <hr style={{ borderColor: 'rgba(255,255,255,0.05)', margin: '1rem 0', width: '100%' }} />

            <div style={{ display: 'flex', flexDirection: 'column', width: '100%', background: 'rgba(0,0,0,0.2)', padding: '0.75rem', borderRadius: '8px', border: '1px solid rgba(249, 115, 22, 0.2)' }}>
              <span className={styles.metaLabel} style={{ marginBottom: '0.5rem', color: '#fdba74' }}>{t.modal.taskDetails.stageCycleTimes}</span>
              <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', fontSize: '0.8rem', color: '#cbd5e1', padding: '2px 0' }}>
                 <span>{t.modal.taskDetails.pending}</span> <span style={{ fontWeight: 'bold', fontFamily: 'var(--eq-font-mono)' }}>{formatDuration(task.pendingDurationMs)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', fontSize: '0.8rem', color: '#cbd5e1', padding: '2px 0' }}>
                 <span>{t.modal.taskDetails.inProgress}</span> <span style={{ fontWeight: 'bold', fontFamily: 'var(--eq-font-mono)' }}>{formatDuration(task.inProgressDurationMs)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', fontSize: '0.8rem', color: '#cbd5e1', padding: '2px 0' }}>
                 <span>{t.modal.taskDetails.review}</span> <span style={{ fontWeight: 'bold', fontFamily: 'var(--eq-font-mono)' }}>{formatDuration(task.reviewDurationMs)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

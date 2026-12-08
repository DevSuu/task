"use client";

import { useState, useEffect, useMemo, useCallback, useRef, useDeferredValue } from "react";
import styles from "./board.module.css";
import CreateTaskModal from "@/components/CreateTaskModal";
import TaskDetailsModal from "@/components/TaskDetailsModal";
import FocusMode from "@/components/FocusMode";
import SortableTaskCard, { TaskCardView } from "@/components/SortableTaskCard";
import DroppableColumn from "@/components/DroppableColumn";
import BoardAssignDropZone from "@/components/BoardAssignDropZone";
import { useSession } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import useSWR from "swr";
import useSWRInfinite from "swr/infinite";
import { normalizeSearch } from "@/lib/stringUtils";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import toast from "react-hot-toast";

const fetcher = (url: string) => fetch(url).then((res) => res.json());

import { 
  DndContext, 
  DragOverlay, 
  closestCorners, 
  pointerWithin,
  type CollisionDetection,
  KeyboardSensor, 
  MouseSensor, 
  TouchSensor,
  useSensor, 
  useSensors,  
  DragStartEvent,
  DragOverEvent,
  DragEndEvent
} from '@dnd-kit/core';
import { 
  SortableContext, 
  arrayMove, 
  sortableKeyboardCoordinates,
  verticalListSortingStrategy 
} from '@dnd-kit/sortable';
import { useDroppable } from "@dnd-kit/core";

type Task = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  dueDate: string | null;
  assignees: { id: string; name: string }[];
  assigneeGroups?: { id: string; name: string }[];
  creator: { id: string; name: string } | null;
  _count?: { comments: number };
  blockedBy?: { id: string; title: string; status: string }[];
  subtasks?: { id: string; isCompleted: boolean }[];
  isBlocked?: boolean;
  isTimerRunning?: boolean;
  timerStartedAt?: string | null;
  loggedHours?: number | null;
  estimatedHours?: number | null;
  isArchived?: boolean;
  boards?: { id: string, name: string }[];
};

const COLUMNS = ["Pending", "In Progress", "External Review", "Review", "Done"];

export default function BoardPage() {
  const searchParams = useSearchParams();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showFocus, setShowFocus] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const { data: session } = useSession();
  const { t } = useLanguage();

  const [users, setUsers] = useState<any[]>([]);
  
  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [filterPriority, setFilterPriority] = useState("");
  const [filterAssignee, setFilterAssignee] = useState("");
  const [boardSearchAssignee, setBoardSearchAssignee] = useState("");
  const [showBoardAssigneeDrop, setShowBoardAssigneeDrop] = useState(false);
  
  // Projects / Boards
  const [boards, setBoards] = useState<any[]>([]);
  const [selectedBoardId, setSelectedBoardId] = useState<string | null>(null);
  const [isCreatingBoard, setIsCreatingBoard] = useState(false);
  const [newBoardName, setNewBoardName] = useState("");
  const [editingBoardId, setEditingBoardId] = useState<string | null>(null);
  const [editBoardName, setEditBoardName] = useState("");
  const [quickAssignBoardId, setQuickAssignBoardId] = useState<string>("");
  const [pendingBoardAssignments, setPendingBoardAssignments] = useState<string[]>([]);
  
  // NLP Task Ingestion
  const [nlpInput, setNlpInput] = useState("");
  const [isNlpLoading, setIsNlpLoading] = useState(false);
  
  // Archive Vault
  const [showArchived, setShowArchived] = useState(false);
  
  // UI State
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [activeMobileStage, setActiveMobileStage] = useState<string>("Pending");
  const kanbanBoardRef = useRef<HTMLDivElement | null>(null);
  const assigneeDropdownRef = useRef<HTMLDivElement | null>(null);
  const deepLinkTaskId = searchParams.get("taskId");
  const loadedDeepLinkTaskId = useRef<string | null>(null);
  const dragSnapshotRef = useRef<Task[] | null>(null);
  const dragOverFrameRef = useRef<number | null>(null);
  const lastDragPreviewKeyRef = useRef<string | null>(null);
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const deferredBoardSearchAssignee = useDeferredValue(boardSearchAssignee);

  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: {
        distance: 5, // allows onClick to fire without drag triggering immediately
      },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 250,
        tolerance: 8, // slightly more forgiving for finger movement
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const getKey = (pageIndex: number, previousPageData: any) => {
    if (previousPageData && !previousPageData.length) return null;
    return `/api/tasks?context=board&archived=${showArchived}&page=${pageIndex + 1}&limit=50`;
  };

  useEffect(() => {
    if (!deepLinkTaskId || tasks.length === 0) return;
    const task = tasks.find((item) => item.id === deepLinkTaskId);
    if (task) {
      loadedDeepLinkTaskId.current = deepLinkTaskId;
      window.setTimeout(() => setSelectedTask(task), 0);
      return;
    }
    if (loadedDeepLinkTaskId.current === deepLinkTaskId) return;
    loadedDeepLinkTaskId.current = deepLinkTaskId;
    fetch(`/api/tasks/${deepLinkTaskId}?context=board`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.id) setSelectedTask(data);
      })
      .catch((error) => console.error("Failed to open notification task:", error));
  }, [deepLinkTaskId, tasks]);

  const { data: serverTasksData, mutate: mutateTasks } = useSWRInfinite(getKey, fetcher);
  const serverTasks = useMemo(() => serverTasksData ? serverTasksData.flat() : null, [serverTasksData]);
  const { data: serverUsers } = useSWR("/api/users", fetcher);
  const { data: serverBoards, mutate: mutateBoards } = useSWR("/api/boards", fetcher);

  // SSE Real-time Listener
  useEffect(() => {
    const eventSource = new EventSource('/api/stream');
    let timeoutId: NodeJS.Timeout;

    eventSource.onopen = () => {
       console.log('[SSE] Connected to real-time stream');
    };

    eventSource.addEventListener('global_update', () => {
       // Prevent "Thundering Herd" with jitter (random delay) and debounce
       clearTimeout(timeoutId);
       const jitter = Math.floor(300 + Math.random() * 2000);
       timeoutId = setTimeout(() => {
          console.log(`[SSE] Revalidating tasks after ${jitter}ms jitter...`);
          mutateTasks();
       }, jitter);
    });

    eventSource.onerror = (error) => {
       console.error('[SSE] Connection error', error);
       eventSource.close();
    };

    return () => {
       clearTimeout(timeoutId);
       eventSource.close();
       console.log('[SSE] Disconnected');
    };
  }, [mutateTasks]);

  useEffect(() => {
    if (serverTasks) setTasks(serverTasks);
    setIsLoading(!serverTasks);
  }, [serverTasks]);

  useEffect(() => {
    if (serverUsers) setUsers(serverUsers);
  }, [serverUsers]);

  useEffect(() => {
    if (serverBoards) setBoards(serverBoards);
  }, [serverBoards]);

  useEffect(() => {
    setQuickAssignBoardId((current) => {
      if (!Array.isArray(serverBoards) || serverBoards.length === 0) return "";
      if (current && serverBoards.some((board: any) => board.id === current)) return current;
      if (selectedBoardId && selectedBoardId !== "unclassified" && serverBoards.some((board: any) => board.id === selectedBoardId)) {
        return selectedBoardId;
      }
      return current;
    });
  }, [serverBoards, selectedBoardId]);

  const fetchTasks = async () => {
    mutateTasks();
  };

  const collisionDetectionStrategy = useCallback<CollisionDetection>((args) => {
    const pointerCollisions = pointerWithin(args);
    if (pointerCollisions.length > 0) {
      return pointerCollisions;
    }
    return closestCorners(args);
  }, []);

  const autoScrollOptions = useMemo(() => ({
    acceleration: 8,
    interval: 16,
    threshold: {
      x: 0.15,
      y: 0.1,
    },
  }), []);

  useEffect(() => {
    const handleOutsideAssignee = (event: MouseEvent) => {
      if (assigneeDropdownRef.current && !assigneeDropdownRef.current.contains(event.target as Node)) {
        setShowBoardAssigneeDrop(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideAssignee);
    return () => document.removeEventListener("mousedown", handleOutsideAssignee);
  }, []);

  const scrollToMobileStage = useCallback((stageId: string) => {
    setActiveMobileStage(stageId);
    const container = kanbanBoardRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(`[data-stage-col="${stageId}"]`);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    }
  }, []);

  const handleKanbanScroll = useCallback(() => {
    const container = kanbanBoardRef.current;
    if (!container) return;
    const cols = Array.from(container.querySelectorAll<HTMLElement>("[data-stage-col]"));
    if (cols.length === 0) return;
    const center = container.scrollLeft + container.clientWidth / 2;
    let closestId = cols[0].dataset.stageCol || "Pending";
    let minDist = Infinity;
    for (const col of cols) {
      const colCenter = col.offsetLeft + col.offsetWidth / 2;
      const dist = Math.abs(colCenter - center);
      if (dist < minDist) {
        minDist = dist;
        closestId = col.dataset.stageCol || closestId;
      }
    }
    setActiveMobileStage(closestId);
  }, []);

  const handleCreateBoard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBoardName.trim()) return;
    try {
      const res = await fetch("/api/boards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newBoardName }),
      });
      if (res.ok) {
        setIsCreatingBoard(false);
        setNewBoardName("");
        mutateBoards();
        toast.success(t.common?.success || "Board created!");
      } else {
        toast.error("Failed to create board");
      }
    } catch (e) { console.error(e); }
  };

  const handleUpdateBoard = async (e: React.FormEvent, id: string) => {
    e.preventDefault();
    if (!editBoardName.trim()) return;
    try {
      const res = await fetch(`/api/boards/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: editBoardName }),
      });
      if (res.ok) {
        setEditingBoardId(null);
        mutateBoards();
        toast.success(t.common?.success || "Board updated!");
      } else {
        toast.error("Failed to update board");
      }
    } catch (e) { console.error(e); }
  };

  const handleDeleteBoard = async (e: React.MouseEvent, id: string, name: string) => {
    e.stopPropagation();
    if (!confirm(`Delete board "${name}"? Tasks inside will remain available in ALL TASKS.`)) return;
    try {
      const res = await fetch(`/api/boards/${id}`, { method: "DELETE" });
      if (res.ok) {
        if (selectedBoardId === id) setSelectedBoardId(null);
        mutateBoards();
        toast.success(t.common?.success || "Board deleted!");
      } else {
        toast.error("Failed to delete board");
      }
    } catch (e) { console.error(e); }
  };

  const handleNlpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nlpInput.trim()) return;
    setIsNlpLoading(true);
    try {
        const res = await fetch("/api/tasks/ingest", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ rawText: nlpInput, boardId: selectedBoardId, sourcePrefix: t.board.alerts.sourceInputPrefix })
        });
        if (res.ok) {
            const data = await res.json();
            if (data.task) {
                handleTaskCreate(data.task);
                toast.success("Task created via AI!");
            }
            setNlpInput("");
        } else {
            toast.error(t.board.alerts.nlpFallback);
        }
    } catch(e) {} finally { setIsNlpLoading(false); }
  };

  const handleTaskCreate = (newTask: Task) => {
    setTasks([newTask, ...tasks]);
    setIsModalOpen(false);
  };

  const handleTaskUpdate = (updatedTask: Task) => {
    mutateTasks();
    setSelectedTask(updatedTask);
  };

  const handleAssignTaskToBoard = async (taskId: string, boardId: string) => {
    const assignmentKey = `${taskId}:${boardId}`;
    if (pendingBoardAssignments.includes(assignmentKey)) {
      return;
    }

    const targetBoard = boards.find((board) => board.id === boardId);
    if (!targetBoard) {
      toast.error("Board not found");
      return;
    }

    const task = tasks.find((item) => item.id === taskId);
    if (!task) return;

    if (task.boards?.some((board) => board.id === boardId)) {
      toast("Task is already in this board.");
      return;
    }

    setPendingBoardAssignments((current) => [...current, assignmentKey]);

    const optimisticTask = {
      ...task,
      boards: [...(task.boards || []), { id: targetBoard.id, name: targetBoard.name }],
    };

    setTasks((currentTasks) =>
      currentTasks.map((currentTask) =>
        currentTask.id === taskId ? optimisticTask : currentTask
      )
    );
    if (selectedTask?.id === taskId) {
      setSelectedTask((current) => (current ? { ...current, boards: optimisticTask.boards } : current));
    }

    try {
      const res = await fetch(`/api/tasks/${taskId}?context=board`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addBoardId: boardId }),
      });

      if (!res.ok) {
        throw new Error("Failed to assign board");
      }

      const updatedTask = await res.json();
      setTasks((currentTasks) =>
        currentTasks.map((currentTask) =>
          currentTask.id === taskId ? updatedTask : currentTask
        )
      );
      if (selectedTask?.id === taskId) setSelectedTask(updatedTask);
      toast.success(`Added to "${targetBoard.name}"`);
    } catch (error) {
      console.error("Failed to add task to board", error);
      mutateTasks();
      toast.error("Failed to add task to board");
    } finally {
      setPendingBoardAssignments((current) =>
        current.filter((key) => key !== assignmentKey)
      );
    }
  };

  // DnD Handlers
  const handleDragStart = (event: DragStartEvent) => {
    // Haptic feedback for mobile users using 1-second long press
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(50);
    }
    dragSnapshotRef.current = tasks;
    lastDragPreviewKeyRef.current = null;
    const { active } = event;
    const task = tasks.find(t => t.id === active.id);
    if (task) setActiveTask(task);
  };

  const applyDragPreview = useCallback((activeId: string, overId: string, isOverTask: boolean, isOverColumn: boolean) => {
    setTasks((currentTasks) => {
      const activeIndex = currentTasks.findIndex(t => t.id === activeId);
      if (activeIndex === -1) return currentTasks;
      const activeTask = currentTasks[activeIndex];

      if (isOverTask) {
        const overIndex = currentTasks.findIndex(t => t.id === overId);
        if (overIndex === -1) return currentTasks;
        const overTask = currentTasks[overIndex];

        if (activeIndex === overIndex && activeTask.status === overTask.status) {
          return currentTasks;
        }

        if (activeTask.status !== overTask.status) {
          // Absolute Smart Waterfall Lock
          if (overTask.status !== "Pending" && activeTask.blockedBy?.some(b => b.status !== "Done")) {
            return currentTasks; // Reject physical drop vector
          }
          const nextTasks = [...currentTasks];
          nextTasks[activeIndex] = { ...activeTask, status: overTask.status };
          return arrayMove(nextTasks, activeIndex, overIndex);
        }
        return arrayMove(currentTasks, activeIndex, overIndex);
      }

      if (isOverColumn) {
        // Absolute Smart Waterfall Lock
        if (overId !== "Pending" && activeTask.blockedBy?.some(b => b.status !== "Done")) {
          return currentTasks;
        }

        if (activeTask.status === overId) {
          return currentTasks;
        }

        const nextTasks = [...currentTasks];
        nextTasks[activeIndex] = { ...activeTask, status: overId as string };
        return nextTasks;
      }

      return currentTasks;
    });
  }, []);

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);

    if (activeId === overId) return;

    const isActiveTask = active.data.current?.type === "Task";
    const isOverTask = over.data.current?.type === "Task";
    const isOverColumn = COLUMNS.includes(overId);

    if (!isActiveTask || (!isOverTask && !isOverColumn)) return;

    const previewKey = `${activeId}:${overId}:${isOverTask ? "task" : "column"}`;
    if (lastDragPreviewKeyRef.current === previewKey) {
      return;
    }
    lastDragPreviewKeyRef.current = previewKey;

    if (dragOverFrameRef.current !== null) {
      cancelAnimationFrame(dragOverFrameRef.current);
    }
    dragOverFrameRef.current = requestAnimationFrame(() => {
      dragOverFrameRef.current = null;
      applyDragPreview(activeId, overId, isOverTask, isOverColumn);
    });
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setActiveTask(null);
    if (dragOverFrameRef.current !== null) {
      cancelAnimationFrame(dragOverFrameRef.current);
      dragOverFrameRef.current = null;
    }
    lastDragPreviewKeyRef.current = null;
    const { active, over } = event;
    
    if (!over) {
      if (dragSnapshotRef.current) {
        setTasks(dragSnapshotRef.current);
      }
      dragSnapshotRef.current = null;
      return;
    }

    const activeId = active.id;
    const task = tasks.find(t => t.id === activeId);

    if (typeof over.id === "string" && over.id.startsWith("board-target:")) {
      const boardId = over.id.replace("board-target:", "");
      if (task && boardId) {
        await handleAssignTaskToBoard(task.id, boardId);
      }
      dragSnapshotRef.current = null;
      return;
    }

    if (task) {
      if (task.status !== "Pending" && task.blockedBy?.some(b => b.status !== "Done")) {
        toast.error(t.board.alerts.waterfallLock);
        mutateTasks(); // Revert ui
        dragSnapshotRef.current = null;
        return;
      }
      
      // QA Gateway Check
      if (task.status === "Done" && task.creator?.id !== session?.user?.id && session?.user?.role !== "Admin" && !task.assignees.some(a => a.id === session?.user?.id)) {
        toast.error(t.board.alerts.qaGateway);
        mutateTasks();
        dragSnapshotRef.current = null;
        return;
      }
      
      // Optimistic update done in dragOver, now persist to DB
      try {
        await mutateTasks(async () => {
          await fetch(`/api/tasks/${task.id}?context=board`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: task.status }),
          });
          return tasks;
        }, { optimisticData: tasks, rollbackOnError: true, revalidate: false });
      } catch (e) {
        console.error("Failed to update status", e);
        toast.error("Status update failed");
        mutateTasks(); // Revert on fail
      } finally {
        dragSnapshotRef.current = null;
      }
    }
  };

  const handleDeleteTask = useCallback(async (taskId: string, taskTitle: string) => {
      if (confirm(`${t.board.alerts.deleteConfirm} "${taskTitle}"?`)) {
          try {
              const res = await fetch(`/api/tasks/${taskId}`, { method: "DELETE" });
              if (res.ok) {
                  mutateTasks();
                  toast.success(t.common?.success || "Task deleted!");
              } else {
                  toast.error(t.board.alerts.deleteForbidden);
              }
          } catch(e) {
              toast.error("Failed to delete task");
          }
      }
  }, [mutateTasks, t.board.alerts.deleteConfirm, t.board.alerts.deleteForbidden, t.common?.success]);

  const filteredBoardUsers = useMemo(() => {
    if (!Array.isArray(users)) return [];
    const normalizedSearch = normalizeSearch(deferredBoardSearchAssignee);
    return users.filter(u => normalizeSearch(u.name).includes(normalizedSearch));
  }, [users, deferredBoardSearchAssignee]);

  const quickAssignBoard = useMemo(
    () => boards.find((board) => board.id === quickAssignBoardId) || null,
    [boards, quickAssignBoardId]
  );

  const filteredTasks = useMemo(() => tasks.filter(task => {
    if (deferredSearchQuery && !normalizeSearch(task.title).includes(normalizeSearch(deferredSearchQuery))) return false;
    if (filterPriority && task.priority !== filterPriority) return false;
    if (filterAssignee && filterAssignee !== "unassigned" && !task.assignees?.some((a: any) => a.id === filterAssignee)) return false;
    if (filterAssignee === "unassigned" && task.assignees?.length > 0) return false;
    if (selectedBoardId === 'unclassified') {
        if (task.boards && task.boards.length > 0) return false;
    } else if (selectedBoardId && !task.boards?.some(b => b.id === selectedBoardId)) {
        return false;
    }
    return true;
  }), [tasks, deferredSearchQuery, filterPriority, filterAssignee, selectedBoardId]);

  const tasksByStatus = useMemo(() => ({
    Pending: filteredTasks.filter((task) => task.status === "Pending"),
    "In Progress": filteredTasks.filter((task) => task.status === "In Progress"),
    Review: filteredTasks.filter((task) => task.status === "Review"),
    "External Review": filteredTasks.filter((task) => task.status === "External Review"),
    Done: filteredTasks.filter((task) => task.status === "Done"),
  }), [filteredTasks]);

  return (
    <div style={{ display: 'flex', height: '100%', width: '100%', overflow: 'hidden', position: 'relative' }}>
        

      {/* SIDEBAR FOR BOARDS */}
      {isSidebarOpen && (
      <>
      <div
        className={styles.mobileSidebarBackdrop}
        onClick={() => setIsSidebarOpen(false)}
      />
      <div className={styles.sidebarWrapper}>
         <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ fontSize: '1.25rem', color: 'white', margin: 0 }}>{t.board.sidebar.myBoards}</h2>
            <button onClick={() => setIsSidebarOpen(false)} style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '1.2rem' }}>✖</button>
         </div>
         
         <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', flex: 1, overflowY: 'auto' }}>
            <button 
              onClick={() => setSelectedBoardId(null)}
              style={{ padding: '0.5rem 0.75rem', textAlign: 'left', background: selectedBoardId === null ? 'rgba(249, 115, 22, 0.2)' : 'transparent', color: selectedBoardId === null ? '#fb923c' : '#cbd5e1', border: 'none', borderRadius: '0.5rem', cursor: 'pointer', fontWeight: selectedBoardId === null ? 'bold' : 'normal', transition: 'background 0.2s', fontSize: '0.9rem' }}
            >
              {t.board.sidebar.allTasks}
            </button>
            <button 
              onClick={() => setSelectedBoardId('unclassified')}
              style={{ padding: '0.5rem 0.75rem', textAlign: 'left', background: selectedBoardId === 'unclassified' ? 'rgba(239, 68, 68, 0.2)' : 'transparent', color: selectedBoardId === 'unclassified' ? '#f87171' : '#cbd5e1', border: 'none', borderRadius: '0.5rem', cursor: 'pointer', fontWeight: selectedBoardId === 'unclassified' ? 'bold' : 'normal', transition: 'background 0.2s', fontSize: '0.9rem' }}
            >
              {t.board.sidebar.unclassified}
            </button>
            {boards.map(board => (
               editingBoardId === board.id ? (
                 <form key={board.id} onSubmit={(e) => handleUpdateBoard(e, board.id)} style={{ display: 'flex', gap: '0.5rem', padding: '0.5rem 0.75rem', background: 'rgba(255,255,255,0.05)', borderRadius: '0.5rem' }}>
                   <input autoFocus value={editBoardName} onChange={e => setEditBoardName(e.target.value)} style={{ flex: 1, background: 'transparent', color: 'white', border: 'none', outline: 'none', fontSize: '0.9rem', width: '100px' }} />
                   <button type="submit" style={{ background: 'none', border: 'none', color: '#10b981', cursor: 'pointer', padding: 0 }}>✓</button>
                   <button type="button" onClick={() => setEditingBoardId(null)} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: 0 }}>✖</button>
                 </form>
               ) : (
               <div key={board.id} style={{ display: 'flex', alignItems: 'center', background: selectedBoardId === board.id ? 'rgba(249, 115, 22, 0.2)' : 'transparent', borderRadius: '0.5rem', transition: 'background 0.2s' }}>
                 <button 
                   onClick={() => setSelectedBoardId(board.id)}
                   style={{ flex: 1, padding: '0.5rem 0.75rem', textAlign: 'left', background: 'transparent', color: selectedBoardId === board.id ? '#fb923c' : '#cbd5e1', border: 'none', cursor: 'pointer', fontWeight: selectedBoardId === board.id ? 'bold' : 'normal', fontSize: '0.9rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                 >
                   📁 {board.name}
                 </button>
                 <button 
                   onClick={(e) => { e.stopPropagation(); setEditingBoardId(board.id); setEditBoardName(board.name); }} 
                   style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '0 0.5rem' }} 
                   title="Edit Board"
                 >✎</button>
                 <button 
                   onClick={(e) => handleDeleteBoard(e, board.id, board.name)} 
                   style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '0 0.5rem', paddingRight: '0.75rem' }} 
                   title="Delete Board"
                 >🗑</button>
               </div>
               )
            ))}
         </div>
         
         <div style={{ marginTop: 'auto' }}>
           {isCreatingBoard ? (
             <form onSubmit={handleCreateBoard} style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
               <input 
                 autoFocus
                 value={newBoardName}
                 onChange={e => setNewBoardName(e.target.value)}
                 placeholder={t.board.sidebar.boardNamePlaceholder}
                 style={{ background: 'rgba(255,255,255,0.1)', border: 'none', color: 'white', padding: '0.5rem', borderRadius: '0.25rem' }}
               />
               <div style={{ display: 'flex', gap: '0.5rem' }}>
                 <button type="submit" style={{ flex: 1, background: '#f97316', color: 'white', border: 'none', padding: '0.4rem', borderRadius: '0.25rem', cursor: 'pointer' }}>{t.board.sidebar.save}</button>
                 <button type="button" onClick={() => setIsCreatingBoard(false)} style={{ flex: 1, background: 'transparent', color: '#94a3b8', border: '1px solid rgba(255,255,255,0.1)', padding: '0.4rem', borderRadius: '0.25rem', cursor: 'pointer' }}>{t.board.sidebar.cancel}</button>
               </div>
             </form>
           ) : (
             <button 
               onClick={() => setIsCreatingBoard(true)}
               style={{ width: '100%', padding: '0.75rem', background: 'rgba(255,255,255,0.05)', color: 'white', border: 'none', borderRadius: '0.5rem', cursor: 'pointer', display: 'flex', gap: '0.5rem', alignItems: 'center', justifyContent: 'center' }}
             >
               {t.board.sidebar.newBoard}
             </button>
           )}
         </div>
      </div>
      </>
      )}

      <div className={styles.boardContainer} style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
        <header className={styles.boardHeader}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', width: '100%' }}>
             <button onClick={() => setIsSidebarOpen(true)} className={styles.actionButton}>
               {t.board.sidebar.boards}
             </button>
            <h1 className={styles.boardTitle}>{t.board.sidebar.teamBoard}</h1>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', flex: '1 1 280px', minWidth: 0 }}>
            <input 
              type="text" 
              placeholder={t.board.filters.searchPlaceholder} 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={styles.filterInput}
              style={{ flex: '1 1 160px', minWidth: 0 }}
            />
            <select 
              value={filterPriority} 
              onChange={(e) => setFilterPriority(e.target.value)}
              className={styles.filterInput}
              style={{ flex: '1 1 115px', minWidth: 0 }}
            >
              <option value="">{t.board.filters.allPriorities}</option>
              <option value="High">{t.board.taskCard.priority.high}</option>
              <option value="Medium">{t.board.taskCard.priority.medium}</option>
              <option value="Low">{t.board.taskCard.priority.low}</option>
            </select>
            <div ref={assigneeDropdownRef} style={{ position: 'relative', flex: '1 1 130px', minWidth: 0 }}>
               <input 
                 type="text" 
                 placeholder={filterAssignee ? (filterAssignee === "unassigned" ? t.board.filters.unassigned : (users.find(u=>u.id===filterAssignee)?.name || "Filtered")) : t.board.filters.allAssignees}
                 value={boardSearchAssignee}
                 onFocus={() => setShowBoardAssigneeDrop(true)}
                 onChange={(e) => {
                    setBoardSearchAssignee(e.target.value);
                    if (e.target.value === "") setFilterAssignee("");
                 }}
                 style={{ background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.1)', color: 'white', padding: '0.4rem', borderRadius: '0.25rem', width: '100%', boxSizing: 'border-box' }}
               />
               {filterAssignee && (
                  <button onClick={() => { setFilterAssignee(""); setBoardSearchAssignee(""); }} style={{ position: 'absolute', right: '5px', top: '5px', background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer', minHeight: 'auto' }}>✖</button>
               )}
               {showBoardAssigneeDrop && (
                 <div style={{ position: 'absolute', top: '100%', right: 0, width: '220px', maxWidth: 'calc(100vw - 1.5rem)', background: '#1e293b', border: '1px solid #334155', borderRadius: '4px', maxHeight: '250px', overflowY: 'auto', zIndex: 50, marginTop: '2px' }}>
                    <div onClick={() => { setFilterAssignee(""); setBoardSearchAssignee(""); setShowBoardAssigneeDrop(false); }} style={{ padding: '0.5rem', cursor: 'pointer', borderBottom: '1px solid #334155', color: '#94a3b8' }}>
                       {t.board.filters.resetAssignees}
                    </div>
                    <div onClick={() => { setFilterAssignee("unassigned"); setBoardSearchAssignee("Unassigned"); setShowBoardAssigneeDrop(false); }} style={{ padding: '0.5rem', cursor: 'pointer', borderBottom: '1px solid #334155', color: '#cbd5e1' }}>
                       {t.board.filters.unassigned}
                    </div>
                    {filteredBoardUsers.map(u => (
                      <div 
                         key={u.id}
                         onClick={() => { setFilterAssignee(u.id); setBoardSearchAssignee(u.name); setShowBoardAssigneeDrop(false); }}
                         style={{ padding: '0.5rem', cursor: 'pointer', color: '#e2e8f0', borderBottom: '1px solid rgba(255,255,255,0.02)' }}
                      >
                         {u.name}
                      </div>
                    ))}
                 </div>
               )}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center', width: '100%' }}>
          <select
            value={quickAssignBoardId}
            onChange={(e) => setQuickAssignBoardId(e.target.value)}
            className={styles.filterInput}
            style={{ flex: '1 1 180px', minWidth: 0 }}
          >
            <option value="">{t.modal.taskDetails.personalBoards}</option>
            {boards.map((board) => (
              <option key={board.id} value={board.id}>
                📁 {board.name}
              </option>
            ))}
          </select>
          <div className={styles.aiSearchWrapper}>
             <input 
               value={nlpInput} 
               onChange={e => setNlpInput(e.target.value)} 
               onKeyDown={(e) => {
                 if (e.key === 'Enter') {
                   e.preventDefault();
                   handleNlpSubmit(e as any);
                 }
               }}
               placeholder={t.board.actions.dumpDetails} 
               style={{ flex: 1, background: 'transparent', border: 'none', color: '#e9d5ff', padding: '0.6rem 1rem', outline: 'none', fontSize: '16px', minWidth: 0 }} 
             />
             <button onClick={handleNlpSubmit} disabled={isNlpLoading} style={{ background: 'rgba(139, 92, 246, 0.2)', border: 'none', borderLeft: '1px solid rgba(139, 92, 246, 0.5)', color: '#d8b4fe', padding: '0 0.75rem', cursor: 'pointer', fontWeight: 'bold' }}>
                {isNlpLoading ? '...' : t.board.actions.autoLog}
             </button>
          </div>
          <button className={styles.newTaskBtn} onClick={() => setIsModalOpen(true)} style={{ whiteSpace: 'nowrap' }}>
            {t.board.filters.newTask}
          </button>
          <button
            onClick={() => setShowFocus(true)}
            style={{ whiteSpace: 'nowrap', padding: '0.6rem 1rem', borderRadius: '20px', cursor: 'pointer', fontWeight: 'bold', border: 'none', background: 'rgba(249, 115, 22, 0.2)', color: '#f97316' }}
            aria-label="Open focus mode"
          >
            🎯 {((t.board as any).focus?.cta) || "Focus"}
          </button>
          <button 
            onClick={() => setShowArchived(!showArchived)}
            style={{ whiteSpace: 'nowrap', padding: '0.6rem 1rem', borderRadius: '20px', cursor: 'pointer', fontWeight: 'bold', border: 'none', background: showArchived ? '#f59e0b' : 'rgba(245, 158, 11, 0.2)', color: showArchived ? 'black' : '#f59e0b' }}
          >
            {showArchived ? t.board.actions.exitVault : t.board.actions.archiveVault}
          </button>
        </div>
      </header>

      {isLoading ? (
        <div className={styles.kanbanBoard} style={{ opacity: 0.7 }}>
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className={styles.column}>
              <div className={styles.columnHeader}>
                 <div style={{ height: '24px', width: '120px', background: 'rgba(255,255,255,0.1)', borderRadius: '4px', animation: 'pulse 1.5s infinite' }} />
              </div>
              <div className={styles.taskList}>
                {Array.from({ length: 3 }).map((_, j) => (
                  <div key={j} style={{ height: '100px', background: 'rgba(255,255,255,0.05)', borderRadius: '8px', marginBottom: '0.75rem', animation: 'pulse 1.5s infinite' }} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          autoScroll={autoScrollOptions}
          collisionDetection={collisionDetectionStrategy}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
          onDragCancel={() => {
            setActiveTask(null);
            if (dragOverFrameRef.current !== null) {
              cancelAnimationFrame(dragOverFrameRef.current);
              dragOverFrameRef.current = null;
            }
            lastDragPreviewKeyRef.current = null;
            if (dragSnapshotRef.current) {
              setTasks(dragSnapshotRef.current);
            }
            dragSnapshotRef.current = null;
          }}
        >
          {!showArchived && (
            <div className={styles.mobileStageBar} role="tablist" aria-label="Task stages">
              {[
                { id: "Pending", label: t.board.columns.pending, count: tasksByStatus.Pending.length },
                { id: "In Progress", label: t.board.columns.inProgress, count: tasksByStatus["In Progress"].length },
                { id: "Review", label: t.board.columns.review, count: tasksByStatus.Review.length },
                { id: "External Review", label: t.board.columns.externalReview, count: tasksByStatus["External Review"].length },
                { id: "Done", label: t.board.columns.done, count: tasksByStatus.Done.length },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  role="tab"
                  aria-selected={activeMobileStage === st.id}
                  className={`${styles.mobileStageBtn} ${activeMobileStage === st.id ? styles.mobileStageBtnActive : ""}`}
                  onClick={() => scrollToMobileStage(st.id)}
                >
                  <span>{st.label}</span>
                  <span className={styles.mobileStageCount}>{st.count}</span>
                </button>
              ))}
            </div>
          )}

          <div
            ref={kanbanBoardRef}
            onScroll={handleKanbanScroll}
            className={`${styles.kanbanBoard} ${activeTask ? styles.disableSnap : ""}`}
          >
            {!showArchived && (
              <>
                <div data-stage-col="Pending" style={{ flex: 1, display: 'flex', minWidth: 0 }}>
                  <DroppableColumn 
                    key="Pending" id="Pending" title={t.board.columns.pending} 
                    tasks={tasksByStatus.Pending} onTaskClick={setSelectedTask} onDeleteTask={handleDeleteTask}
                  />
                </div>
                <div data-stage-col="In Progress" style={{ flex: 1, display: 'flex', minWidth: 0 }}>
                  <DroppableColumn 
                    key="In Progress" id="In Progress" title={t.board.columns.inProgress} 
                    tasks={tasksByStatus["In Progress"]} onTaskClick={setSelectedTask} onDeleteTask={handleDeleteTask}
                  />
                </div>
                
                {/* STACKED REVIEW PIPELINE */}
                <div className={styles.stackedPipeline}>
                   <div data-stage-col="Review" style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
                      <DroppableColumn 
                        key="Review" id="Review" title={t.board.columns.review} 
                        tasks={tasksByStatus.Review} onTaskClick={setSelectedTask} onDeleteTask={handleDeleteTask}
                        style={{ height: '100%' }}
                      />
                   </div>
                   <div data-stage-col="External Review" style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
                      <DroppableColumn 
                        key="External Review" id="External Review" title={t.board.columns.externalReview} 
                        tasks={tasksByStatus["External Review"]} onTaskClick={setSelectedTask} onDeleteTask={handleDeleteTask}
                        style={{ height: '100%' }}
                      />
                   </div>
                </div>
              </>
            )}

            <div data-stage-col="Done" style={{ flex: 1, display: 'flex', minWidth: 0 }}>
              <DroppableColumn 
                key="Done" id="Done" title={showArchived ? t.board.columns.archivedVault : t.board.columns.done} 
                tasks={tasksByStatus.Done} onTaskClick={setSelectedTask} onDeleteTask={handleDeleteTask}
              />
            </div>
            {quickAssignBoard && !showArchived && (
              <BoardAssignDropZone
                boardId={quickAssignBoard.id}
                boardName={quickAssignBoard.name}
              />
            )}
          </div>

          <DragOverlay>
            {activeTask ? <TaskCardView task={activeTask} onTaskClick={() => {}} /> : null}
          </DragOverlay>
        </DndContext>
      )}

      {showFocus && (
        <FocusMode
          tasks={tasks as any}
          onTaskClick={(task) => { setShowFocus(false); setSelectedTask(task as any); }}
          onClose={() => setShowFocus(false)}
        />
      )}

      {isModalOpen && (
        <CreateTaskModal 
          onClose={() => setIsModalOpen(false)} 
          onCreate={handleTaskCreate} 
          defaultBoardId={selectedBoardId}
        />
      )}

      {selectedTask && (
        <TaskDetailsModal
          task={selectedTask}
          accessContext="board"
          onClose={() => {
            setSelectedTask(null);
            fetchTasks(); 
          }}
          onUpdate={handleTaskUpdate}
        />
      )}
    </div>
    </div>
  );
}

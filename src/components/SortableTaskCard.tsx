"use client";

import React, { useMemo } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import styles from "../app/(dashboard)/dashboard/board.module.css";
import { sanitizeHtml } from "@/lib/sanitizer";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import richTextStyles from "./richtext.module.css";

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
  blockedBy?: { id: string; status: string }[];
  subtasks?: { id: string; isCompleted: boolean }[];
  isBlocked?: boolean;
  isTimerRunning?: boolean;
};

type TaskCardViewProps = {
  task: Task;
  onTaskClick: (task: Task) => void;
  onDeleteTask?: (taskId: string, taskTitle: string) => void;
  style?: React.CSSProperties;
  isDragging?: boolean;
  draggable?: boolean;
};

export const TaskCardView = React.memo(({
  task,
  onTaskClick,
  onDeleteTask,
  style,
  isDragging = false,
  draggable = false,
}: TaskCardViewProps) => {
  const { t } = useLanguage();

  let progress: number | null = null;
  if (task.subtasks && task.subtasks.length > 0) {
      const completed = task.subtasks.filter(s => s.isCompleted).length;
      progress = Math.round((completed / task.subtasks.length) * 100);
  }

  const getPriorityLabel = (priority: string) => {
    if (priority === 'High') return t.board.taskCard.priority.high;
    if (priority === 'Low') return t.board.taskCard.priority.low;
    return t.board.taskCard.priority.medium;
  };

  const sanitizedPreview = useMemo(() => {
    if (!task.description) return "";
    const preview = task.description.length > 60 ? `${task.description.slice(0, 60)}...` : task.description;
    return sanitizeHtml(preview);
  }, [task.description]);

  return (
    <div
      style={{ ...style, cursor: draggable ? (isDragging ? 'grabbing' : 'grab') : 'grabbing', touchAction: 'pan-y' }}
      className={styles.taskCard}
      onClick={() => onTaskClick(task)}
    >
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: '0.5rem' }}>
        <div style={{ flex: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <h3 className={styles.taskTitle}>
          {task.isBlocked && <span title="Blocked" style={{ marginRight: '4px' }}>🛑</span>}
          {task.title}
        </h3>
        {onDeleteTask && (
           <button 
             onClick={(e) => { 
                e.preventDefault();
                e.stopPropagation(); 
                onDeleteTask(task.id, task.title);
             }} 
             style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '1rem', color: '#ef4444', padding: '0 0 0 8px', opacity: 0.6, marginTop: '-2px', marginRight: '-2px' }}
             title={t.board.alerts.deleteTask}
           >
             ✖
           </button>
        )}
        </div>
      </div>
      {task.description && (
        <div 
          className={`${styles.taskDesc} ${richTextStyles.renderedCompact}`}
          dangerouslySetInnerHTML={{ __html: sanitizedPreview }}
        />
      )}
      
      {progress !== null && (
        <div style={{ marginTop: '6px', marginBottom: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.65rem', color: '#94a3b8', marginBottom: '2px' }}>
            <span style={{ textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700 }}>{t.board.taskCard.subtasks}</span>
            <span style={{ fontFamily: 'var(--eq-font-mono)', fontWeight: 600 }}>{progress}%</span>
          </div>
          <div style={{ width: '100%', height: '4px', background: '#334155', borderRadius: '4px', overflow: 'hidden' }}>
             <div style={{ width: `${progress}%`, height: '100%', background: progress === 100 ? '#10b981' : '#f97316', transition: 'width 0.3s ease' }} />
          </div>
        </div>
      )}

      <div className={styles.taskFooter} style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'space-between', alignItems: 'center' }}>
        <div className={styles.assignees} style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' }}>
          {task.assigneeGroups && task.assigneeGroups.length > 0 && task.assigneeGroups.map((g: any) => (
             <div 
                key={g.id} 
                title={g.name} 
                style={{ whiteSpace: 'pre-line', padding: '4px 8px', borderRadius: '12px', background: 'rgba(234, 88, 12, 0.2)', color: '#f97316', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.7rem', border: '1px solid rgba(249, 115, 22, 0.4)' }}
             >
                🎫 {g.name}{g.parent?.name ? `\n${g.parent.name}` : ''}
             </div>
          ))}
          {task.assignees && task.assignees.length > 0 ? (
            task.assignees.map((a, i) => (
              <div 
                key={a.id} 
                title={a.name} 
                style={{ width: '24px', height: '24px', borderRadius: '50%', background: '#f97316', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.7rem', marginLeft: i > 0 && !(task.assigneeGroups?.length) ? '-8px' : '0', border: '2px solid #1e293b', zIndex: 10 - i }}
              >
                {a.name.charAt(0).toUpperCase()}
              </div>
            ))
          ) : (
             (!task.assigneeGroups || task.assigneeGroups.length === 0) && (
               <div title={t.board.filters.unassigned} style={{ width: '24px', height: '24px', borderRadius: '50%', background: '#475569', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.7rem' }}>?</div>
             )
          )}
        </div>
        <div className={styles.taskMeta} style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ 
            whiteSpace: 'nowrap',
            fontSize: '0.675rem', 
            padding: '2px 6px', 
            borderRadius: '4px', 
            background: task.priority === 'High' ? 'rgba(239,68,68,0.2)' : task.priority === 'Medium' ? 'rgba(245,158,11,0.2)' : 'rgba(16,185,129,0.2)',
            color: task.priority === 'High' ? '#ef4444' : task.priority === 'Medium' ? '#f59e0b' : '#10b981',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            fontWeight: 700
          }}>
            {getPriorityLabel(task.priority)}
          </span>
          {task.isTimerRunning && (
             <span style={{ fontSize: '0.7rem', color: '#10b981', display: 'flex', alignItems: 'center', gap: '2px' }} title="Execution Timer Running">
               ▶️ 
             </span>
          )}
          {task._count && task._count.comments > 0 && (
            <span className={styles.commentCount} style={{ fontFamily: 'var(--eq-font-mono)', fontWeight: 600 }}>
              💬 {task._count.comments}
            </span>
          )}
          {task.dueDate && (
            <span className={styles.dueDate} style={{ fontFamily: 'var(--eq-font-mono)', fontWeight: 600 }}>
              📅 {new Date(task.dueDate).toLocaleDateString()}
            </span>
          )}
          {task.blockedBy && task.blockedBy.some(b => b.status !== 'Done') && (
            <span style={{ fontSize: '0.8rem', marginLeft: '4px' }} title="Blocked by incomplete tasks">
              🔒
            </span>
          )}
        </div>
      </div>
    </div>
  );
});

const SortableTaskCard = React.memo(({
  task,
  onTaskClick,
  onDeleteTask,
}: {
  task: Task,
  onTaskClick: (task: Task) => void,
  onDeleteTask?: (taskId: string, taskTitle: string) => void,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    data: {
      type: "Task",
      task,
    }
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 999 : 'auto',
    userSelect: 'none' as const,
    WebkitUserSelect: 'none' as const,
    WebkitTouchCallout: 'none' as const,
    WebkitTapHighlightColor: 'transparent',
    ...(task.isBlocked ? {
      backgroundColor: 'rgba(239, 68, 68, 0.1)',
      border: '1px solid #ef4444',
      boxShadow: '0 0 10px rgba(239, 68, 68, 0.2)'
    } : {})
  };

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
    >
      <TaskCardView
        task={task}
        onTaskClick={onTaskClick}
        onDeleteTask={onDeleteTask}
        style={style}
        isDragging={isDragging}
        draggable
      />
    </div>
  );
});

export default SortableTaskCard;

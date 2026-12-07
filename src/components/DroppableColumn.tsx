"use client";

import React from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import SortableTaskCard from "./SortableTaskCard";
import styles from "../app/(dashboard)/dashboard/board.module.css";
import { useLanguage } from "@/lib/i18n/LanguageContext";

interface Task {
  id: string;
  title: string;
  [key: string]: any;
}

interface DroppableColumnProps {
  id: string;
  title: string;
  tasks: any[];
  onTaskClick: (task: any) => void;
  onDeleteTask: (id: string, title: string) => void;
  style?: React.CSSProperties;
}

export default function DroppableColumn({ id, title, tasks, onTaskClick, onDeleteTask, style }: DroppableColumnProps) {
  const { setNodeRef } = useDroppable({ id });
  const { t } = useLanguage();

  return (
    <div className={styles.column} style={style}>
      <div className={styles.columnHeader}>
        <h2 className={styles.columnTitle}>{title}</h2>
        <span className={styles.taskCount}>{tasks.length}</span>
      </div>
      
      <div ref={setNodeRef} className={styles.taskList}>
        <SortableContext items={tasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
          {tasks.map((task) => (
            <SortableTaskCard
              key={task.id}
              task={task}
              onTaskClick={onTaskClick}
              onDeleteTask={onDeleteTask}
            />
          ))}
        </SortableContext>
        
        {tasks.length === 0 && (
          <div className={styles.emptyTask}>{t.board.columns.dropHere}</div>
        )}
      </div>
    </div>
  );
}

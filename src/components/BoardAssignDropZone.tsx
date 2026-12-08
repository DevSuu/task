"use client";

import { useDroppable } from "@dnd-kit/core";
import styles from "@/app/(dashboard)/dashboard/board.module.css";

interface BoardAssignDropZoneProps {
  boardId: string;
  boardName: string;
  disabled?: boolean;
}

export default function BoardAssignDropZone({
  boardId,
  boardName,
  disabled = false,
}: BoardAssignDropZoneProps) {
  const { isOver, setNodeRef } = useDroppable({
    id: `board-target:${boardId}`,
    disabled,
    data: {
      type: "BoardTarget",
      boardId,
    },
  });

  return (
    <div
      ref={setNodeRef}
      className={styles.boardAssignDropZone}
      style={{
        borderRadius: "18px",
        border: `2px dashed ${isOver ? "#fb923c" : "rgba(249, 115, 22, 0.35)"}`,
        background: isOver ? "rgba(249, 115, 22, 0.16)" : "rgba(15, 23, 42, 0.55)",
        color: isOver ? "#fed7aa" : "#fdba74",
        padding: "1rem",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        textAlign: "center",
        boxShadow: isOver ? "0 0 0 1px rgba(249, 115, 22, 0.25)" : "none",
        transition: "all 0.2s ease",
        alignSelf: "stretch",
      }}
    >
      <div style={{ fontSize: "0.9rem", fontWeight: 700, marginBottom: "0.4rem" }}>
        Add To My Board
      </div>
      <div style={{ fontSize: "0.85rem", lineHeight: 1.4 }}>
        Drop task here to add it to
      </div>
      <div
        style={{
          marginTop: "0.55rem",
          padding: "0.35rem 0.7rem",
          borderRadius: "999px",
          background: "rgba(249, 115, 22, 0.18)",
          color: "#fb923c",
          fontSize: "0.85rem",
          fontWeight: 700,
          maxWidth: "100%",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
        title={boardName}
      >
        📁 {boardName}
      </div>
      <div style={{ marginTop: "0.7rem", fontSize: "0.75rem", color: "#94a3b8" }}>
        Status, assignees, comments, checklist and all other task data stay unchanged.
      </div>
    </div>
  );
}

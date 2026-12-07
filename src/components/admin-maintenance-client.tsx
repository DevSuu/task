"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { CheckCircle2, MapPin, Wrench } from "lucide-react";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import type { Machine } from "@/lib/types";
import { StatusBadge } from "@/components/status-badge";
import { MachineImageShowcase } from "@/components/machine-image-showcase";

interface AdminMaintenanceClientProps {
  machines: Machine[];
}

export function AdminMaintenanceClient({ machines: initialMachines }: AdminMaintenanceClientProps) {
  const { t, language } = useLanguage();
  const router = useRouter();
  const [machines, setMachines] = useState<Machine[]>(initialMachines);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const handleMaintenanceAction = async (machineId: string, action: "complete_reset" | "flag_maintenance") => {
    setBusyId(machineId);
    try {
      const res = await fetch("/api/admin/maintenance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          machineId,
          action,
          description: notes[machineId] || "",
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        setMachines((prev) =>
          prev.map((m) =>
            m.id === machineId
              ? {
                  ...m,
                  status: action === "complete_reset" ? "available" : "maintenance_pending",
                  runtimeHours: action === "complete_reset" ? 0 : m.runtimeHours,
                }
              : m
          )
        );
        setNotes((prev) => ({ ...prev, [machineId]: "" }));
        toast.success(
          action === "complete_reset"
            ? language === "vi"
              ? "Đã xác nhận hoàn tất bảo trì & đặt lại giờ chạy về 0.0h!"
              : "Maintenance completed & runtime reset to 0h!"
            : language === "vi"
            ? "Đã chuyển thiết bị sang trạng thái Bảo trì."
            : "Machine flagged for maintenance."
        );
        router.refresh();
      } else {
        toast.error(body.error || "Không thể cập nhật trạng thái bảo trì.");
      }
    } catch {
      toast.error("Lỗi kết nối máy chủ.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <div className="eq-title-section">
        <h1 className="eq-title">{t.equipment.maintenanceTitle}</h1>
        <p className="eq-subtitle">{t.equipment.maintenanceSubtitle}</p>
      </div>
      <div className="eq-grid eq-grid-3">
        {machines.map((machine) => {
          const usedFixed = Number(machine.runtimeHours).toFixed(1);
          const totalFixed = Number(machine.maintenanceThresholdHours).toFixed(0);
          const percent = Math.min(100, Math.round((machine.runtimeHours / machine.maintenanceThresholdHours) * 100));

          const hoursUsedStr = t.equipment.hoursUsed
            .replace("{used}", usedFixed)
            .replace("{total}", totalFixed);

          const remainingStr = t.equipment.remainingHours.replace("{percent}", String(Math.max(0, 100 - percent)));

          return (
            <section key={machine.id} className="eq-panel" style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
              <MachineImageShowcase machine={machine} height={165} variant="card" enableZoom />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "0.5rem" }}>
                <div>
                  <h2 className="eq-panel-title" style={{ fontSize: "1.08rem" }}>{machine.name}</h2>
                  <p style={{ margin: "0.2rem 0 0 0", fontSize: "0.75rem", color: "#94a3b8", display: "flex", alignItems: "center", gap: "0.3rem" }}>
                    <MapPin style={{ width: "0.85rem", height: "0.85rem", color: "#f97316" }} />
                    <span>{machine.location}</span>
                  </p>
                </div>
                <StatusBadge status={machine.status} />
              </div>

              <p className="eq-subtitle" style={{ fontSize: "0.78rem", marginTop: "0.15rem", fontFamily: "var(--eq-font-mono)" }}>
                {hoursUsedStr}
              </p>

              <div className="eq-progress-track" style={{ marginTop: "0.25rem" }}>
                <div className={`eq-progress-bar ${percent >= 100 ? "danger" : percent >= 80 ? "warning" : ""}`} style={{ width: `${percent}%` }} />
              </div>

              <p style={{ fontSize: "0.75rem", fontWeight: 600, color: percent >= 100 ? "#f87171" : percent >= 80 ? "#fbbf24" : "#94a3b8" }}>
                {percent >= 100 ? t.equipment.maintenancePending : remainingStr}
              </p>

              <input
                type="text"
                value={notes[machine.id] ?? ""}
                onChange={(e) => setNotes((prev) => ({ ...prev, [machine.id]: e.target.value }))}
                placeholder={language === "vi" ? "Ghi chú bảo dưỡng / thay thế linh kiện..." : "Maintenance note..."}
                className="eq-input"
                style={{ fontSize: "0.75rem", minHeight: "36px", marginTop: "0.25rem" }}
              />

              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginTop: "0.25rem" }}>
                <button
                  type="button"
                  disabled={busyId === machine.id}
                  onClick={() => void handleMaintenanceAction(machine.id, "complete_reset")}
                  style={{
                    flex: 1,
                    minHeight: "36px",
                    padding: "0.35rem 0.65rem",
                    borderRadius: "7px",
                    border: "1px solid rgba(16, 185, 129, 0.4)",
                    backgroundColor: "rgba(16, 185, 129, 0.14)",
                    color: "#34d399",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.35rem",
                    cursor: busyId === machine.id ? "not-allowed" : "pointer",
                  }}
                >
                  <CheckCircle2 style={{ width: "0.85rem", height: "0.85rem" }} />
                  <span>{language === "vi" ? "Hoàn tất (Reset 0h)" : "Complete & Reset"}</span>
                </button>

                {machine.status !== "maintenance_pending" && (
                  <button
                    type="button"
                    disabled={busyId === machine.id}
                    onClick={() => void handleMaintenanceAction(machine.id, "flag_maintenance")}
                    style={{
                      minHeight: "36px",
                      padding: "0.35rem 0.65rem",
                      borderRadius: "7px",
                      border: "1px solid rgba(245, 158, 11, 0.35)",
                      backgroundColor: "rgba(245, 158, 11, 0.12)",
                      color: "#fbbf24",
                      fontSize: "0.75rem",
                      fontWeight: 700,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "0.35rem",
                      cursor: busyId === machine.id ? "not-allowed" : "pointer",
                    }}
                  >
                    <Wrench style={{ width: "0.85rem", height: "0.85rem" }} />
                    <span>{language === "vi" ? "Báo bảo trì" : "Flag Maint."}</span>
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

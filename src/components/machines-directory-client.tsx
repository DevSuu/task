"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { AlertTriangle, CalendarDays, MapPin, QrCode, Search, TimerReset } from "lucide-react";
import { StatusBadge } from "./status-badge";
import { MachineImageShowcase } from "./machine-image-showcase";
import type { Booking, Machine } from "@/lib/types";
import { getDynamicStatus } from "@/lib/machine-status";

interface MachinesDirectoryClientProps {
  machines: Machine[];
  bookings?: Booking[];
}

export function MachinesDirectoryClient({ machines, bookings = [] }: MachinesDirectoryClientProps) {
  const { t, language } = useLanguage();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "available" | "in_use" | "maintenance_pending">("all");

  const filteredMachines = useMemo(() => {
    const q = query.trim().toLowerCase();
    return machines.filter((machine) => {
      if (q) {
        const hit =
          machine.name.toLowerCase().includes(q) ||
          machine.type.toLowerCase().includes(q) ||
          machine.location.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (statusFilter !== "all") {
        const dyn = getDynamicStatus(machine, bookings);
        if (statusFilter === "available" && dyn !== "available") return false;
        if (statusFilter === "in_use" && dyn !== "in_use" && dyn !== "booked") return false;
        if (statusFilter === "maintenance_pending" && dyn !== "maintenance_pending" && dyn !== "offline") return false;
      }
      return true;
    });
  }, [machines, bookings, query, statusFilter]);

  return (
    <>
      <div className="eq-title-section" style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: "1rem" }}>
        <div>
          <h1 className="eq-title">{t.equipment.directoryTitle}</h1>
          <p className="eq-subtitle">{t.equipment.directorySubtitle}</p>
        </div>
        <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
          <Link
            href="/hub"
            className="eq-btn-banner-action secondary"
            style={{ minHeight: "2.4rem", padding: "0 0.9rem", fontSize: "0.8rem", display: "inline-flex", alignItems: "center", gap: "0.4rem", textDecoration: "none" }}
          >
            <QrCode style={{ width: "0.95rem", height: "0.95rem", color: "#38bdf8" }} />
            <span>{language === "vi" ? "Mở Cổng QR Hub" : "Open QR Hub"}</span>
          </Link>
          <Link
            href="/machines/calendar"
            className="eq-btn-primary"
            style={{ width: "auto", minHeight: "2.4rem", padding: "0 0.95rem", fontSize: "0.8rem", display: "inline-flex", alignItems: "center", gap: "0.4rem", textDecoration: "none" }}
          >
            <CalendarDays style={{ width: "0.95rem", height: "0.95rem" }} />
            <span>{language === "vi" ? "Lịch Đặt Máy" : "Equip Calendar"}</span>
          </Link>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="eq-panel" style={{ padding: "0.85rem 1rem", marginBottom: "1.5rem", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.75rem" }}>
        <div style={{ position: "relative", flex: 1, minWidth: "220px" }}>
          <Search style={{ position: "absolute", left: "0.75rem", top: "50%", transform: "translateY(-50%)", width: "0.95rem", height: "0.95rem", color: "#64748b" }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={language === "vi" ? "Tìm theo tên máy, phân loại, phòng thí nghiệm..." : "Search machine name, type, location..."}
            className="eq-input"
            style={{ paddingLeft: "2.25rem", width: "100%" }}
          />
        </div>
        <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
          {[
            { id: "all", label: language === "vi" ? "Tất cả" : "All" },
            { id: "available", label: language === "vi" ? "Sẵn sàng" : "Available" },
            { id: "in_use", label: language === "vi" ? "Đang dùng" : "In Use" },
            { id: "maintenance_pending", label: language === "vi" ? "Cần bảo trì" : "Maintenance" },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setStatusFilter(pill.id as any)}
              style={{
                minHeight: "36px",
                padding: "0.35rem 0.8rem",
                borderRadius: "8px",
                fontSize: "0.78rem",
                fontWeight: 600,
                cursor: "pointer",
                border: statusFilter === pill.id ? "1px solid #f97316" : "1px solid rgba(255,255,255,0.1)",
                background: statusFilter === pill.id ? "rgba(249, 115, 22, 0.2)" : "rgba(255,255,255,0.03)",
                color: statusFilter === pill.id ? "#fb923c" : "#cbd5e1",
              }}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {filteredMachines.length === 0 ? (
        <section className="eq-panel" style={{ padding: "2.5rem", textAlign: "center", color: "#94a3b8" }}>
          {language === "vi" ? "Không tìm thấy thiết bị phù hợp với bộ lọc hiện tại." : "No matching equipment found."}
        </section>
      ) : (
        <div className="eq-grid eq-grid-3">
          {filteredMachines.map((machine, idx) => {
            const remaining = machine.maintenanceThresholdHours - machine.runtimeHours;

            const bufferMsg = t.equipment.bufferMinutesMsg
              ? t.equipment.bufferMinutesMsg.replace("{minutes}", String(machine.bufferMinutes))
              : `${machine.bufferMinutes} min buffer between bookings`;

            const serviceMsg =
              remaining <= 0
                ? t.equipment.maintenanceDueNow || "Đến hạn bảo trì"
                : t.equipment.hoursUntilService
                ? t.equipment.hoursUntilService.replace("{hours}", remaining.toFixed(0))
                : `${remaining.toFixed(0)} runtime hours until service`;

            return (
              <Link key={machine.id} href={`/machines/${machine.slug}`} className="eq-card">
                <MachineImageShowcase machine={machine} height={210} variant="card" enableZoom priority={idx < 9} />
                <div className="eq-card-header">
                  <div>
                    <h2 className="eq-card-title">{machine.name}</h2>
                    <p className="eq-card-subtitle">{machine.type.replaceAll("_", " ")}</p>
                  </div>
                  <StatusBadge status={getDynamicStatus(machine, bookings)} />
                </div>

                <div className="eq-card-body">
                  <p className="eq-card-item">
                    <MapPin className="eq-card-icon" />
                    <span>{machine.location}</span>
                  </p>
                  <p className="eq-card-item">
                    <TimerReset className="eq-card-icon" />
                    <span>{bufferMsg}</span>
                  </p>
                  <p className="eq-card-item">
                    <AlertTriangle className={`eq-card-icon ${remaining <= 0 ? "due" : ""}`} />
                    <span className={remaining <= 0 ? "eq-card-text due" : ""}>{serviceMsg}</span>
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}

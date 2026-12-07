"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import { MachineImageShowcase } from "@/components/machine-image-showcase";
import { machineStatusSummary, getDynamicStatus } from "@/lib/machine-status";
import type { Booking, Machine, OrgUnit } from "@/lib/types";

import { useLanguage } from "@/lib/i18n/LanguageContext";

export function AvailabilityMap({ machines, bookings, orgUnits }: { machines: Machine[]; bookings: Booking[]; orgUnits: OrgUnit[] }) {
  const { t, language } = useLanguage();
  const [query, setQuery] = useState("");
  const [type, setType] = useState("all");
  const [unitId, setUnitId] = useState("all");
  const [availableOnly, setAvailableOnly] = useState(false);
  const types = Array.from(new Set(machines.map((machine) => machine.type)));
  const level3Units = orgUnits.filter((unit) => unit.level === 3);

  const filtered = useMemo(
    () =>
      machines.filter((machine) => {
        const summary = machineStatusSummary(machine, bookings, undefined, (language as "vi" | "en") || "vi");
        return (
          (query === "" || `${machine.name} ${machine.location}`.toLowerCase().includes(query.toLowerCase())) &&
          (type === "all" || machine.type === type) &&
          (unitId === "all" || machine.ownerLevel3UnitId === unitId) &&
          (!availableOnly || summary.isAvailable)
        );
      }),
    [availableOnly, bookings, machines, query, type, unitId, language],
  );

  return (
    <section className="eq-panel">
      <div className="eq-panel-title-bar">
        <h2 className="eq-panel-title">{t.equipment.availabilityMapTitle || "Availability Map"}</h2>
      </div>
      <div className="eq-filter-bar" style={{ marginBottom: '1.25rem' }}>
        <div className="eq-filter-grid">
          <label className="eq-input-search-wrapper">
            <Search className="eq-search-icon" />
            <input 
              value={query} 
              onChange={(event) => setQuery(event.target.value)} 
              placeholder={t.equipment.searchAssetsPlaceholder || "Search assets..."} 
              className="eq-input search" 
            />
          </label>
          <select 
            value={type} 
            onChange={(event) => setType(event.target.value)} 
            className="eq-select"
          >
            <option value="all">{t.equipment.allTypesOption || "All types"}</option>
            {types.map((item) => <option key={item} value={item} className="bg-[#1a1d2d]">{item.replaceAll("_", " ")}</option>)}
          </select>
          <select 
            value={unitId} 
            onChange={(event) => setUnitId(event.target.value)} 
            className="eq-select"
          >
            <option value="all">{t.equipment.allUnitsOption || "All units"}</option>
            {level3Units.map((unit) => <option key={unit.id} value={unit.id} className="bg-[#1a1d2d]">{unit.name}</option>)}
          </select>
          <label className="eq-checkbox-label">
            <input 
              type="checkbox" 
              checked={availableOnly} 
              onChange={(event) => setAvailableOnly(event.target.checked)} 
              className="eq-checkbox"
            />
            <span>{t.equipment.availableOnlyLabel || "Available Only"}</span>
          </label>
        </div>
      </div>
      <div className="eq-grid eq-grid-3">
        {filtered.map((machine, idx) => {
          const summary = machineStatusSummary(machine, bookings, undefined, (language as "vi" | "en") || "vi");
          return (
            <Link 
              key={machine.id} 
              href={`/machines/${machine.slug}`} 
              className="eq-card"
            >
              <MachineImageShowcase machine={machine} height={180} variant="card" enableZoom priority={idx < 9} />
              <div className="eq-card-header">
                <div>
                  <p className="eq-card-title">{machine.name}</p>
                  <p className="eq-card-subtitle">{machine.location}</p>
                </div>
                <StatusBadge status={getDynamicStatus(machine, bookings)} />
              </div>
              <div className="eq-card-body">
                <p className="text-xs font-bold text-orange-400 tracking-wide uppercase">{summary.label}</p>
                <p className="mt-0.5 text-xs text-[#64748b]">{summary.detail}</p>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

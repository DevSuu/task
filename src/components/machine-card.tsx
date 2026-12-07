import Link from "next/link";
import { AlertTriangle, MapPin, TimerReset } from "lucide-react";
import { StatusBadge } from "./status-badge";
import type { Machine } from "@/lib/types";

export function MachineCard({ machine }: { machine: Machine }) {
  const remaining = machine.maintenanceThresholdHours - machine.runtimeHours;

  return (
    <Link href={`/machines/${machine.slug}`} className="eq-card">
      <div className="eq-card-header">
        <div>
          <h2 className="eq-card-title">{machine.name}</h2>
          <p className="eq-card-subtitle">{machine.type.replaceAll("_", " ")}</p>
        </div>
        <StatusBadge status={machine.status} />
      </div>
      
      <div className="eq-card-body">
        <p className="eq-card-item">
          <MapPin className="eq-card-icon" />
          <span>{machine.location}</span>
        </p>
        <p className="eq-card-item">
          <TimerReset className="eq-card-icon" />
          <span>{machine.bufferMinutes} min buffer between bookings</span>
        </p>
        <p className="eq-card-item">
          <AlertTriangle className={`eq-card-icon ${remaining <= 0 ? "due" : ""}`} />
          <span className={remaining <= 0 ? "eq-card-text due" : ""}>
            {remaining <= 0 ? "Maintenance due now" : `${remaining.toFixed(0)} runtime hours until service`}
          </span>
        </p>
      </div>
    </Link>
  );
}

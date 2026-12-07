"use client";

import { useLanguage } from "@/lib/i18n/LanguageContext";

export function StatusBadge({ status }: { status: string }) {
  const { t } = useLanguage();

  let label = status.replace("_", " ");
  let badgeClass = status;

  if (status === "available") {
    label = t.equipment.statusAvailable || "Available";
    badgeClass = "available";
  } else if (status === "in_use") {
    label = t.equipment.statusInUse || "In Use";
    badgeClass = "in_use";
  } else if (status === "booked") {
    label = t.equipment.scheduled || "Booked";
    badgeClass = "in_use";
  } else if (status === "maintenance_pending") {
    label = t.equipment.statusMaintenancePending || "Maintenance";
    badgeClass = "maintenance_pending";
  } else if (status === "offline") {
    label = t.equipment.statusOffline || "Offline";
    badgeClass = "offline";
  }

  return (
    <span className={`eq-status-badge eq-status-${badgeClass}`}>
      {label}
    </span>
  );
}

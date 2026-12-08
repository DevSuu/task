"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Ban, FileUp, Plus, RefreshCw, RotateCcw, Save, Trash2, X } from "lucide-react";
import type { Machine, MachineStatus, OrgUnit, Profile } from "@/lib/types";
import { specsToText } from "@/lib/machine-admin";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { MachineImageShowcase } from "@/components/machine-image-showcase";

type FormState = {
  name: string;
  type: string;
  status: MachineStatus;
  location: string;
  imageUrl: string;
  specificationsText: string;
  supportedExperimentsText: string;
  safetyProtocolsText: string;
  quickStartUrl: string;
  bufferMinutes: number;
  runtimeHours: number;
  maintenanceThresholdHours: number;
  ownerLevel3UnitId: string;
  leadTechnicianId: string;
  safetyOfficerId: string;
};

const statuses: MachineStatus[] = ["available", "in_use", "maintenance_pending", "offline"];

function blankForm(profiles: Profile[], orgUnits: OrgUnit[]): FormState {
  const defaultOrg =
    orgUnits.find((u) => u.level === 3)?.id ??
    orgUnits.find((u) => u.level === 2)?.id ??
    orgUnits[0]?.id ??
    "";
  return {
    name: "",
    type: "",
    status: "available",
    location: "",
    imageUrl: "",
    specificationsText: "",
    supportedExperimentsText: "",
    safetyProtocolsText: "",
    quickStartUrl: "",
    bufferMinutes: 15,
    runtimeHours: 0,
    maintenanceThresholdHours: 500,
    ownerLevel3UnitId: defaultOrg,
    leadTechnicianId: profiles.find((profile) => profile.role === "lead_technician")?.id ?? profiles[0]?.id ?? "",
    safetyOfficerId: profiles.find((profile) => profile.role === "safety_officer")?.id ?? profiles[0]?.id ?? "",
  };
}

function formFromMachine(machine: Machine): FormState {
  const filteredSpecs = Object.fromEntries(
    Object.entries(machine.specifications || {}).filter(([k]) => k !== "imageUrl")
  );
  return {
    name: machine.name,
    type: machine.type,
    status: machine.status,
    location: machine.location,
    imageUrl: machine.specifications?.imageUrl ?? "",
    specificationsText: specsToText({ ...machine, specifications: filteredSpecs }),
    supportedExperimentsText: machine.supportedExperiments.join("\n"),
    safetyProtocolsText: machine.safetyProtocols.join("\n"),
    quickStartUrl: machine.quickStartUrl ?? "",
    bufferMinutes: machine.bufferMinutes,
    runtimeHours: machine.runtimeHours,
    maintenanceThresholdHours: machine.maintenanceThresholdHours,
    ownerLevel3UnitId: machine.ownerLevel3UnitId,
    leadTechnicianId: machine.leadTechnicianId,
    safetyOfficerId: machine.safetyOfficerId,
  };
}

export function AdminMachineManager({ initialMachines, profiles, orgUnits }: { initialMachines: Machine[]; profiles: Profile[]; orgUnits: OrgUnit[] }) {
  const { t, language } = useLanguage();
  const [machines, setMachines] = useState(initialMachines);
  const [selectedId, setSelectedId] = useState<string | null>(initialMachines[0]?.id ?? null);
  const selectedMachine = useMemo(() => machines.find((machine) => machine.id === selectedId) ?? null, [machines, selectedId]);
  const [form, setForm] = useState<FormState>(() => (selectedMachine ? formFromMachine(selectedMachine) : blankForm(profiles, orgUnits)));
  const [mode, setMode] = useState<"edit" | "create">(selectedMachine ? "edit" : "create");
  const [message, setMessage] = useState("");

  const selectedUnit = useMemo(() => orgUnits.find((u) => u.id === form.ownerLevel3UnitId), [orgUnits, form.ownerLevel3UnitId]);
  const unitLeaders = useMemo(() => profiles.filter(
    (profile) => profile.orgUnitId === form.ownerLevel3UnitId && profile.role === "leader"
  ), [profiles, form.ownerLevel3UnitId]);

  const getStatusLabel = (status: MachineStatus) => {
    if (status === "available") return t.equipment.statusAvailable || "Available";
    if (status === "in_use") return t.equipment.statusInUse || "In Use";
    if (status === "maintenance_pending") return t.equipment.statusMaintenancePending || "Maintenance Pending";
    if (status === "offline") return t.equipment.statusOffline || "Offline";
    return (status as string).replace("_", " ");
  };

  function selectMachine(machine: Machine) {
    setSelectedId(machine.id);
    setMode("edit");
    setForm(formFromMachine(machine));
    setMessage("");
  }

  function startCreate() {
    setSelectedId(null);
    setMode("create");
    setForm(blankForm(profiles, orgUnits));
    setMessage("");
  }

  async function saveMachine() {
    setMessage("Saving...");
    const endpoint = mode === "create" ? "/api/admin/machines" : `/api/admin/machines/${selectedId}`;
    const mergedSpecsText = [
      form.imageUrl.trim() ? `imageUrl: ${form.imageUrl.trim()}` : "",
      form.specificationsText.trim(),
    ]
      .filter(Boolean)
      .join("\n");
    const response = await fetch(endpoint, {
      method: mode === "create" ? "POST" : "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, specificationsText: mergedSpecsText }),
    });
    const body = await response.json();

    if (!response.ok) {
      setMessage(body.error ?? "Unable to save machine.");
      return;
    }

    if (mode === "create") {
      setMachines((current) => [...current, body.machine]);
      setSelectedId(body.machine.id);
      setMode("edit");
    } else {
      setMachines((current) => current.map((machine) => (machine.id === body.machine.id ? body.machine : machine)));
    }

    setMessage("Saved. The machine directory and QR pages now use this information.");
  }

  async function deleteMachine() {
    if (!selectedId) {
      return;
    }

    const confirmed = window.confirm("Delete this machine? If it has active or scheduled bookings, the app will block deletion.");

    if (!confirmed) {
      return;
    }

    setMessage("Deleting...");
    const response = await fetch(`/api/admin/machines/${selectedId}`, { method: "DELETE" });
    const body = await response.json();

    if (!response.ok) {
      setMessage(body.error ?? "Unable to delete machine.");
      return;
    }

    const remaining = machines.filter((machine) => machine.id !== selectedId);
    setMachines(remaining);
    setSelectedId(remaining[0]?.id ?? null);
    setMode(remaining[0] ? "edit" : "create");
    setForm(remaining[0] ? formFromMachine(remaining[0]) : blankForm(profiles, orgUnits));
    setMessage("Deleted.");
  }

  async function updateQr(action: "regenerate" | "retire" | "restore", redirectMachineId?: string) {
    if (!selectedId) {
      return;
    }

    if (action === "regenerate") {
      const confirmed = window.confirm("Regenerate this QR token? Existing printed labels for this machine will stop opening this machine.");

      if (!confirmed) {
        return;
      }
    }

    setMessage("Updating QR settings...");
    const response = await fetch(`/api/admin/machines/${selectedId}/qr`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, redirectMachineId }),
    });
    const body = await response.json();

    if (!response.ok) {
      setMessage(body.error ?? "Unable to update QR settings.");
      return;
    }

    setMachines((current) => current.map((machine) => (machine.id === body.machine.id ? body.machine : machine)));
    setMessage(
      action === "regenerate"
        ? "QR token regenerated. Reprint this machine label."
        : action === "retire"
          ? "QR token retired. Existing labels now show retired status or redirect."
          : "QR token restored. Existing labels work again.",
    );
  }

  return (
    <div className="eq-admin-split-left">
      <aside className="eq-panel" style={{ padding: '1rem' }}>
        <button
          type="button"
          onClick={startCreate}
          className="eq-btn-primary"
          style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
        >
          <Plus className="h-4 w-4" />
          {t.equipment.addNewMachine || "Add new machine"}
        </button>
        <Link
          href="/admin/machines/import"
          className="eq-btn-banner-action secondary"
          style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', width: '100%' }}
        >
          <FileUp className="h-4 w-4" />
          {t.equipment.bulkImport || "Bulk import"}
        </Link>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {machines.map((machine, idx) => (
            <button
              key={machine.id}
              type="button"
              onClick={() => selectMachine(machine)}
              className="eq-card"
              style={{
                width: '100%',
                textAlign: 'left',
                padding: '0.65rem 0.85rem',
                borderColor: selectedId === machine.id ? 'rgba(249, 115, 22, 0.4)' : 'rgba(255, 255, 255, 0.05)',
                backgroundColor: selectedId === machine.id ? 'rgba(249, 115, 22, 0.08)' : 'rgba(26, 29, 45, 0.6)',
                boxShadow: selectedId === machine.id ? '0 0 15px rgba(249, 115, 22, 0.1)' : 'none',
                transform: 'none',
                display: 'flex',
                alignItems: 'center',
                gap: '0.65rem',
              }}
            >
              <MachineImageShowcase machine={machine} variant="thumb" height={44} priority={idx < 9} />
              <span style={{ minWidth: 0 }}>
                <span className="block" style={{ fontWeight: 600, color: '#ffffff', fontSize: '0.85rem' }}>{machine.name}</span>
                <span style={{ display: 'block', marginTop: '0.2rem', fontSize: '0.72rem', color: '#94a3b8' }}>{machine.location}</span>
              </span>
            </button>
          ))}
        </div>
      </aside>

      <section className="eq-panel" style={{ padding: '1.5rem' }}>
        <div className="eq-panel-title-bar" style={{ paddingBottom: '1rem', marginBottom: '1.5rem', display: 'flex', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
          <div>
            <h2 className="eq-panel-title">{mode === "create" ? t.equipment.addMachineBtn || "Add Machine" : t.equipment.editMachineBtn || "Edit Machine"}</h2>
            <p className="eq-subtitle" style={{ fontSize: '0.75rem', marginTop: '0.25rem' }}>
              {t.equipment.noMachineIdRequired || (language === "vi" 
                ? "Không yêu cầu mã ID thiết bị. Mã Token QR được sinh ra và lưu trữ tự động." 
                : "No machine ID is required. The QR token is generated and preserved automatically.")}
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {mode === "edit" && (
              <button
                type="button"
                onClick={deleteMachine}
                className="eq-btn-banner-action secondary"
                style={{ borderColor: 'rgba(244, 63, 94, 0.3)', backgroundColor: 'rgba(244, 63, 94, 0.05)', color: '#f87171' }}
              >
                <Trash2 className="h-4 w-4" />
                {t.equipment.delete || "Delete"}
              </button>
            )}
            <button
              type="button"
              onClick={saveMachine}
              className="eq-btn-primary"
              style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <Save className="h-4 w-4" />
              {t.equipment.save || "Save"}
            </button>
          </div>
        </div>

        {message && (
          <div className="eq-detail-banner emerald" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1rem', marginBottom: '1.5rem', color: message.toLowerCase().includes('fail') || message.toLowerCase().includes('error') ? '#fca5a5' : '#a7f3d0', borderColor: message.toLowerCase().includes('fail') || message.toLowerCase().includes('error') ? 'rgba(244, 63, 94, 0.2)' : 'rgba(16, 185, 129, 0.2)', backgroundColor: message.toLowerCase().includes('fail') || message.toLowerCase().includes('error') ? 'rgba(244, 63, 94, 0.05)' : 'rgba(16, 185, 129, 0.05)' }}>
            <span style={{ fontSize: '0.875rem' }}>{message}</span>
            <button type="button" onClick={() => setMessage("")} aria-label="Dismiss" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', display: 'flex', alignItems: 'center' }}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {mode === "edit" && selectedMachine && (
          <section className="eq-panel" style={{ marginTop: '1.5rem', marginBottom: '1.5rem', borderColor: 'rgba(245, 158, 11, 0.2)', backgroundColor: 'rgba(245, 158, 11, 0.05)' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <h3 className="eq-panel-title" style={{ color: '#fbbf24', fontSize: '1rem' }}>{t.equipment.advancedQrTitle || "Advanced QR Settings"}</h3>
                <p className="eq-subtitle" style={{ color: '#fcd34d', opacity: 0.85, fontSize: '0.75rem', marginTop: '0.25rem' }}>
                  {t.equipment.advancedQrDesc || "QR tokens are normally kept forever for the same asset. Use these controls only for replacement, retirement, or a label mistake."}
                </p>
                <p style={{ marginTop: '0.75rem', fontFamily: 'monospace', fontSize: '0.75rem', color: '#fcd34d', wordBreak: 'break-all' }}>Token: {selectedMachine.qrToken}</p>
                <p style={{ marginTop: '0.25rem', fontSize: '0.75rem', color: '#fcd34d' }}>
                  Status: {selectedMachine.qrRetiredAt ? `Retired ${new Date(selectedMachine.qrRetiredAt).toLocaleString()}` : "Active"}
                </p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => updateQr("regenerate")}
                  className="eq-btn-banner-action secondary"
                  style={{ borderColor: 'rgba(245, 158, 11, 0.3)', backgroundColor: 'rgba(245, 158, 11, 0.1)', color: '#fbbf24' }}
                >
                  <RefreshCw className="h-4 w-4" />
                  {t.equipment.regenerate || "Regenerate"}
                </button>
                {selectedMachine.qrRetiredAt ? (
                  <button
                    type="button"
                    onClick={() => updateQr("restore")}
                    className="eq-btn-banner-action secondary"
                    style={{ borderColor: 'rgba(16, 185, 129, 0.3)', backgroundColor: 'rgba(16, 185, 129, 0.1)', color: '#34d399' }}
                  >
                    <RotateCcw className="h-4 w-4" />
                    {t.equipment.restore || "Restore"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => updateQr("retire")}
                    className="eq-btn-banner-action secondary"
                    style={{ borderColor: 'rgba(244, 63, 94, 0.3)', backgroundColor: 'rgba(244, 63, 94, 0.1)', color: '#f87171' }}
                  >
                    <Ban className="h-4 w-4" />
                    {t.equipment.retire || "Retire"}
                  </button>
                )}
              </div>
            </div>
            {!selectedMachine.qrRetiredAt && (
              <label className="eq-form-label" style={{ marginTop: '1rem', color: '#fbbf24', display: 'block' }}>
                {t.equipment.redirectLabel || "Retire and redirect old QR to another machine"}
                <select
                  defaultValue=""
                  onChange={(event) => {
                    if (event.target.value) {
                      updateQr("retire", event.target.value);
                      event.target.value = "";
                    }
                  }}
                  className="eq-select"
                  style={{ marginTop: '0.375rem', borderColor: 'rgba(245, 158, 11, 0.3)', backgroundColor: '#0f111a' }}
                >
                  <option value="" className="bg-[#1a1d2d]">{t.equipment.chooseReplacement || "Choose replacement machine..."}</option>
                  {machines
                    .filter((machine) => machine.id !== selectedMachine.id)
                    .map((machine) => (
                      <option key={machine.id} value={machine.id} className="bg-[#1a1d2d]">
                        {machine.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </section>
        )}

        <div style={{ marginTop: '1.25rem', display: 'grid', gap: '1rem', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
          <Field label={t.equipment.machineName || "Machine name"} value={form.name} onChange={(name) => setForm({ ...form, name })} />
          <Field label={t.equipment.machineType || "Machine type"} value={form.type} onChange={(type) => setForm({ ...form, type })} placeholder="confocal_microscope" />
          <Field label={t.equipment.location || "Location"} value={form.location} onChange={(location) => setForm({ ...form, location })} />
          <label className="eq-form-label">
            {t.equipment.status || "Status"}
            <select
              value={form.status}
              onChange={(event) => setForm({ ...form, status: event.target.value as MachineStatus })}
              className="eq-select"
              style={{ marginTop: '0.375rem' }}
            >
              {statuses.map((status) => (
                <option key={status} value={status} className="bg-[#1a1d2d]">{getStatusLabel(status)}</option>
              ))}
            </select>
          </label>
          <NumberField label={t.equipment.bufferMinutes || "Buffer minutes"} value={form.bufferMinutes} onChange={(bufferMinutes) => setForm({ ...form, bufferMinutes })} />
          <NumberField label={t.equipment.currentRuntimeHours || "Current runtime hours"} value={form.runtimeHours} onChange={(runtimeHours) => setForm({ ...form, runtimeHours })} />
          <NumberField label={t.equipment.maintenanceThresholdHours || "Maintenance threshold hours"} value={form.maintenanceThresholdHours} onChange={(maintenanceThresholdHours) => setForm({ ...form, maintenanceThresholdHours })} />
          <Field label={t.equipment.quickStartVideoUrl || "Quick-start video URL"} value={form.quickStartUrl} onChange={(quickStartUrl) => setForm({ ...form, quickStartUrl })} />
          <div style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <Field
              label={language === "vi" ? "Ảnh minh họa thiết bị (URL / đường dẫn nội bộ)" : "Equipment Illustration Image URL"}
              value={form.imageUrl}
              placeholder="/equipment-images/a5-stt-01.jpg"
              onChange={(imageUrl) => setForm({ ...form, imageUrl })}
            />
            {form.imageUrl && (
              <div style={{ width: "200px", height: "120px", borderRadius: "8px", overflow: "hidden", border: "1px solid rgba(255,255,255,0.12)", backgroundColor: "#090d16" }}>
                <img src={form.imageUrl} alt="Preview" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
              </div>
            )}
          </div>
          <label className="eq-form-label" style={{ gridColumn: '1 / -1' }}>
            {t.equipment.owningUnitLevel || "Owning Unit (Level 2 or 3)"}
            <select
              value={form.ownerLevel3UnitId}
              onChange={(event) => setForm({ ...form, ownerLevel3UnitId: event.target.value })}
              className="eq-select"
              style={{ marginTop: '0.375rem' }}
            >
              {orgUnits
                .filter((unit) => unit.level === 2 || unit.level === 3)
                .map((unit) => (
                  <option key={unit.id} value={unit.id} className="bg-[#1a1d2d]">
                    {t.equipment.levelPrefix || "Level"} {unit.level} - {unit.name}
                  </option>
                ))}
            </select>
          </label>

          {/* Dynamic Approval Routing Info Box */}
          <div className="eq-panel" style={{ gridColumn: '1 / -1', borderColor: 'rgba(52, 211, 153, 0.2)', backgroundColor: 'rgba(52, 211, 153, 0.05)', padding: '1rem', marginTop: '0.5rem' }}>
            <h4 style={{ color: '#34d399', fontWeight: 600, fontSize: '0.875rem' }}>{t.equipment.dynamicApprovalRoutingTitle || "Dynamic Approval Routing"}</h4>
            <p style={{ fontSize: '0.75rem', color: '#a7f3d0', marginTop: '0.25rem', lineHeight: '1.4' }}>
              {(t.equipment.dynamicApprovalRoutingDesc || "When a user submits a booking request, it will be automatically routed to the leader(s) of {unitName} for approval.")
                .replace("{unitName}", selectedUnit?.name || (language === "vi" ? "đơn vị được chọn" : "the selected unit"))}
            </p>
            <p style={{ fontSize: '0.75rem', color: '#cbd5e1', marginTop: '0.5rem', fontFamily: 'monospace' }}>
              {unitLeaders.length > 0 
                ? (t.equipment.activeUnitLeadersLabel || "Active Unit Leaders (Approvers): {leaders}").replace("{leaders}", unitLeaders.map(l => l.fullName).join(", "))
                : (t.equipment.activeUnitLeadersNone || "None assigned (system administrator fallback)")}
            </p>
          </div>

          <label className="eq-form-label">
            {t.equipment.leadTechnician || "Lead technician"}
            <select
              value={form.leadTechnicianId}
              onChange={(event) => setForm({ ...form, leadTechnicianId: event.target.value })}
              className="eq-select"
              style={{ marginTop: '0.375rem' }}
            >
              {profiles.map((profile) => (
                <option key={profile.id} value={profile.id} className="bg-[#1a1d2d]">{profile.fullName} - {profile.role.replace("_", " ")}</option>
              ))}
            </select>
          </label>
          <label className="eq-form-label">
            {t.equipment.safetyOfficer || "Safety officer"}
            <select
              value={form.safetyOfficerId}
              onChange={(event) => setForm({ ...form, safetyOfficerId: event.target.value })}
              className="eq-select"
              style={{ marginTop: '0.375rem' }}
            >
              {profiles.map((profile) => (
                <option key={profile.id} value={profile.id} className="bg-[#1a1d2d]">{profile.fullName} - {profile.role.replace("_", " ")}</option>
              ))}
            </select>
          </label>
        </div>

        <div style={{ marginTop: '1.25rem', display: 'grid', gap: '1rem' }}>
          <Textarea label={t.equipment.specifications || "Specifications"} helper={t.equipment.specificationsHelper || "One item per line, using Name: Value."} value={form.specificationsText} onChange={(specificationsText) => setForm({ ...form, specificationsText })} />
          <Textarea label={t.equipment.supportedExperiments || "Supported experiments"} helper={t.equipment.supportedExperimentsHelper || "One experiment per line."} value={form.supportedExperimentsText} onChange={(supportedExperimentsText) => setForm({ ...form, supportedExperimentsText })} />
          <Textarea label={t.equipment.safetyProtocols || "Safety protocols"} helper={t.equipment.safetyProtocolsHelper || "One safety rule per line."} value={form.safetyProtocolsText} onChange={(safetyProtocolsText) => setForm({ ...form, safetyProtocolsText })} />
        </div>
      </section>
    </div>
  );
}

function Field({ label, value, placeholder, onChange }: { label: string; value: string; placeholder?: string; onChange: (value: string) => void }) {
  return (
    <label className="eq-form-label">
      {label}
      <input
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="eq-input"
        style={{ marginTop: '0.375rem' }}
      />
    </label>
  );
}

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="eq-form-label">
      {label}
      <input
        type="number"
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="eq-input"
        style={{ marginTop: '0.375rem' }}
      />
    </label>
  );
}

function Textarea({ label, helper, value, onChange }: { label: string; helper: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="eq-form-label" style={{ display: 'block' }}>
      <span style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
        <span>{label}</span>
        <span className="eq-form-hint" style={{ marginTop: 0 }}>{helper}</span>
      </span>
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="eq-textarea"
        style={{ marginTop: '0.375rem', minHeight: '7rem' }}
      />
    </label>
  );
}

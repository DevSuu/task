import { z } from "zod";
import type { CsvRow } from "./csv";
import type { AppData, Machine } from "./types";

export const machineAdminSchema = z.object({
  name: z.string().trim().min(2),
  type: z.string().trim().min(2),
  status: z.enum(["available", "in_use", "maintenance_pending", "offline"]),
  location: z.string().trim().min(2),
  specificationsText: z.string().optional().default(""),
  supportedExperimentsText: z.string().optional().default(""),
  safetyProtocolsText: z.string().optional().default(""),
  quickStartUrl: z.string().trim().url().optional().or(z.literal("")),
  bufferMinutes: z.coerce.number().int().min(0).max(1440),
  runtimeHours: z.coerce.number().min(0),
  maintenanceThresholdHours: z.coerce.number().positive(),
  ownerLevel3UnitId: z.string().min(1),
  leadTechnicianId: z.string().min(1),
  safetyOfficerId: z.string().min(1),
});

export type MachineAdminInput = z.infer<typeof machineAdminSchema>;

export function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function uniqueSlug(name: string, machines: Machine[], existingId?: string) {
  const base = slugify(name) || "machine";
  let candidate = base;
  let counter = 2;

  while (machines.some((machine) => machine.slug === candidate && machine.id !== existingId)) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }

  return candidate;
}

export function lines(value: string) {
  return value
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function specs(value: string) {
  return Object.fromEntries(
    lines(value).map((line) => {
      const [key, ...rest] = line.split(":");
      return [key.trim(), rest.join(":").trim() || "Not specified"];
    }),
  );
}

export function specsToText(machine: Machine) {
  return Object.entries(machine.specifications)
    .map(([key, value]) => `${key}: ${value}`)
    .join("\n");
}

export function machineFromInput(input: MachineAdminInput, data: AppData, existing?: Machine): Machine {
  return {
    id: existing?.id ?? crypto.randomUUID(),
    qrToken: existing?.qrToken ?? crypto.randomUUID(),
    qrRetiredAt: existing?.qrRetiredAt,
    qrRedirectMachineId: existing?.qrRedirectMachineId,
    slug: uniqueSlug(input.name, data.machines, existing?.id),
    name: input.name,
    type: input.type,
    status: input.status,
    location: input.location,
    specifications: specs(input.specificationsText),
    supportedExperiments: lines(input.supportedExperimentsText),
    safetyProtocols: lines(input.safetyProtocolsText),
    quickStartUrl: input.quickStartUrl || undefined,
    bufferMinutes: input.bufferMinutes,
    runtimeHours: input.runtimeHours,
    maintenanceThresholdHours: input.maintenanceThresholdHours,
    ownerLevel3UnitId: input.ownerLevel3UnitId,
    leadTechnicianId: input.leadTechnicianId,
    safetyOfficerId: input.safetyOfficerId,
  };
}

export function machineInputFromCsvRow(row: CsvRow, data: AppData): MachineAdminInput {
  const leadTechnician = findProfile(row.leadTechnicianEmail, data, "lead_technician");
  const safetyOfficer = findProfile(row.safetyOfficerEmail, data, "safety_officer");

  const rawUnit = (row.ownerLevel3UnitId ?? "").trim();
  const matchedUnit =
    data.orgUnits.find((unit) => unit.id === rawUnit) ??
    data.orgUnits.find((unit) => rawUnit && unit.name.toLowerCase() === rawUnit.toLowerCase()) ??
    data.orgUnits.find((unit) => unit.level === 3) ??
    data.orgUnits.find((unit) => unit.level === 2) ??
    data.orgUnits[0];

  return machineAdminSchema.parse({
    name: row.name,
    type: row.type,
    status: row.status || "available",
    location: row.location,
    specificationsText: semicolonToLines(row.specifications),
    supportedExperimentsText: semicolonToLines(row.supportedExperiments),
    safetyProtocolsText: semicolonToLines(row.safetyProtocols),
    quickStartUrl: row.quickStartUrl,
    bufferMinutes: row.bufferMinutes || 15,
    runtimeHours: row.runtimeHours || 0,
    maintenanceThresholdHours: row.maintenanceThresholdHours || 500,
    ownerLevel3UnitId: matchedUnit?.id || rawUnit,
    leadTechnicianId: leadTechnician?.id,
    safetyOfficerId: safetyOfficer?.id,
  });
}

function findProfile(email: string | undefined, data: AppData, fallbackRole: "lead_technician" | "safety_officer") {
  return (
    data.profiles.find((profile) => email && profile.email.toLowerCase() === email.toLowerCase()) ??
    data.profiles.find((profile) => profile.role === fallbackRole) ??
    data.profiles[0]
  );
}

function semicolonToLines(value: string | undefined) {
  return (value ?? "")
    .split(";")
    .map((item) => item.trim())
    .filter(Boolean)
    .join("\n");
}

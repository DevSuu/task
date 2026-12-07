import { dbQuery } from "./postgres";
import { cleanupExpiredBookings } from "@/lib/booking-expiry";
import type {
  AppData,
  Booking,
  Consumable,
  DocumentAsset,
  Machine,
  MachineNote,
  NotificationPreference,
  NotificationRecord,
  OrgUnit,
  Profile,
  TrainingRecord,
  UserRole,
  WaitlistEntry,
} from "@/lib/types";

const EXPIRY_CLEANUP_THROTTLE_MS = 30_000;
let lastExpiryCleanupAt = 0;

export async function readPostgresAppData(): Promise<AppData> {
  // Throttle synchronous cleanup on SSR reads (background cron also cleans up every 60s)
  const now = Date.now();
  if (now - lastExpiryCleanupAt >= EXPIRY_CLEANUP_THROTTLE_MS) {
    lastExpiryCleanupAt = now;
    try {
      await cleanupExpiredBookings();
    } catch (error) {
      lastExpiryCleanupAt = 0;
      console.error("Failed throttled cleanupExpiredBookings:", error);
    }
  }

  const [
    orgUnits,
    profiles,
    machines,
    documents,
    bookings,
    trainingRecords,
    notes,
    consumables,
    waitlist,
    notifications,
    notificationPreferences,
  ] = await Promise.all([
    dbQuery<OrgUnitRow>('select id::text, id::text as external_org_id, name, level, "parentId"::text as parent_id from "OrgUnit" order by level, name'),
    dbQuery<UserRow>('select id::text, null::text as external_auth_id, coalesce(name, \'\') as full_name, coalesce(email, \'\') as email, phone, role, coalesce(department, \'\') as department, "orgUnitId"::text as org_unit_id, "advisorId"::text as advisor_id, "equipHubRole" as equip_hub_role from "User" where disabled = false order by name'),
    dbQuery<MachineRow>("select id::text, qr_token::text, qr_retired_at, qr_redirect_machine_id::text, name, slug, type, status, location, specifications, supported_experiments, safety_protocols, quick_start_url, buffer_minutes, runtime_hours, maintenance_threshold_hours, owner_level3_unit_id::text, lead_technician_id::text, safety_officer_id::text from machines order by name"),
    dbQuery<DocumentRow>("select id::text, machine_id::text, kind, url from documents"),
    dbQuery<BookingRow>("select id::text, machine_id::text, user_id::text, starts_at, ends_at, actual_started_at, actual_ended_at, status, experiment_notes from bookings order by starts_at"),
    dbQuery<TrainingRow>("select id::text, user_id::text, machine_id::text, machine_type, completed_at, expires_at from training_records order by completed_at desc"),
    dbQuery<NoteRow>("select id::text, machine_id::text, user_id::text, body, is_hidden, created_at from machine_notes order by created_at desc"),
    dbQuery<ConsumableRow>("select id::text, machine_id::text, name, stock_level, low_stock_threshold, required_per_hour from consumables order by name"),
    dbQuery<WaitlistRow>("select id::text, machine_id::text, user_id::text, desired_starts_at, desired_ends_at, notified_at from waitlist_entries order by created_at desc"),
    dbQuery<NotificationRow>("select n.id::text, n.recipient_id::text as user_id, null::text as booking_id, null::text as machine_id, n.purpose, n.channel, coalesce(u.email, u.name) as recipient, n.recipient_role, n.purpose as subject, n.detail as body, n.provider_status, n.created_at from notifications n left join \"User\" u on u.id = n.recipient_id order by n.created_at desc limit 200"),
    dbQuery<PreferenceRow>("select user_id::text, push_enabled, email_enabled, sms_urgent_only, last_tested_at from notification_preferences"),
  ]);

  return {
    orgUnits: orgUnits.rows.map(mapOrgUnit),
    profiles: profiles.rows.map(row => mapProfile(row, machines.rows)),
    machines: machines.rows.map(mapMachine),
    documents: documents.rows.map(mapDocument),
    bookings: bookings.rows.map(mapBooking),
    buffers: [],
    trainingRecords: trainingRecords.rows.map(mapTrainingRecord),
    notes: notes.rows.map(mapNote),
    consumables: consumables.rows.map(mapConsumable),
    waitlist: waitlist.rows.map(mapWaitlist),
    notifications: notifications.rows.map(mapNotification),
    notificationPreferences: notificationPreferences.rows.map(mapPreference),
  };
}

type OrgUnitRow = { id: string; external_org_id?: string; name: string; level: 1 | 2 | 3; parent_id?: string };
type UserRow = { id: string; external_auth_id?: string; full_name: string; email: string; phone?: string; role: string; department: string; org_unit_id?: string; advisor_id?: string; equip_hub_role?: string | null };
type MachineRow = {
  id: string;
  qr_token: string;
  qr_retired_at?: Date;
  qr_redirect_machine_id?: string;
  name: string;
  slug: string;
  type: string;
  status: Machine["status"];
  location: string;
  specifications: Record<string, string>;
  supported_experiments: string[];
  safety_protocols: string[];
  quick_start_url?: string;
  buffer_minutes: number;
  runtime_hours: string | number;
  maintenance_threshold_hours: string | number;
  owner_level3_unit_id: string;
  lead_technician_id: string;
  safety_officer_id: string;
};
type DocumentRow = { id: string; machine_id: string; kind: DocumentAsset["kind"]; url: string };
type BookingRow = { id: string; machine_id: string; user_id: string; starts_at: Date; ends_at: Date; actual_started_at?: Date; actual_ended_at?: Date; status: Booking["status"]; experiment_notes: string };
type TrainingRow = { id: string; user_id: string; machine_id?: string; machine_type?: string; completed_at: Date; expires_at?: Date };
type NoteRow = { id: string; machine_id: string; user_id: string; body: string; is_hidden: boolean; created_at: Date };
type ConsumableRow = { id: string; machine_id?: string; name: string; stock_level: string | number; low_stock_threshold: string | number; required_per_hour: string | number };
type WaitlistRow = { id: string; machine_id: string; user_id: string; desired_starts_at: Date; desired_ends_at: Date; notified_at?: Date };
type NotificationRow = { id: string; user_id?: string; booking_id?: string; machine_id?: string; purpose: NotificationRecord["purpose"]; channel: NotificationRecord["channel"]; recipient: string | null; recipient_role: NotificationRecord["recipientRole"]; subject: string; body: string | null; provider_status: string; created_at: Date };
type PreferenceRow = { user_id: string; push_enabled: boolean; email_enabled: boolean; sms_urgent_only: boolean; last_tested_at?: Date };

function mapOrgUnit(row: OrgUnitRow): OrgUnit {
  return { id: row.id, externalOrgId: row.external_org_id, name: row.name, level: row.level, parentId: row.parent_id };
}

function mapProfile(row: UserRow, machineRows: MachineRow[]): Profile {
  let resolvedRole: UserRole = "student";
  const mainRole = row.role?.toLowerCase();

  if (mainRole === "admin") {
    resolvedRole = "admin";
  } else if (mainRole === "leader") {
    resolvedRole = "leader";
  } else if (mainRole === "student") {
    resolvedRole = "student";
  } else if (mainRole === "employee") {
    const isTech = machineRows.some(m => m.lead_technician_id === row.id);
    const isSafety = machineRows.some(m => m.safety_officer_id === row.id);
    if (isTech) {
      resolvedRole = "lead_technician";
    } else if (isSafety) {
      resolvedRole = "safety_officer";
    } else if (row.equip_hub_role) {
      resolvedRole = row.equip_hub_role as UserRole;
    } else {
      resolvedRole = "lecturer";
    }
  } else if (row.equip_hub_role) {
    resolvedRole = row.equip_hub_role as UserRole;
  }

  return { id: row.id, externalAuthId: row.external_auth_id, fullName: row.full_name, email: row.email, phone: row.phone, role: resolvedRole, department: row.department, orgUnitId: row.org_unit_id, advisorId: row.advisor_id };
}

function mapMachine(row: MachineRow): Machine {
  return {
    id: row.id,
    qrToken: row.qr_token,
    qrRetiredAt: row.qr_retired_at?.toISOString(),
    qrRedirectMachineId: row.qr_redirect_machine_id,
    name: row.name,
    slug: row.slug,
    type: row.type,
    status: row.status,
    location: row.location,
    specifications: row.specifications ?? {},
    supportedExperiments: row.supported_experiments ?? [],
    safetyProtocols: row.safety_protocols ?? [],
    quickStartUrl: row.quick_start_url,
    bufferMinutes: row.buffer_minutes,
    runtimeHours: Number(row.runtime_hours),
    maintenanceThresholdHours: Number(row.maintenance_threshold_hours),
    ownerLevel3UnitId: row.owner_level3_unit_id,
    leadTechnicianId: row.lead_technician_id,
    safetyOfficerId: row.safety_officer_id,
  };
}

function mapDocument(row: DocumentRow): DocumentAsset {
  return {
    id: row.id,
    machineId: row.machine_id,
    title: row.kind === "manual" ? "User Manual" : "Certificate",
    kind: row.kind,
    url: row.url
  };
}

function mapBooking(row: BookingRow): Booking {
  return {
    id: row.id,
    machineId: row.machine_id,
    userId: row.user_id,
    startsAt: row.starts_at.toISOString(),
    endsAt: row.ends_at.toISOString(),
    actualStartedAt: row.actual_started_at?.toISOString(),
    actualEndedAt: row.actual_ended_at?.toISOString(),
    status: row.status,
    experimentNotes: row.experiment_notes,
  };
}

// Relies on prisma types mapping training records properly
function mapTrainingRecord(row: TrainingRow): TrainingRecord {
  return { id: row.id, userId: row.user_id, machineId: row.machine_id, machineType: row.machine_type || undefined, completedAt: row.completed_at.toISOString(), expiresAt: row.expires_at?.toISOString() };
}

function mapNote(row: NoteRow): MachineNote {
  return { id: row.id, machineId: row.machine_id, userId: row.user_id, body: row.body, isHidden: row.is_hidden, createdAt: row.created_at.toISOString() };
}

function mapConsumable(row: ConsumableRow): Consumable {
  return {
    id: row.id,
    machineId: row.machine_id,
    name: row.name,
    unit: "pcs",
    stockLevel: Number(row.stock_level),
    lowStockThreshold: Number(row.low_stock_threshold),
    requiredPerHour: Number(row.required_per_hour)
  };
}

function mapWaitlist(row: WaitlistRow): WaitlistEntry {
  return { id: row.id, machineId: row.machine_id, userId: row.user_id, desiredStartsAt: row.desired_starts_at.toISOString(), desiredEndsAt: row.desired_ends_at.toISOString(), notifiedAt: row.notified_at?.toISOString() };
}

function mapNotification(row: NotificationRow): NotificationRecord {
  return {
    id: row.id,
    userId: row.user_id || undefined,
    bookingId: row.booking_id || undefined,
    machineId: row.machine_id || undefined,
    purpose: row.purpose,
    channel: row.channel,
    recipient: row.recipient || "unknown@system.local",
    recipientRole: row.recipient_role,
    subject: row.subject,
    body: row.body || "No detail provided.",
    providerStatus: row.provider_status,
    createdAt: row.created_at.toISOString()
  };
}

function mapPreference(row: PreferenceRow): NotificationPreference {
  return { userId: row.user_id, pushEnabled: row.push_enabled, emailEnabled: row.email_enabled, smsUrgentOnly: row.sms_urgent_only, lastTestedAt: row.last_tested_at?.toISOString() };
}

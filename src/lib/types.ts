export type UserRole =
  | "researcher"
  | "lead_technician"
  | "supporting_staff"
  | "safety_officer"
  | "admin"
  | "leader"
  | "lecturer"
  | "student";

export type OrgLevel = 1 | 2 | 3;

export type OrgUnit = {
  id: string;
  externalOrgId?: string;
  name: string;
  level: OrgLevel;
  parentId?: string;
};

export type MachineStatus =
  | "available"
  | "in_use"
  | "maintenance_pending"
  | "offline";

export type BookingStatus =
  | "scheduled"
  | "active"
  | "completed"
  | "canceled";

export type NotificationChannel = "email" | "sms" | "push";
export type NotificationPurpose = "booking_created" | "sos" | "maintenance" | "waitlist";
export type NotificationPreference = {
  userId: string;
  pushEnabled: boolean;
  emailEnabled: boolean;
  smsUrgentOnly: boolean;
  lastTestedAt?: string;
};

export type Profile = {
  id: string;
  externalAuthId?: string;
  fullName: string;
  email: string;
  phone?: string;
  role: UserRole;
  department: string;
  orgUnitId?: string;
  advisorId?: string;
};

export type Machine = {
  id: string;
  qrToken: string;
  qrRetiredAt?: string;
  qrRedirectMachineId?: string;
  name: string;
  slug: string;
  type: string;
  status: MachineStatus;
  location: string;
  specifications: Record<string, string>;
  supportedExperiments: string[];
  safetyProtocols: string[];
  quickStartUrl?: string;
  bufferMinutes: number;
  runtimeHours: number;
  maintenanceThresholdHours: number;
  ownerLevel3UnitId: string;
  leadTechnicianId: string;
  safetyOfficerId: string;
};

export type DocumentAsset = {
  id: string;
  machineId: string;
  title: string;
  kind: "manual" | "certificate" | "image" | "video";
  url: string;
};

export type Booking = {
  id: string;
  machineId: string;
  userId: string;
  startsAt: string;
  endsAt: string;
  actualStartedAt?: string;
  actualEndedAt?: string;
  status: BookingStatus;
  experimentNotes: string;
};

export type BookingBuffer = {
  id: string;
  bookingId: string;
  machineId: string;
  startsAt: string;
  endsAt: string;
};

export type TrainingRecord = {
  id: string;
  userId: string;
  machineId?: string;
  machineType?: string;
  completedAt: string;
  expiresAt?: string;
};

export type MachineNote = {
  id: string;
  machineId: string;
  userId: string;
  body: string;
  isHidden: boolean;
  createdAt: string;
};

export type Consumable = {
  id: string;
  machineId?: string;
  name: string;
  unit: string;
  stockLevel: number;
  lowStockThreshold: number;
  requiredPerHour: number;
};

export type WaitlistEntry = {
  id: string;
  machineId: string;
  userId: string;
  desiredStartsAt: string;
  desiredEndsAt: string;
  notifiedAt?: string;
};

export type Incident = {
  id: string;
  machineId: string;
  bookingId?: string;
  userId: string;
  message: string;
  createdAt: string;
};

export type NotificationRecord = {
  id: string;
  userId?: string;
  bookingId?: string;
  machineId?: string;
  purpose: NotificationPurpose;
  channel: NotificationChannel;
  recipient: string;
  recipientRole: "to" | "cc";
  subject: string;
  body: string;
  providerStatus: string;
  createdAt: string;
};

export type AppData = {
  orgUnits: OrgUnit[];
  profiles: Profile[];
  machines: Machine[];
  documents: DocumentAsset[];
  bookings: Booking[];
  buffers: BookingBuffer[];
  trainingRecords: TrainingRecord[];
  notes: MachineNote[];
  consumables: Consumable[];
  waitlist: WaitlistEntry[];
  notifications: NotificationRecord[];
  notificationPreferences: NotificationPreference[];
};

export type AppSettings = {
  qrBaseUrl: string;
};

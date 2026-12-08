export type SimulatorTab = "tasks" | "calendar" | "qr" | "equipment" | "notifications";

export type DevicePresetId = "iphone15pro" | "iphone16promax" | "iphonese";

export interface DevicePreset {
  id: DevicePresetId;
  label: string;
  width: number;
  height: number;
  classicBezel?: boolean;
}

export const DEVICE_PRESETS: DevicePreset[] = [
  { id: "iphone15pro", label: "iPhone 15 Pro (393×852)", width: 393, height: 852 },
  { id: "iphone16promax", label: "iPhone 16 Pro Max (440×956)", width: 440, height: 956 },
  { id: "iphonese", label: "iPhone SE (375×667)", width: 375, height: 667, classicBezel: true },
];

export interface MobileUser {
  id: string;
  name: string;
  email: string;
  role: string;
  equipHubRole?: string | null;
  department?: string | null;
  orgUnitId?: string | null;
}

export interface TaskItem {
  id: string;
  title: string;
  description?: string | null;
  status: string;
  priority?: string | null;
  taskType?: string | null;
  dueDate?: string | null;
  isPrivate?: boolean;
  assignees?: Array<{ id?: string; name?: string | null; email?: string | null }>;
  subtasks?: SubtaskItem[];
}

export interface SubtaskItem {
  id: string;
  title: string;
  isCompleted: boolean;
}

export interface TaskCommentItem {
  id: string;
  content: string;
  createdAt: string;
  author?: { id: string; name?: string | null; email?: string | null } | null;
}

export interface DirectoryMember {
  id: string;
  name?: string | null;
  email?: string | null;
}

export interface CalendarEventItem {
  id: string;
  title: string;
  description?: string | null;
  startTime: string;
  endTime: string;
  isPrivate?: boolean;
  meetingLink?: string | null;
  isMachineBooking?: boolean;
  bookingId?: string | null;
  room?: { id: string; name: string; capacity?: number } | null;
}

export interface RoomItem {
  id: string;
  name: string;
  capacity?: number;
  keyPerson?: string | null;
  itPerson?: string | null;
  approver?: string | null;
}

export interface MachineItem {
  id: string;
  name: string;
  code?: string | null;
  qrToken: string;
  status: string;
  location?: string | null;
  description?: string | null;
  orgUnitId?: string | null;
  orgUnit?: { id: string; name: string } | null;
}

export interface BookingItem {
  id: string;
  machineId: string;
  userId?: string;
  status: string;
  startsAt: string;
  endsAt: string;
  experimentNotes?: string | null;
  machine?: { id: string; name: string; qrToken?: string; location?: string | null } | null;
  user?: { id: string; name?: string | null; email?: string | null } | null;
}

export interface EquipmentPayload {
  currentUser: {
    id: string;
    fullName?: string;
    name?: string;
    role: string;
  } | null;
  matchedMachine: MachineItem | null;
  machines: MachineItem[];
  myBookings: BookingItem[];
  activeBookings: BookingItem[];
  orgUnits: Array<{ id: string; name: string }>;
}

export interface NotificationItem {
  id: string;
  title?: string | null;
  message: string;
  isRead: boolean;
  createdAt: string;
  taskId?: string | null;
}

export interface UserPreferences {
  role?: string | null;
  pvcRole?: string | null;
  weeklyBriefingEnabled?: boolean;
  dailyBriefingEnabled?: boolean;
}

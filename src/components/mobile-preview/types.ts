export interface SimUser {
  id: string;
  name?: string | null;
  fullName?: string | null;
  email: string;
  role?: string | null;
  equipHubRole?: string | null;
  department?: string | null;
  orgUnitId?: string | null;
}

export interface SimSimpleUser {
  id: string;
  name?: string | null;
  email?: string | null;
  role?: string | null;
}

export interface SimOrgUnit {
  id: string;
  name: string;
  level?: number | null;
  parentId?: string | null;
  parent?: { id?: string | null; name: string } | null;
}

export interface SimBoard {
  id: string;
  name: string;
  color?: string | null;
  isDefault?: boolean | null;
  _count?: { tasks: number } | null;
}

export interface SimSubtask {
  id: string;
  title: string;
  isCompleted: boolean;
  dueDate?: string | null;
  assignee?: SimSimpleUser | null;
}

export interface SimTaskComment {
  id: string;
  content: string;
  createdAt: string;
  user?: { name?: string | null; role?: string | null } | null;
}

export interface SimTaskActivity {
  id: string;
  action: string;
  detail?: string | null;
  createdAt: string;
  user?: { name?: string | null } | null;
}

export interface SimTaskAttachment {
  id: string;
  fileName: string;
  fileSize?: number | null;
  mimeType?: string | null;
  downloadUrl?: string | null;
  createdAt?: string | null;
}

export interface SimTask {
  id: string;
  title: string;
  description?: string | null;
  status: string;
  priority: string;
  taskType?: string | null;
  dueDate?: string | null;
  estimatedHours?: number | null;
  loggedHours?: number | null;
  isTimerRunning?: boolean | null;
  timerStartedAt?: string | null;
  isBlocked?: boolean | null;
  isArchived?: boolean | null;
  pendingDueDate?: string | null;
  qaNotes?: string | null;
  creatorId?: string | null;
  creator?: SimSimpleUser | null;
  assignee?: SimSimpleUser | null;
  assignees?: SimSimpleUser[] | null;
  assigneeGroups?: SimOrgUnit[] | null;
  boards?: { id: string; name: string; color?: string | null }[] | null;
  blockedBy?: { id: string; title: string; status: string }[] | null;
  subtasks?: SimSubtask[] | null;
  comments?: SimTaskComment[] | null;
  activities?: SimTaskActivity[] | null;
  attachments?: SimTaskAttachment[] | null;
  _count?: { comments?: number; attachments?: number } | null;
}

export interface SimTrashTask {
  id: string;
  title: string;
  status: string;
  deletedAt?: string | null;
  assignee?: SimSimpleUser | null;
}

export interface SimEventRsvp {
  id?: string | null;
  userId?: string | null;
  status: string;
  user?: SimSimpleUser | null;
}

export interface SimEvent {
  id: string;
  title: string;
  description?: string | null;
  startTime: string;
  endTime: string;
  location?: string | null;
  eventType?: string | null;
  status?: string | null;
  roomId?: string | null;
  roomApprovalStatus?: string | null;
  approvalStatus?: string | null;
  chair?: string | null;
  meetingLink?: string | null;
  organizer?: SimSimpleUser | null;
  room?: { id: string; name: string; location?: string | null; capacity?: number | null } | null;
  attendees?: SimSimpleUser[] | null;
  rsvps?: SimEventRsvp[] | null;
}

export interface SimRoom {
  id: string;
  name: string;
  location?: string | null;
  capacity?: number | null;
  equipment?: string | null;
  isActive?: boolean | null;
}

export interface SimRoomSuggestResponse {
  suggestedRoom?: SimRoom | null;
  alternativeRoom?: SimRoom | null;
  capacityWarning?: boolean | null;
  swapProposal?: {
    smallEventId: string;
    smallEventTitle: string;
    targetRoom: { id: string; name: string; capacity?: number | null };
    fallbackRoom: { id: string; name: string; capacity?: number | null };
  } | null;
}

export interface SimMachine {
  id: string;
  qrToken: string;
  qrRetiredAt?: string | null;
  name: string;
  slug: string;
  type: string;
  status: string;
  dynamicStatus: string;
  location: string;
  specifications: Record<string, string>;
  supportedExperiments: string[];
  safetyProtocols: string[];
  quickStartUrl?: string | null;
  bufferMinutes: number;
  runtimeHours: number;
  maintenanceThresholdHours: number;
  ownerLevel3UnitId: string;
  ownerUnitName?: string | null;
  leadTechnicianId: string;
  leadTechnicianName?: string | null;
  safetyOfficerId: string;
  safetyOfficerName?: string | null;
  imageUrl?: string | null;
  thumbUrl?: string | null;
}

export interface SimBooking {
  id: string;
  machineId: string;
  userId: string;
  startsAt: string;
  endsAt: string;
  actualStartedAt?: string | null;
  actualEndedAt?: string | null;
  status: string;
  experimentNotes?: string | null;
}

export interface SimTrainingRecord {
  id: string;
  userId: string;
  machineId?: string | null;
  machineType?: string | null;
  completedAt?: string | null;
  expiresAt?: string | null;
}

export interface SimConsumable {
  id: string;
  machineId?: string | null;
  name: string;
  unit?: string | null;
  stockLevel: number;
  lowStockThreshold: number;
}

export interface SimRoadmapUser {
  id: string;
  name?: string | null;
  org?: string | null;
  activeHours: number;
  isOverbooked: boolean;
  tasks: {
    id: string;
    title: string;
    hours: number;
    dueDate?: string | null;
    status: string;
    progress?: number | null;
    totalSub?: number | null;
    doneSub?: number | null;
    stuckSubtasks?: { title: string; assigneeName: string; overdueDays: number }[] | null;
  }[];
}

export interface SimWikiDoc {
  id: string;
  title: string;
  content: string;
  orgUnitId: string;
  creatorId: string;
  updatedAt: string;
  creator: SimSimpleUser;
  orgUnit: SimOrgUnit;
}

export interface SimPvcActivity {
  id: string;
  activityName: string;
  academicYear: string;
  status: string;
  submittedById?: string | null;
  submitterName?: string | null;
  approvalUnitCode?: string | null;
  approvalUnitName?: string | null;
  creditHours: number;
  rejectionReason?: string | null;
  evidence?: { files: { id: string; originalName: string }[] } | null;
}

export interface SimPvcDefinition {
  id?: string | null;
  code?: string | null;
  name: string;
  creditHours?: number | null;
  maxCredits?: number | null;
  approvalFlow?: string | null;
  defaultApprovalUnitCode?: string | null;
}

export interface SimPvcOrgUnit {
  code: string;
  name: string;
  parentCode?: string | null;
}

export interface SimPvcSummary {
  total: number;
  pendingCount: number;
  approvedCount: number;
  rejectedCount: number;
  approvedCreditSum: number;
}

export interface SimAnalyticsResponse {
  accessLevel: number;
  personal: {
    byStatus: { name: string; value: number }[];
    byPriority: { name: string; value: number }[];
    slaStats: { name: string; value: number }[];
    points: number;
    meetingBurn: number;
    wikiCount: number;
    dx?: { tasksCreated: number; tasksAssigned: number; meetingsOrganized: number; meetingsAttended: number; totalInteractions: number } | null;
  } | null;
  level3: {
    byAssignee: { name: string; value: number }[];
    leaderboard: { name: string; value: number }[];
    dx: { name: string; tasksCreated: number; tasksAssigned: number; meetingsOrganized: number; meetingsAttended: number; totalInteractions: number }[];
  } | null;
  level2: {
    byTeam: { name: string; value: number }[];
    slaByTeam: { name: string; late: number; onTime: number }[];
    crossTeamTasks: number;
    dx: { name: string; tasksCreated: number; tasksAssigned: number; meetingsOrganized: number; meetingsAttended: number; totalInteractions: number }[];
  } | null;
  level1: {
    byDivision: { name: string; value: number }[];
    slaByDivision: { name: string; late: number; onTime: number }[];
    crossDivTasks: number;
    ghostTelemetry: { name: string; pendingTasksCount: number }[];
  } | null;
}

export interface SimTeamMember {
  id: string;
  name?: string | null;
  email?: string | null;
  role: string;
  velocityPoints?: number | null;
  orgUnit?: SimOrgUnit | null;
  leaderships?: { id: string; title?: string | null; orgUnit?: SimOrgUnit | null }[] | null;
  tasksAssigned?: { id: string; title: string; status: string; dueDate?: string | null }[] | null;
  eventsAssigned?: { id: string; title: string; startTime: string; endTime: string }[] | null;
}

export interface SimTeamOrg {
  id: string;
  name: string;
  level: number;
  parentId?: string | null;
  parent?: { id?: string | null; name: string } | null;
  leaders?: { id: string; title?: string | null; isPrimary?: boolean | null; canApprove?: boolean | null; user?: SimSimpleUser | null }[] | null;
}

export interface SimAdminEquipmentResponse {
  machines: {
    id: string;
    qrToken: string;
    qrRetiredAt?: string | null;
    name: string;
    type: string;
    status: string;
    location: string;
    bufferMinutes: number;
    runtimeHours: number;
    maintenanceThresholdHours: number;
    ownerLevel3UnitId: string;
    leadTechnicianId: string;
    safetyOfficerId: string;
  }[];
  orgUnits: SimOrgUnit[];
  profiles: { id: string; fullName: string; email?: string | null; role: string; department?: string | null }[];
  trainingRecords: SimTrainingRecord[];
  consumables: SimConsumable[];
  notifications: { id: string; title?: string | null; message?: string | null; channel?: string | null; createdAt?: string | null }[];
}

export interface SimNotification {
  id: string;
  content: string;
  isRead: boolean;
  taskId?: string | null;
  type?: string | null;
  actionLinkId?: string | null;
  createdAt: string;
}

export interface SimApiTraceItem {
  id: string;
  method: string;
  path: string;
  status: number;
  ms: number;
  at: string;
}

export type SimTabKey = "tasks" | "calendar" | "qr" | "equipment" | "workspace";
export type SimWorkspaceModule = "menu" | "roadmap" | "pvc" | "wiki" | "analytics" | "team" | "admin";

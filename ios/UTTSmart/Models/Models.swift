import Foundation

// MARK: - Auth

struct LoginRequest: Encodable {
    let email: String
    let password: String
}

struct LoginResponse: Codable {
    let token: String
    let expiresIn: Int?
    let user: MobileUser
}

struct MobileMeResponse: Codable {
    let user: MobileUser
}

struct MobileUser: Codable, Identifiable {
    let id: String
    let name: String?
    let fullName: String?
    let email: String
    let role: String?
    let equipHubRole: String?
    let department: String?
    let orgUnitId: String?

    var displayName: String {
        if let name = name, !name.isEmpty { return name }
        if let fullName = fullName, !fullName.isEmpty { return fullName }
        return email
    }

    var isAdmin: Bool {
        (role ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "admin"
    }

    var normalizedEquipRole: String {
        let r = (equipHubRole ?? role ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if r == "admin" { return "admin" }
        if r == "leader" { return "leader" }
        if r == "lead_technician" || r == "leadtechnician" { return "lead_technician" }
        if r == "safety_officer" || r == "safetyofficer" { return "safety_officer" }
        if r == "supporting_staff" || r == "supportingstaff" { return "supporting_staff" }
        if r == "student" { return "student" }
        return "lecturer"
    }

    var isEquipStaff: Bool {
        ["admin", "lead_technician", "safety_officer", "supporting_staff"].contains(normalizedEquipRole)
    }

    var canManageEquipCatalog: Bool {
        ["admin", "lead_technician"].contains(normalizedEquipRole)
    }
}

// MARK: - Directory & Orgs

struct SimpleUser: Codable, Identifiable, Hashable {
    let id: String
    let name: String?
    let email: String?
    let role: String?
}

struct OrgParentRef: Codable, Hashable {
    let id: String?
    let name: String
}

struct SimpleOrgUnit: Codable, Identifiable, Hashable {
    let id: String
    let name: String
    let level: Int?
    let parentId: String?
    let parent: OrgParentRef?
}

struct DirectoryResponse: Codable {
    let members: [SimpleUser]
    let orgs: [SimpleOrgUnit]
}

// MARK: - Tasks, Boards, Subtasks, Attachments & Trash

struct TaskIdRef: Codable, Hashable {
    let id: String
}

struct BoardItem: Codable, Identifiable, Hashable {
    let id: String
    var name: String
    let userId: String?
    let createdAt: String?
    let tasks: [TaskIdRef]?
}

struct CreateBoardRequest: Encodable {
    let name: String
}

struct TaskCountMeta: Codable {
    let comments: Int?
}

struct TaskSubtaskPreview: Codable, Identifiable {
    let id: String
    let isCompleted: Bool
}

struct TaskBlockerRef: Codable, Identifiable, Hashable {
    let id: String
    let title: String
    let status: String
}

struct TaskBoardRef: Codable, Identifiable, Hashable {
    let id: String
    let name: String
}

struct TaskItem: Codable, Identifiable {
    let id: String
    var title: String
    var description: String?
    var status: String
    var taskType: String?
    var priority: String
    var dueDate: String?
    var pendingDueDate: String?
    var extensionRequestedBy: String?
    var estimatedHours: Double?
    var loggedHours: Double?
    var isTimerRunning: Bool?
    var timerStartedAt: String?
    var isBlocked: Bool?
    var isPrivate: Bool?
    var isArchived: Bool?
    var createdAt: String?
    var assignees: [SimpleUser]?
    var assigneeGroups: [SimpleOrgUnit]?
    var creator: SimpleUser?
    var _count: TaskCountMeta?
    var subtasks: [TaskSubtaskPreview]?
    var blockedBy: [TaskBlockerRef]?
    var boards: [TaskBoardRef]?

    var completedSubtaskCount: Int {
        subtasks?.filter { $0.isCompleted }.count ?? 0
    }

    var totalSubtaskCount: Int {
        subtasks?.count ?? 0
    }

    var commentCount: Int {
        _count?.comments ?? 0
    }
}

struct TrashTaskItem: Codable, Identifiable {
    let id: String
    let title: String
    let deletedAt: String?
    let creator: SimpleUser?
}

struct SubtaskItem: Codable, Identifiable {
    let id: String
    var title: String
    var isCompleted: Bool
    var dueDate: String?
    var assignee: SimpleUser?
}

struct CommentAuthor: Codable {
    let name: String?
    let role: String?
}

struct TaskCommentItem: Codable, Identifiable {
    let id: String
    let content: String
    let createdAt: String
    let user: CommentAuthor?
}

struct TaskActivityUser: Codable {
    let name: String?
}

struct TaskActivityItem: Codable, Identifiable {
    let id: String
    let actionText: String
    let createdAt: String
    let user: TaskActivityUser?
}

struct TaskAttachmentItem: Codable, Identifiable {
    let id: String
    let fileName: String
    let fileUrl: String
    let uploaderId: String?
    let createdAt: String?
    let canDelete: Bool?
}

struct CreateTaskRequest: Encodable {
    let title: String
    let description: String?
    let status: String
    let taskType: String
    let priority: String
    let dueDate: String?
    let estimatedHours: Double?
    let isPrivate: Bool
    let assigneeIds: [String]
    let assigneeGroupIds: [String]?
    let boardId: String?
}

struct IngestTaskRequest: Encodable {
    let rawText: String
    let boardId: String?
}

struct IngestTaskResponse: Codable {
    let success: Bool
    let task: TaskItem?
}

struct PatchTaskRequest: Encodable {
    var title: String?
    var description: String?
    var status: String?
    var priority: String?
    var taskType: String?
    var dueDate: String?
    var estimatedHours: Double?
    var isPrivate: Bool?
    var isArchived: Bool?
    var addBlockerId: String?
    var removeBlockerId: String?
    var addBoardId: String?
    var removeBoardId: String?
    var pendingDueDate: String?
    var approveExtension: Bool?
    var rejectExtension: Bool?
    var assigneeIds: [String]?
    var assigneeGroupIds: [String]?
}

struct UpdateTaskStatusRequest: Encodable {
    let status: String
}

struct CreateSubtaskRequest: Encodable {
    let title: String
    var assigneeId: String? = nil
}

struct ToggleSubtaskRequest: Encodable {
    let isCompleted: Bool
}

struct CreateCommentRequest: Encodable {
    let content: String
}

// MARK: - Calendar & Rooms

struct CalendarOrganizer: Codable {
    let id: String?
    let name: String?
    let email: String?
}

struct CalendarRoomRef: Codable {
    let id: String?
    let name: String?
    let capacity: Int?
    let approverId: String?
    let keyPersonId: String?
}

struct EventRsvpItem: Codable {
    let userId: String
    let status: String
}

struct CalendarEventItem: Codable, Identifiable {
    let id: String
    let title: String
    let description: String?
    let startTime: String
    let endTime: String
    let isPrivate: Bool?
    let meetingLink: String?
    let chair: String?
    let approvalStatus: String?
    let isMachineBooking: Bool?
    let bookingId: String?
    let bookingStatus: String?
    let organizerId: String?
    let organizer: CalendarOrganizer?
    let room: CalendarRoomRef?
    let attendees: [SimpleUser]?
    let rsvps: [EventRsvpItem]?
}

struct RoomItem: Codable, Identifiable, Hashable {
    let id: String
    let name: String
    let capacity: Int
    let keyPerson: SimpleUser?
    let cateringPerson: SimpleUser?
    let itPerson: SimpleUser?
    let approver: SimpleUser?
}

struct RoomSuggestRequest: Encodable {
    let startTime: String
    let endTime: String
    let participantCount: Int
    let selectedRoomId: String?
}

struct RoomRefBasic: Codable, Hashable {
    let id: String
    let name: String
    let capacity: Int?
}

struct SwapProposalItem: Codable {
    let smallEventId: String
    let smallEventTitle: String
    let targetRoom: RoomRefBasic
    let fallbackRoom: RoomRefBasic
}

struct RoomSuggestResponse: Codable {
    let suggestedRoom: RoomItem?
    let alternativeRoom: RoomItem?
    let capacityWarning: Bool?
    let swapProposal: SwapProposalItem?
}

struct CreateEventRequest: Encodable {
    let title: String
    let description: String?
    let startTime: String
    let endTime: String
    let chair: String?
    let isPrivate: Bool
    let meetingLink: String?
    let roomId: String?
    let attendeeIds: [String]
}

struct EventRsvpRequest: Encodable {
    let status: String
}

struct EventAnnouncementRequest: Encodable {
    let message: String
}

struct PatchEventApprovalRequest: Encodable {
    let approvalStatus: String
    let reason: String?
}

struct CreateSwapRequest: Encodable {
    let largeEventId: String
    let smallEventId: String
    let targetRoomId: String
    let fallbackRoomId: String
}

struct PatchSwapRequest: Encodable {
    let swapRequestId: String
    let action: String
}

struct UpsertRoomRequest: Encodable {
    let id: String?
    let name: String
    let capacity: Int
    let approverId: String?
    let keyPersonId: String?
    let cateringPersonId: String?
    let itPersonId: String?
}

struct CalendarIntegrationsResponse: Codable {
    struct IcsInfo: Codable {
        let enabled: Bool
        let feedUrl: String
        let googleSubscribeUrl: String
    }
    struct GoogleInfo: Codable {
        let oauthEnabled: Bool
        let connected: Bool
        let reason: String?
    }
    let ics: IcsInfo?
    let google: GoogleInfo?
}

// MARK: - Equipment, QR, Bookings & Admin

struct TrainingRecordItem: Codable, Identifiable {
    let id: String
    let userId: String
    let machineId: String?
    let machineType: String?
    let completedAt: String?
    let expiresAt: String?
}

struct ConsumableItem: Codable, Identifiable {
    let id: String
    let machineId: String?
    let name: String
    let unit: String?
    let stockLevel: Double
    let lowStockThreshold: Double
    let requiredPerHour: Double?
}

struct MobileEquipmentResponse: Codable {
    let currentUser: MobileUser?
    let matchedMachine: MachineItem?
    let machines: [MachineItem]
    let myBookings: [BookingItem]
    let activeBookings: [BookingItem]?
    let orgUnits: [SimpleOrgUnit]?
    let trainingRecords: [TrainingRecordItem]?
    let consumables: [ConsumableItem]?
}

struct MachineItem: Codable, Identifiable {
    let id: String
    let qrToken: String
    let qrRetiredAt: String?
    let name: String
    let slug: String
    let type: String
    let status: String
    let dynamicStatus: String
    let location: String
    let specifications: [String: String]
    let supportedExperiments: [String]
    let safetyProtocols: [String]
    let quickStartUrl: String?
    let bufferMinutes: Int
    let runtimeHours: Double
    let maintenanceThresholdHours: Double
    let ownerLevel3UnitId: String
    let ownerUnitName: String?
    let leadTechnicianId: String
    let leadTechnicianName: String?
    let safetyOfficerId: String
    let safetyOfficerName: String?
    let imageUrl: String?
    let thumbUrl: String?

    var remainingHours: Double {
        max(0, maintenanceThresholdHours - runtimeHours)
    }

    var sortedSpecs: [MachineSpecPair] {
        specifications
            .filter { $0.key != "imageUrl" && $0.key != "Ảnh minh họa" && !$0.value.isEmpty }
            .sorted { $0.key < $1.key }
            .map { MachineSpecPair(key: $0.key, value: $0.value) }
    }
}

struct MachineSpecPair: Identifiable, Hashable {
    var id: String { key }
    let key: String
    let value: String
}

struct BookingItem: Codable, Identifiable {
    let id: String
    let machineId: String
    let userId: String
    let startsAt: String
    let endsAt: String
    let actualStartedAt: String?
    let actualEndedAt: String?
    let status: String
    let experimentNotes: String?
}

struct CreateBookingRequest: Encodable {
    let machineId: String
    let startsAt: String
    let endsAt: String
    let experimentNotes: String
    let consumablesConfirmed: Bool
    let trainingAcknowledged: Bool
    let notificationAcknowledged: Bool
}

struct CreateBookingResponse: Codable {
    let id: String
    let status: String
}

struct CheckOutRequest: Encodable {
    let publicNote: String
    let consumablesUsed: String
    let issueReported: Bool
}

struct ExtendBookingRequest: Encodable {
    let minutes: Int
}

struct ExtendBookingResponse: Codable {
    let canExtend: Bool
    let proposedEndsAt: String?
}

struct CreateWaitlistRequest: Encodable {
    let machineId: String
    let desiredStartsAt: String
    let desiredEndsAt: String
}

struct CreateIncidentRequest: Encodable {
    let machineId: String
    let bookingId: String?
    let message: String
}

struct AdminEquipmentProfile: Codable, Identifiable {
    let id: String
    let fullName: String
    let email: String?
    let role: String
    let department: String?
    let orgUnitId: String?
}

struct AdminMachineSummary: Codable, Identifiable {
    let id: String
    let qrToken: String
    let qrRetiredAt: String?
    let name: String
    let type: String
    let status: String
    let location: String
    let bufferMinutes: Int
    let runtimeHours: Double
    let maintenanceThresholdHours: Double
    let ownerLevel3UnitId: String
    let leadTechnicianId: String
    let safetyOfficerId: String
}

struct AdminNotificationLog: Codable, Identifiable {
    let id: String
    let userId: String?
    let channel: String?
    let title: String?
    let message: String?
    let status: String?
    let createdAt: String?
}

struct AdminEquipmentResponse: Codable {
    let machines: [AdminMachineSummary]
    let orgUnits: [SimpleOrgUnit]
    let profiles: [AdminEquipmentProfile]
    let trainingRecords: [TrainingRecordItem]
    let consumables: [ConsumableItem]
    let notifications: [AdminNotificationLog]
}

struct MachineAdminUpsertRequest: Encodable {
    let name: String
    let type: String
    let status: String
    let location: String
    let bufferMinutes: Int
    let runtimeHours: Double
    let maintenanceThresholdHours: Double
    let ownerLevel3UnitId: String
    let leadTechnicianId: String
    let safetyOfficerId: String
}

struct MachineQrActionRequest: Encodable {
    let action: String
    let redirectMachineId: String?
}

struct MaintenanceActionRequest: Encodable {
    let machineId: String
    let action: String
    let description: String?
}

struct CreateConsumableRequest: Encodable {
    let name: String
    let machineId: String?
    let stockLevel: Double
    let lowStockThreshold: Double
}

struct PatchConsumableRequest: Encodable {
    let id: String
    let stockLevel: Double
}

struct DeleteByIdRequest: Encodable {
    let id: String
}

struct GrantTrainingRequest: Encodable {
    let userId: String
    let machineId: String?
    let machineType: String?
    let expiresAt: String?
}

struct AssignEquipRoleRequest: Encodable {
    let userId: String
    let equipHubRole: String
}

struct UiTextResponse: Codable {
    let defaults: [String: [String: String]]
    let overrides: [String: [String: String]]
}

struct PatchUiTextRequest: Encodable {
    let locale: String
    let key: String
    let value: String
}

// MARK: - Roadmap, Wiki, PVCD, Analytics, Team

struct RoadmapStuckSubtask: Codable, Hashable {
    let title: String
    let assigneeName: String
    let overdueDays: Int
}

struct RoadmapTaskItem: Codable, Identifiable {
    let id: String
    let title: String
    let hours: Double
    let dueDate: String?
    let status: String
    let progress: Int?
    let totalSub: Int?
    let doneSub: Int?
    let stuckSubtasks: [RoadmapStuckSubtask]?
}

struct RoadmapUserItem: Codable, Identifiable {
    let id: String
    let name: String?
    let org: String?
    let activeHours: Double
    let isOverbooked: Bool
    let tasks: [RoadmapTaskItem]
}

struct WikiDocItem: Codable, Identifiable {
    let id: String
    let title: String
    let content: String
    let orgUnitId: String
    let creatorId: String
    let updatedAt: String
    let creator: SimpleUser
    let orgUnit: SimpleOrgUnit
}

struct WikiListResponse: Codable {
    let documents: [WikiDocItem]
    let orgs: [SimpleOrgUnit]
}

struct CreateWikiRequest: Encodable {
    let title: String
    let content: String
    let orgUnitId: String
}

struct PvcEvidenceFile: Codable, Identifiable {
    let id: String
    let originalName: String
}

struct PvcEvidenceWrap: Codable {
    let hasEvidence: Bool?
    let files: [PvcEvidenceFile]
}

struct PvcActivityItem: Codable, Identifiable {
    let id: String
    let activityName: String
    let academicYear: String
    let status: String
    let submittedById: String?
    let submitterName: String?
    let approvalUnitCode: String?
    let approvalUnitName: String?
    let creditHours: Double
    let rejectionReason: String?
    let evidence: PvcEvidenceWrap?
}

struct PvcSummary: Codable {
    let total: Int
    let pendingCount: Int
    let approvedCount: Int
    let rejectedCount: Int
    let approvedCreditSum: Double
}

struct PvcListResponse: Codable {
    let activities: [PvcActivityItem]
    let summary: PvcSummary
}

struct PvcDefinitionItem: Codable, Identifiable {
    var id: String { code ?? rawId ?? name }
    let rawId: String?
    let code: String?
    let name: String
    let creditHours: Double?
    let maxCredits: Double?
    let approvalFlow: String?
    let requiredSpecialty: String?
    let defaultApprovalUnitCode: String?

    enum CodingKeys: String, CodingKey {
        case rawId = "id"
        case code, name, creditHours, maxCredits, approvalFlow, requiredSpecialty, defaultApprovalUnitCode
    }

    var effectiveCredits: Double { maxCredits ?? creditHours ?? 0 }
    var effectiveCode: String { code ?? rawId ?? "" }
}

struct PvcDefinitionsResponse: Codable {
    let definitions: [PvcDefinitionItem]
}

struct PvcOrgUnitItem: Codable, Identifiable {
    var id: String { code }
    let code: String
    let name: String
    let parentCode: String?
}

struct PvcOrgUnitsResponse: Codable {
    let orgUnits: [PvcOrgUnitItem]
}

struct PvcUserContextResponse: Codable {
    struct Ctx: Codable {
        let role: String?
        let pvcRole: String?
        let approvalOrgUnitIds: [String]?
        let submitableOrgUnitCodes: [String]?
    }
    let context: Ctx
}

struct PvcDecisionRequest: Encodable {
    let status: String
    let rejectionReason: String?
}

struct PvcForwardRequest: Encodable {
    let toUnitCode: String
    let note: String?
}

struct PvcBulkDecisionRequest: Encodable {
    let status: String
}

struct AnalyticsNameVal: Codable, Identifiable {
    var id: String { name }
    let name: String
    let value: Double
}

struct AnalyticsSlaVal: Codable, Identifiable {
    var id: String { name }
    let name: String
    let late: Int
    let onTime: Int
}

struct AnalyticsDxRow: Codable, Identifiable {
    var id: String { name }
    let name: String
    let tasksCreated: Int
    let tasksAssigned: Int
    let meetingsOrganized: Int
    let meetingsAttended: Int
    let totalInteractions: Int
    let headcount: Int
}

struct AnalyticsPersonalDx: Codable {
    let tasksCreated: Int
    let tasksAssigned: Int
    let meetingsOrganized: Int
    let meetingsAttended: Int
    let totalInteractions: Int
    let headcount: Int
}

struct AnalyticsResponse: Codable {
    struct Personal: Codable {
        let byStatus: [AnalyticsNameVal]
        let byPriority: [AnalyticsNameVal]
        let slaStats: [AnalyticsNameVal]
        let points: Double
        let meetingBurn: Double
        let wikiCount: Int
        let dx: AnalyticsPersonalDx?
    }
    struct Level3: Codable {
        let byAssignee: [AnalyticsNameVal]
        let leaderboard: [AnalyticsNameVal]
        let dx: [AnalyticsDxRow]
    }
    struct Level2: Codable {
        let byTeam: [AnalyticsNameVal]
        let slaByTeam: [AnalyticsSlaVal]
        let crossTeamTasks: Int
        let dx: [AnalyticsDxRow]
    }
    struct GhostRow: Codable, Identifiable {
        var id: String { name }
        let name: String
        let pendingTasksCount: Int
    }
    struct Level1: Codable {
        let byDivision: [AnalyticsNameVal]
        let slaByDivision: [AnalyticsSlaVal]
        let crossDivTasks: Int
        let ghostTelemetry: [GhostRow]
        let dx: AnalyticsDxRow?
    }
    let accessLevel: Int
    let personal: Personal?
    let level3: Level3?
    let level2: Level2?
    let level1: Level1?
}

struct TeamMemberLeadership: Codable, Identifiable {
    let id: String
    let title: String?
    let isPrimary: Bool?
    let orgUnit: SimpleOrgUnit?
}

struct TeamMemberTask: Codable, Identifiable {
    let id: String
    let title: String
    let status: String
    let dueDate: String?
    let estimatedHours: Double?
}

struct TeamMemberEvent: Codable, Identifiable {
    let id: String
    let title: String
    let startTime: String
    let endTime: String
}

struct TeamMemberItem: Codable, Identifiable {
    let id: String
    let name: String?
    let email: String?
    let role: String
    let velocityPoints: Int?
    let orgUnit: SimpleOrgUnit?
    let leaderships: [TeamMemberLeadership]?
    let tasksAssigned: [TeamMemberTask]?
    let eventsAssigned: [TeamMemberEvent]?
}

struct TeamOrgLeader: Codable, Identifiable {
    let id: String
    let title: String?
    let isPrimary: Bool?
    let canApprove: Bool?
    let user: SimpleUser?
}

struct TeamOrgItem: Codable, Identifiable {
    let id: String
    let name: String
    let level: Int
    let parentId: String?
    let parent: OrgParentRef?
    let leaders: [TeamOrgLeader]?
}

struct TeamResponse: Codable {
    let members: [TeamMemberItem]
    let orgs: [TeamOrgItem]
}

struct CreateTeamMemberRequest: Encodable {
    let name: String
    let email: String
    let role: String
    let orgUnitId: String?
}

// MARK: - Notifications & Preferences

struct NotificationItem: Codable, Identifiable {
    let id: String
    let content: String
    var isRead: Bool
    let taskId: String?
    let type: String?
    let actionLinkId: String?
    let createdAt: String
}

struct MarkNotificationReadRequest: Encodable {
    let id: String?
    let markAllRead: Bool?
}

struct UserPreferencesResponse: Codable {
    let id: String
    let email: String?
    let name: String?
    let role: String?
    let pvcRole: String?
    let emailEnabled: Bool?
    let pushEnabled: Bool?
    let dailyBriefingEnabled: Bool?
    let weeklyBriefingEnabled: Bool?
}

struct UpdateWeeklyPrefRequest: Encodable {
    let weeklyBriefingEnabled: Bool
}

// MARK: - AI Chatbot (Read-Only Text-to-Text & Speech-to-Speech)

struct AiChatHistoryTurn: Codable, Hashable {
    let role: String
    let content: String
}

struct AiChatRequest: Encodable {
    let message: String
    let mode: String
    let history: [AiChatHistoryTurn]
}

struct AiChatCard: Codable, Identifiable, Hashable {
    let id: String
    let kind: String
    let title: String
    let subtitle: String
    let badge: String
    let tone: String
}

struct AiChatResponse: Codable {
    let replyId: String
    let displayText: String
    let spokenText: String
    let cards: [AiChatCard]
    let suggestions: [String]
    let providerMode: String
    let modelName: String
    let generatedAt: String
}

struct AiVocabularyResponse: Codable {
    let contextualStrings: [String]
    let llmConfigured: Bool
    let model: String
}

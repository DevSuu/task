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
}

// MARK: - Tasks & Subtasks & Comments

struct SimpleUser: Codable, Identifiable, Hashable {
    let id: String
    let name: String?
    let email: String?
    let role: String?
}

struct SimpleOrgUnit: Codable, Identifiable, Hashable {
    let id: String
    let name: String
    let level: Int?
}

struct TaskCountMeta: Codable {
    let comments: Int?
}

struct TaskSubtaskPreview: Codable, Identifiable {
    let id: String
    let isCompleted: Bool
}

struct TaskItem: Codable, Identifiable {
    let id: String
    var title: String
    var description: String?
    var status: String
    var taskType: String?
    var priority: String
    var dueDate: String?
    var estimatedHours: Double?
    var isPrivate: Bool?
    var createdAt: String?
    var assignees: [SimpleUser]?
    var assigneeGroups: [SimpleOrgUnit]?
    var creator: SimpleUser?
    var _count: TaskCountMeta?
    var subtasks: [TaskSubtaskPreview]?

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

struct DirectoryResponse: Codable {
    let members: [SimpleUser]
    let orgs: [SimpleOrgUnit]
}

struct CreateTaskRequest: Encodable {
    let title: String
    let description: String?
    let status: String
    let taskType: String
    let priority: String
    let dueDate: String?
    let isPrivate: Bool
    let assigneeIds: [String]
}

struct UpdateTaskStatusRequest: Encodable {
    let status: String
}

struct CreateSubtaskRequest: Encodable {
    let title: String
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
}

struct CalendarRoomRef: Codable {
    let id: String?
    let name: String?
    let capacity: Int?
}

struct CalendarEventItem: Codable, Identifiable {
    let id: String
    let title: String
    let description: String?
    let startTime: String
    let endTime: String
    let isPrivate: Bool?
    let meetingLink: String?
    let approvalStatus: String?
    let isMachineBooking: Bool?
    let bookingId: String?
    let bookingStatus: String?
    let organizerId: String?
    let organizer: CalendarOrganizer?
    let room: CalendarRoomRef?
}

struct RoomItem: Codable, Identifiable, Hashable {
    let id: String
    let name: String
    let capacity: Int
    let keyPerson: SimpleUser?
    let itPerson: SimpleUser?
    let approver: SimpleUser?
}

struct RoomSuggestRequest: Encodable {
    let startTime: String
    let endTime: String
    let participantCount: Int
    let selectedRoomId: String?
}

struct RoomSuggestResponse: Codable {
    let suggestedRoom: RoomItem?
    let alternativeRoom: RoomItem?
    let capacityWarning: Bool?
}

struct CreateEventRequest: Encodable {
    let title: String
    let description: String?
    let startTime: String
    let endTime: String
    let isPrivate: Bool
    let meetingLink: String?
    let roomId: String?
    let attendeeIds: [String]
}

// MARK: - Equipment & QR Bookings

struct MobileEquipmentResponse: Codable {
    let currentUser: MobileUser?
    let matchedMachine: MachineItem?
    let machines: [MachineItem]
    let myBookings: [BookingItem]
    let activeBookings: [BookingItem]?
    let orgUnits: [SimpleOrgUnit]?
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

struct CreateIncidentRequest: Encodable {
    let machineId: String
    let bookingId: String?
    let message: String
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

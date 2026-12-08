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

export interface QuickJumpModule {
  id: string;
  label: string;
  path: string;
  icon: string;
  group: "Công việc" | "Cơ sở vật chất" | "Hiệu suất & Nhân sự" | "Quản trị";
}

export const QUICK_JUMP_MODULES: QuickJumpModule[] = [
  { id: "board", label: "Bảng Kanban", path: "/dashboard", icon: "📋", group: "Công việc" },
  { id: "calendar", label: "Lịch biểu", path: "/dashboard/calendar", icon: "📅", group: "Công việc" },
  { id: "roadmap", label: "Lộ trình", path: "/dashboard/roadmap", icon: "🗺️", group: "Công việc" },

  { id: "rooms", label: "Phòng họp", path: "/dashboard/rooms", icon: "🏢", group: "Cơ sở vật chất" },
  { id: "hub", label: "Cổng QR Hub", path: "/hub", icon: "🏷️", group: "Cơ sở vật chất" },
  { id: "machines", label: "Danh mục TB", path: "/machines", icon: "⚙️", group: "Cơ sở vật chất" },
  { id: "equip_cal", label: "Lịch Thiết bị", path: "/machines/calendar", icon: "🗓️", group: "Cơ sở vật chất" },
  { id: "wiki", label: "Tài liệu Wiki", path: "/dashboard/wiki", icon: "📖", group: "Cơ sở vật chất" },

  { id: "pvc", label: "PVCD", path: "/dashboard/pvc", icon: "📈", group: "Hiệu suất & Nhân sự" },
  { id: "analytics", label: "Thống kê", path: "/dashboard/analytics", icon: "📊", group: "Hiệu suất & Nhân sự" },
  { id: "team", label: "Thành viên", path: "/dashboard/team", icon: "👥", group: "Hiệu suất & Nhân sự" },
  { id: "trash", label: "Thùng rác", path: "/dashboard/trash", icon: "🗑️", group: "Hiệu suất & Nhân sự" },

  { id: "admin_i18n", label: "Quản trị UI", path: "/dashboard/admin", icon: "👑", group: "Quản trị" },
  { id: "admin_machines", label: "Tài sản QR", path: "/admin/machines", icon: "🏷️", group: "Quản trị" },
  { id: "admin_users", label: "Thành viên TB", path: "/admin/users", icon: "👥", group: "Quản trị" },
  { id: "admin_training", label: "Đào tạo TB", path: "/admin/training", icon: "🎓", group: "Quản trị" },
  { id: "admin_maint", label: "Bảo trì TB", path: "/admin/maintenance", icon: "🛡️", group: "Quản trị" },
  { id: "admin_consum", label: "Vật tư TB", path: "/admin/consumables", icon: "📦", group: "Quản trị" },
  { id: "admin_notif", label: "Thông báo TB", path: "/admin/notifications", icon: "🔔", group: "Quản trị" },
];

export interface MachineItem {
  id: string;
  name: string;
  code?: string | null;
  qrToken: string;
  status: string;
  location?: string | null;
}

export interface EquipmentPayload {
  machines: MachineItem[];
}

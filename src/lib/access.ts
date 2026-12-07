import type { Profile } from "./types";

export function canManageMachines(profile: Profile | null | undefined) {
  if (!profile) {
    return false;
  }

  return profile.role === "admin" || profile.role === "lead_technician";
}

export function canActForUser(actor: Profile | null | undefined, targetUserId: string, profiles?: Profile[]) {
  if (!actor) {
    return false;
  }

  if (actor.id === targetUserId || actor.role === "admin" || actor.role === "lead_technician" || actor.role === "supporting_staff") {
    return true;
  }

  // Leader can act for members of their own organizational unit
  if (actor.role === "leader" && actor.orgUnitId && profiles) {
    const target = profiles.find((p) => p.id === targetUserId);
    if (target && target.orgUnitId === actor.orgUnitId) {
      // Bảo vệ dữ liệu cá nhân & tính độc lập chuyên môn:
      // Leader chỉ được phép đặt lịch / thao tác hộ cho Sinh viên (student) hoặc Nghiên cứu viên (researcher) cấp dưới.
      // Tuyệt đối không được phép thao tác hộ cho Giảng viên (lecturer), Kỹ thuật viên (technician), hoặc các Leader/Admin khác.
      return target.role === "student" || target.role === "researcher";
    }
  }

  return false;
}

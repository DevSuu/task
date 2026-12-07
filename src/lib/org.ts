import type { AppData, Machine, OrgUnit, Profile } from "./types";

export function unitPath(unitId: string | undefined, data: AppData, visited = new Set<string>()): OrgUnit[] {
  if (!unitId || visited.has(unitId)) {
    return [];
  }

  visited.add(unitId);
  const unit = data.orgUnits.find((candidate) => candidate.id === unitId);

  if (!unit) {
    return [];
  }

  return [...unitPath(unit.parentId, data, visited), unit];
}

export function unitPathLabel(unitId: string | undefined, data: AppData) {
  const path = unitPath(unitId, data);
  return path.length > 0 ? path.map((unit) => unit.name).join(" / ") : "No unit assigned";
}

export function level3Recipients(machine: Machine, data: AppData) {
  return data.profiles.filter(
    (profile) =>
      profile.orgUnitId === machine.ownerLevel3UnitId &&
      (profile.role === "lead_technician" || profile.role === "supporting_staff"),
  );
}

export function bookingNotificationRecipients(machine: Machine, requester: Profile, data: AppData) {
  // 1. Leaders of the unit are the direct approvers ("to")
  const unitLeaders = data.profiles.filter(
    (profile) => profile.orgUnitId === machine.ownerLevel3UnitId && profile.role === "leader"
  );

  const to = unitLeaders.length > 0 ? uniqueProfiles(unitLeaders) : uniqueProfiles([
    data.profiles.find((profile) => profile.role === "admin")
  ]);

  // 2. Lead Technician, Safety Officer, and Advisor are copied ("cc")
  const leadTech = data.profiles.find((profile) => profile.id === machine.leadTechnicianId);
  const safetyOff = data.profiles.find((profile) => profile.id === machine.safetyOfficerId);

  const cc = uniqueProfiles([
    leadTech,
    safetyOff,
    ...(requester.role === "student" ? [data.profiles.find((profile) => profile.id === requester.advisorId)] : []),
  ]);

  return {
    to,
    cc: cc.filter((profile) => !to.some((recipient) => recipient.id === profile.id)),
  };
}

function uniqueProfiles(profiles: Array<Profile | undefined>) {
  const seen = new Set<string>();
  return profiles.filter((profile): profile is Profile => {
    if (!profile || seen.has(profile.id)) {
      return false;
    }

    seen.add(profile.id);
    return true;
  });
}

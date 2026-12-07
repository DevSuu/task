import { describe, expect, it } from "vitest";
import { canActForUser, canManageMachines } from "./access";
import type { Profile } from "./types";

describe("Access Control Layer (canActForUser & canManageMachines)", () => {
  const admin: Profile = { id: "u-admin", fullName: "Admin User", email: "admin@utt.edu.vn", role: "admin", department: "IT" };
  const leadTech: Profile = { id: "u-tech", fullName: "Lead Tech", email: "tech@utt.edu.vn", role: "lead_technician", department: "Lab" };
  const staff: Profile = { id: "u-staff", fullName: "Supporting Staff", email: "staff@utt.edu.vn", role: "supporting_staff", department: "Lab" };
  const leaderDept3A: Profile = { id: "u-leader-3a", fullName: "Leader 3A", email: "l3a@utt.edu.vn", role: "leader", department: "Dept A", orgUnitId: "ou-dept3-a" };
  const studentDept3A: Profile = { id: "u-stud-3a", fullName: "Student 3A", email: "s3a@utt.edu.vn", role: "student", department: "Dept A", orgUnitId: "ou-dept3-a" };
  const studentDept3B: Profile = { id: "u-stud-3b", fullName: "Student 3B", email: "s3b@utt.edu.vn", role: "student", department: "Dept B", orgUnitId: "ou-dept3-b" };

  const profiles: Profile[] = [admin, leadTech, staff, leaderDept3A, studentDept3A, studentDept3B];

  describe("canActForUser - Permutations", () => {
    it("allows a user to act on their own behalf", () => {
      expect(canActForUser(studentDept3A, "u-stud-3a")).toBe(true);
      expect(canActForUser(studentDept3B, "u-stud-3b")).toBe(true);
    });

    it("allows admin, lead technician, and supporting staff to act on behalf of anyone", () => {
      expect(canActForUser(admin, "u-stud-3a")).toBe(true);
      expect(canActForUser(leadTech, "u-stud-3b")).toBe(true);
      expect(canActForUser(staff, "u-leader-3a")).toBe(true);
    });

    it("allows a department leader to act on behalf of a student in the same organizational unit", () => {
      expect(canActForUser(leaderDept3A, "u-stud-3a", profiles)).toBe(true);
    });

    it("denies a department leader to act on behalf of a student in a different organizational unit", () => {
      expect(canActForUser(leaderDept3A, "u-stud-3b", profiles)).toBe(false);
    });

    it("denies a department leader to act on behalf of another leader, lecturer, or technician in the same unit to protect their independence", () => {
      const anotherLeader: Profile = { id: "u-leader-3a-2", fullName: "Leader 3A-2", email: "l3a2@utt.edu.vn", role: "leader", department: "Dept A", orgUnitId: "ou-dept3-a" };
      const lecturer: Profile = { id: "u-lecturer-3a", fullName: "Lecturer 3A", email: "lec3a@utt.edu.vn", role: "lecturer", department: "Dept A", orgUnitId: "ou-dept3-a" };
      const updatedProfiles = [...profiles, anotherLeader, lecturer];
      
      expect(canActForUser(leaderDept3A, "u-leader-3a-2", updatedProfiles)).toBe(false);
      expect(canActForUser(leaderDept3A, "u-lecturer-3a", updatedProfiles)).toBe(false);
    });

    it("denies a standard student to act on behalf of another student", () => {
      expect(canActForUser(studentDept3A, "u-stud-3b", profiles)).toBe(false);
    });

    it("fails gracefully if profiles list is missing for leader evaluation", () => {
      expect(canActForUser(leaderDept3A, "u-stud-3a")).toBe(false);
    });
  });

  describe("canManageMachines", () => {
    it("allows admin and lead technician to manage machines", () => {
      expect(canManageMachines(admin)).toBe(true);
      expect(canManageMachines(leadTech)).toBe(true);
    });

    it("denies supporting staff, leaders, and standard students to manage machines", () => {
      expect(canManageMachines(staff)).toBe(false);
      expect(canManageMachines(leaderDept3A)).toBe(false);
      expect(canManageMachines(studentDept3A)).toBe(false);
    });
  });
});

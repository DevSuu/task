"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Search } from "lucide-react";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { unitPathLabel } from "@/lib/org";
import type { OrgUnit, Profile } from "@/lib/types";

interface AdminUsersClientProps {
  profiles: Profile[];
  orgUnits: OrgUnit[];
  canAssignRoles?: boolean;
}

const EQUIP_ROLES = [
  { value: "", labelVi: "Mặc định theo hồ sơ trường", labelEn: "Default university role" },
  { value: "lead_technician", labelVi: "Kỹ thuật viên trưởng (Lead Technician)", labelEn: "Lead Technician" },
  { value: "safety_officer", labelVi: "Cán bộ An toàn Lab (Safety Officer)", labelEn: "Safety Officer" },
  { value: "supporting_staff", labelVi: "Cán bộ Hỗ trợ (Supporting Staff)", labelEn: "Supporting Staff" },
  { value: "researcher", labelVi: "Nghiên cứu viên (Researcher)", labelEn: "Researcher" },
  { value: "lecturer", labelVi: "Giảng viên (Lecturer)", labelEn: "Lecturer" },
  { value: "student", labelVi: "Sinh viên (Student)", labelEn: "Student" },
];

export function AdminUsersClient({ profiles: initialProfiles, orgUnits, canAssignRoles = false }: AdminUsersClientProps) {
  const { t, language } = useLanguage();
  const router = useRouter();
  const [profiles, setProfiles] = useState<Profile[]>(initialProfiles);
  const [query, setQuery] = useState("");

  const filteredProfiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.role.toLowerCase().includes(q)
    );
  }, [profiles, query]);

  const handleRoleChange = async (userId: string, equipHubRole: string) => {
    try {
      const res = await fetch("/api/admin/equip-users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, equipHubRole }),
      });
      if (res.ok) {
        if (equipHubRole) {
          setProfiles((prev) => prev.map((p) => (p.id === userId ? { ...p, role: equipHubRole as any } : p)));
        }
        toast.success(language === "vi" ? "Đã cập nhật vai trò thiết bị!" : "Updated EquipHub role!");
        router.refresh();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Không thể cập nhật vai trò.");
      }
    } catch {
      toast.error("Lỗi kết nối máy chủ.");
    }
  };

  return (
    <>
      <div className="eq-title-section">
        <h1 className="eq-title">{t.equipment.usersTitle}</h1>
        <p className="eq-subtitle">{t.equipment.usersSubtitle}</p>
      </div>

      <section className="eq-panel" style={{ marginBottom: "2rem" }}>
        <div className="eq-panel-title-bar">
          <h2 className="eq-panel-title">{t.equipment.universityStructure || "Cơ cấu Đơn vị Phòng Lab & Bộ môn"}</h2>
        </div>
        <div className="eq-grid eq-grid-3">
          {orgUnits
            .filter((unit) => unit.level === 3)
            .map((unit) => {
              const lecturers = profiles.filter((profile) => profile.orgUnitId === unit.id && profile.role === "lecturer");
              const operators = profiles.filter(
                (profile) => profile.orgUnitId === unit.id && (profile.role === "lead_technician" || profile.role === "supporting_staff" || profile.role === "safety_officer")
              );

              return (
                <div key={unit.id} className="eq-card" style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                  <p className="eq-card-title" style={{ fontSize: "1rem" }}>{unit.name}</p>
                  <p className="eq-card-subtitle" style={{ fontSize: "0.675rem" }}>{unitPathLabel(unit.id, { orgUnits } as any)}</p>
                  <div className="eq-card-body" style={{ marginTop: "0.75rem", paddingTop: "0.75rem" }}>
                    <p className="eq-card-item">
                      {(t.equipment.lecturersCount || "{count} lecturers").replace("{count}", String(lecturers.length))}
                    </p>
                    <p className="eq-card-item">
                      {(t.equipment.operatorsCount || "{count} technician/support contacts").replace("{count}", String(operators.length))}
                    </p>
                  </div>
                </div>
              );
            })}
        </div>
      </section>

      <div className="eq-panel" style={{ padding: "0.85rem 1rem", marginBottom: "1.5rem" }}>
        <div style={{ position: "relative" }}>
          <Search style={{ position: "absolute", left: "0.75rem", top: "50%", transform: "translateY(-50%)", width: "0.95rem", height: "0.95rem", color: "#64748b" }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={language === "vi" ? "Tìm thành viên theo họ tên, email hoặc vai trò..." : "Search member by name, email, or role..."}
            className="eq-input"
            style={{ paddingLeft: "2.25rem", width: "100%" }}
          />
        </div>
      </div>

      <div className="eq-grid eq-grid-3">
        {filteredProfiles.map((profile) => (
          <section key={profile.id} className="eq-panel" style={{ display: "flex", flexDirection: "column", gap: "0.55rem" }}>
            <h2 className="eq-panel-title" style={{ fontSize: "1.08rem" }}>{profile.fullName}</h2>
            <p className="eq-subtitle" style={{ fontSize: "0.75rem", marginTop: 0, textTransform: "uppercase", letterSpacing: "0.05em", fontWeight: 700, color: "#38bdf8" }}>
              {profile.role.replace(/_/g, " ")} {profile.department ? `— ${profile.department}` : ""}
            </p>
            <p className="eq-subtitle" style={{ fontSize: "0.75rem", color: "#94a3b8", marginTop: 0 }}>
              {unitPathLabel(profile.orgUnitId, { orgUnits } as any)}
            </p>
            {profile.role === "student" && (
              <p className="eq-subtitle" style={{ fontSize: "0.75rem", color: "#f97316", marginTop: 0, fontWeight: 700 }}>
                {t.equipment.advisorLabel || "Giảng viên hướng dẫn"}:{" "}
                {profiles.find((advisor) => advisor.id === profile.advisorId)?.fullName ?? (t.equipment.notAssigned || "Chưa gán")}
              </p>
            )}

            {canAssignRoles && profile.role !== "admin" && (
              <label style={{ fontSize: "0.72rem", color: "#94a3b8", marginTop: "0.35rem", display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                <span>{language === "vi" ? "Phân quyền vận hành Lab:" : "Assign Lab Role:"}</span>
                <select
                  defaultValue=""
                  onChange={(e) => void handleRoleChange(profile.id, e.target.value)}
                  className="eq-select"
                  style={{ minHeight: "34px", fontSize: "0.75rem", padding: "0.25rem 0.5rem" }}
                >
                  <option value="" disabled>
                    {language === "vi" ? `Hiện tại: ${profile.role.replace(/_/g, " ")}` : `Current: ${profile.role.replace(/_/g, " ")}`}
                  </option>
                  {EQUIP_ROLES.map((opt) => (
                    <option key={opt.value || "default"} value={opt.value}>
                      {language === "vi" ? opt.labelVi : opt.labelEn}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div style={{ marginTop: "auto", borderTop: "1px solid rgba(255, 255, 255, 0.06)", paddingTop: "0.65rem", display: "flex", flexDirection: "column", gap: "0.2rem", fontSize: "0.75rem", color: "#cbd5e1" }}>
              <p style={{ wordBreak: "break-all" }}>{profile.email}</p>
              {profile.phone && <p style={{ color: "#64748b", fontFamily: "var(--eq-font-mono)" }}>{profile.phone}</p>}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

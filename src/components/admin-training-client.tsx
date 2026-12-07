"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Award, ShieldCheck, Trash2 } from "lucide-react";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import type { Machine, Profile, TrainingRecord } from "@/lib/types";

interface AdminTrainingClientProps {
  trainingRecords: TrainingRecord[];
  profiles: Profile[];
  machines: Machine[];
}

export function AdminTrainingClient({ trainingRecords: initialRecords, profiles, machines }: AdminTrainingClientProps) {
  const { t, language } = useLanguage();
  const router = useRouter();
  const [records, setRecords] = useState<TrainingRecord[]>(initialRecords);
  const [userId, setUserId] = useState(profiles[0]?.id ?? "");
  const [machineId, setMachineId] = useState(machines[0]?.id ?? "");
  const [expiresAt, setExpiresAt] = useState("");
  const [saving, setSaving] = useState(false);

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !machineId) {
      toast.error(language === "vi" ? "Vui lòng chọn học viên và thiết bị." : "Select user and machine.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/admin/training", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          machineId,
          expiresAt: expiresAt || null,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.record) {
        setRecords((prev) => [body.record, ...prev]);
        setExpiresAt("");
        toast.success(language === "vi" ? "Đã cấp chứng nhận đào tạo vận hành!" : "Training clearance granted!");
        router.refresh();
      } else {
        toast.error(body.error || "Không thể cấp chứng nhận đào tạo.");
      }
    } catch {
      toast.error("Lỗi kết nối máy chủ.");
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async (id: string) => {
    if (!window.confirm(language === "vi" ? "Thu hồi chứng nhận đào tạo này?" : "Revoke this training record?")) return;
    try {
      const res = await fetch("/api/admin/training", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (res.ok) {
        setRecords((prev) => prev.filter((r) => r.id !== id));
        toast.success(language === "vi" ? "Đã thu hồi chứng nhận đào tạo." : "Training record revoked.");
        router.refresh();
      } else {
        toast.error("Không thể thu hồi chứng nhận.");
      }
    } catch {
      toast.error("Lỗi kết nối máy chủ.");
    }
  };

  return (
    <>
      <div className="eq-title-section">
        <h1 className="eq-title">{t.equipment.trainingTitle}</h1>
        <p className="eq-subtitle">{t.equipment.trainingSubtitle}</p>
      </div>

      {/* Grant Training Certificate Form */}
      <form onSubmit={handleGrant} className="eq-panel" style={{ marginBottom: "1.5rem", padding: "1.25rem" }}>
        <div className="eq-panel-title-bar" style={{ marginBottom: "1rem" }}>
          <h2 className="eq-panel-title" style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "1rem" }}>
            <Award className="eq-nav-icon" />
            <span>{language === "vi" ? "Cấp Chứng nhận Đào tạo An toàn & Vận hành" : "Grant Operator Training Clearance"}</span>
          </h2>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "0.85rem", alignItems: "end" }}>
          <label className="eq-form-label">
            {language === "vi" ? "Người vận hành / Sinh viên / Giảng viên" : "Operator"}
            <select value={userId} onChange={(e) => setUserId(e.target.value)} className="eq-select" style={{ marginTop: "0.35rem" }}>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({p.email})
                </option>
              ))}
            </select>
          </label>

          <label className="eq-form-label">
            {language === "vi" ? "Thiết bị được phép vận hành" : "Authorized Machine"}
            <select value={machineId} onChange={(e) => setMachineId(e.target.value)} className="eq-select" style={{ marginTop: "0.35rem" }}>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.location})
                </option>
              ))}
            </select>
          </label>

          <label className="eq-form-label">
            {language === "vi" ? "Ngày hết hạn (bỏ trống = vô thời hạn)" : "Expiration Date (optional)"}
            <input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="eq-input"
              style={{ marginTop: "0.35rem" }}
            />
          </label>

          <button type="submit" disabled={saving} className="eq-btn-primary" style={{ minHeight: "42px", cursor: saving ? "not-allowed" : "pointer" }}>
            {saving
              ? language === "vi"
                ? "Đang cấp..."
                : "Saving..."
              : language === "vi"
              ? "✓ Cấp chứng nhận"
              : "✓ Grant Clearance"}
          </button>
        </div>
      </form>

      <div className="eq-table-wrapper">
        <table className="eq-table">
          <thead>
            <tr>
              <th className="eq-table-th">{language === "vi" ? "Họ và tên" : "Operator"}</th>
              <th className="eq-table-th">{language === "vi" ? "Thiết bị / Nhóm máy" : "Machine / Type"}</th>
              <th className="eq-table-th">{language === "vi" ? "Ngày cấp" : "Completed"}</th>
              <th className="eq-table-th">{language === "vi" ? "Hiệu lực" : "Validity"}</th>
              <th className="eq-table-th">{language === "vi" ? "Thao tác" : "Actions"}</th>
            </tr>
          </thead>
          <tbody>
            {records.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: "2.25rem", textAlign: "center", color: "#94a3b8" }}>
                  {language === "vi"
                    ? "Chưa có chứng nhận đào tạo vận hành nào được cấp. Sử dụng biểu mẫu trên để xác nhận người dùng đủ điều kiện vận hành thiết bị."
                    : "No training certificates issued yet. Use the form above to grant operator clearance."}
                </td>
              </tr>
            ) : (
              records.map((record) => {
                const user = profiles.find((profile) => profile.id === record.userId);
                const machine = machines.find((candidate) => candidate.id === record.machineId);
                const isExpired = record.expiresAt ? new Date(record.expiresAt).getTime() < Date.now() : false;

                return (
                  <tr key={record.id} className="eq-table-tr">
                    <td className="eq-table-td font-medium">
                      <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                        <ShieldCheck style={{ width: "0.95rem", height: "0.95rem", color: isExpired ? "#f87171" : "#34d399" }} />
                        <span>{user ? `${user.fullName} (${user.email})` : record.userId}</span>
                      </div>
                    </td>
                    <td className="eq-table-td">{machine?.name ?? record.machineType ?? "-"}</td>
                    <td className="eq-table-td" style={{ fontFamily: "var(--eq-font-mono)", fontSize: "0.8rem" }}>
                      {new Date(record.completedAt).toLocaleDateString(language === "vi" ? "vi-VN" : "en-US")}
                    </td>
                    <td className="eq-table-td" style={{ fontFamily: "var(--eq-font-mono)", fontSize: "0.8rem", color: isExpired ? "#f87171" : "#34d399" }}>
                      {record.expiresAt
                        ? `${isExpired ? (language === "vi" ? "Hết hạn " : "Expired ") : (language === "vi" ? "Đến " : "Until ")}${new Date(record.expiresAt).toLocaleDateString(language === "vi" ? "vi-VN" : "en-US")}`
                        : t.equipment.noExpiration || (language === "vi" ? "Vô thời hạn" : "No expiration")}
                    </td>
                    <td className="eq-table-td">
                      <button
                        type="button"
                        onClick={() => void handleRevoke(record.id)}
                        style={{
                          minHeight: "30px",
                          padding: "0 0.65rem",
                          borderRadius: "6px",
                          border: "1px solid rgba(239, 68, 68, 0.35)",
                          backgroundColor: "rgba(239, 68, 68, 0.12)",
                          color: "#fca5a5",
                          fontSize: "0.75rem",
                          fontWeight: 600,
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "0.35rem",
                        }}
                      >
                        <Trash2 style={{ width: "0.8rem", height: "0.8rem" }} />
                        <span>{language === "vi" ? "Thu hồi" : "Revoke"}</span>
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

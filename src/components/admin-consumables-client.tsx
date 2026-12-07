"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Plus, Trash2 } from "lucide-react";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import type { Consumable, Machine } from "@/lib/types";

interface AdminConsumablesClientProps {
  consumables: Consumable[];
  machines: Machine[];
}

export function AdminConsumablesClient({ consumables: initialConsumables, machines }: AdminConsumablesClientProps) {
  const { t, language } = useLanguage();
  const router = useRouter();
  const [items, setItems] = useState<Consumable[]>(initialConsumables);
  const [name, setName] = useState("");
  const [machineId, setMachineId] = useState("");
  const [stockLevel, setStockLevel] = useState(10);
  const [lowStockThreshold, setLowStockThreshold] = useState(2);
  const [requiredPerHour, setRequiredPerHour] = useState(0);
  const [saving, setSaving] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/consumables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          machineId: machineId || null,
          stockLevel,
          lowStockThreshold,
          requiredPerHour,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.consumable) {
        setItems((prev) => [...prev, body.consumable]);
        setName("");
        setStockLevel(10);
        setLowStockThreshold(2);
        setRequiredPerHour(0);
        toast.success(language === "vi" ? "Đã thêm vật tư tiêu hao mới!" : "Consumable added!");
        router.refresh();
      } else {
        toast.error(body.error || "Không thể thêm vật tư.");
      }
    } catch {
      toast.error("Lỗi kết nối máy chủ.");
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustStock = async (item: Consumable, delta: number) => {
    const nextStock = Math.max(0, Number(item.stockLevel) + delta);
    setItems((prev) => prev.map((c) => (c.id === item.id ? { ...c, stockLevel: nextStock } : c)));
    try {
      const res = await fetch("/api/admin/consumables", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, stockLevel: nextStock }),
      });
      if (!res.ok) throw new Error("Failed");
      router.refresh();
    } catch {
      setItems((prev) => prev.map((c) => (c.id === item.id ? item : c)));
      toast.error("Không thể cập nhật tồn kho.");
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(language === "vi" ? "Xóa vật tư tiêu hao này khỏi danh mục?" : "Delete this consumable?")) return;
    try {
      const res = await fetch("/api/admin/consumables", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (res.ok) {
        setItems((prev) => prev.filter((c) => c.id !== id));
        toast.success(language === "vi" ? "Đã xóa vật tư tiêu hao." : "Deleted consumable.");
        router.refresh();
      } else {
        toast.error("Không thể xóa vật tư.");
      }
    } catch {
      toast.error("Lỗi kết nối máy chủ.");
    }
  };

  return (
    <>
      <div className="eq-title-section">
        <h1 className="eq-title">{t.equipment.consumablesTitle}</h1>
        <p className="eq-subtitle">{t.equipment.consumablesSubtitle}</p>
      </div>

      {/* Add Consumable Form */}
      <form onSubmit={handleCreate} className="eq-panel" style={{ marginBottom: "1.5rem", padding: "1.25rem" }}>
        <div className="eq-panel-title-bar" style={{ marginBottom: "1rem" }}>
          <h2 className="eq-panel-title" style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "1rem" }}>
            <Plus className="eq-nav-icon" />
            <span>{language === "vi" ? "Thêm Vật tư Tiêu hao Mới" : "Add Consumable Item"}</span>
          </h2>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "0.85rem", alignItems: "end" }}>
          <label className="eq-form-label">
            {language === "vi" ? "Tên vật tư" : "Consumable Name"}
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={language === "vi" ? "Ví dụ: Dung môi tách nhựa, Khuôn thử..." : "e.g., Solvent, Filter..."}
              className="eq-input"
              style={{ marginTop: "0.35rem" }}
            />
          </label>
          <label className="eq-form-label">
            {language === "vi" ? "Thiết bị sử dụng" : "Assigned Machine"}
            <select value={machineId} onChange={(e) => setMachineId(e.target.value)} className="eq-select" style={{ marginTop: "0.35rem" }}>
              <option value="">{language === "vi" ? "Kho dùng chung (Shared pool)" : "Shared pool"}</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label className="eq-form-label">
            {language === "vi" ? "Tồn kho hiện tại" : "Current Stock"}
            <input
              type="number"
              min={0}
              step="0.5"
              value={stockLevel}
              onChange={(e) => setStockLevel(Number(e.target.value))}
              className="eq-input"
              style={{ marginTop: "0.35rem" }}
            />
          </label>
          <label className="eq-form-label">
            {language === "vi" ? "Ngưỡng báo động" : "Low-stock Threshold"}
            <input
              type="number"
              min={0}
              step="0.5"
              value={lowStockThreshold}
              onChange={(e) => setLowStockThreshold(Number(e.target.value))}
              className="eq-input"
              style={{ marginTop: "0.35rem" }}
            />
          </label>
          <button type="submit" disabled={saving} className="eq-btn-primary" style={{ minHeight: "42px", cursor: saving ? "not-allowed" : "pointer" }}>
            {saving ? (language === "vi" ? "Đang lưu..." : "Saving...") : (language === "vi" ? "+ Thêm vào kho" : "+ Add Item")}
          </button>
        </div>
      </form>

      <div className="eq-table-wrapper">
        <table className="eq-table">
          <thead>
            <tr>
              <th className="eq-table-th">{t.equipment.consumable}</th>
              <th className="eq-table-th">{t.equipment.machine}</th>
              <th className="eq-table-th">{t.equipment.stock}</th>
              <th className="eq-table-th">{t.equipment.threshold}</th>
              <th className="eq-table-th">{language === "vi" ? "Thao tác" : "Actions"}</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: "2.25rem", textAlign: "center", color: "#94a3b8" }}>
                  {language === "vi"
                    ? "Chưa có vật tư tiêu hao nào trong danh mục. Hãy sử dụng biểu mẫu phía trên để khai báo tồn kho."
                    : "No consumables registered yet. Use the form above to add stock items."}
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const machine = machines.find((candidate) => candidate.id === item.machineId);
                const isLow = item.stockLevel <= item.lowStockThreshold;
                return (
                  <tr key={item.id} className="eq-table-tr">
                    <td className="eq-table-td font-medium">{item.name}</td>
                    <td className="eq-table-td">{machine?.name ?? (language === "vi" ? "Kho dùng chung" : "Shared pool")}</td>
                    <td className="eq-table-td" style={{ fontWeight: 700, color: isLow ? "#f87171" : "#34d399" }}>
                      {item.stockLevel} {item.unit || (language === "vi" ? "đv" : "pcs")}
                    </td>
                    <td className="eq-table-td" style={{ color: isLow ? "#fbbf24" : "#94a3b8" }}>
                      {item.lowStockThreshold} {item.unit || (language === "vi" ? "đv" : "pcs")}
                    </td>
                    <td className="eq-table-td">
                      <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                        <button
                          type="button"
                          onClick={() => void handleAdjustStock(item, -1)}
                          className="eq-btn-banner-action secondary"
                          style={{ minHeight: "30px", padding: "0 0.55rem", fontSize: "0.78rem", cursor: "pointer" }}
                          title="Giảm 1"
                        >
                          -1
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleAdjustStock(item, 1)}
                          className="eq-btn-banner-action secondary"
                          style={{ minHeight: "30px", padding: "0 0.55rem", fontSize: "0.78rem", cursor: "pointer" }}
                          title="Tăng 1"
                        >
                          +1
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(item.id)}
                          style={{
                            minHeight: "30px",
                            padding: "0 0.55rem",
                            borderRadius: "6px",
                            border: "1px solid rgba(239, 68, 68, 0.35)",
                            backgroundColor: "rgba(239, 68, 68, 0.12)",
                            color: "#f87171",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                          }}
                          title={language === "vi" ? "Xóa vật tư" : "Delete"}
                        >
                          <Trash2 style={{ width: "0.85rem", height: "0.85rem" }} />
                        </button>
                      </div>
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

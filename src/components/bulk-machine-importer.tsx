"use client";

import { useState } from "react";
import Link from "next/link";
import { FileUp, Upload } from "lucide-react";
import { useLanguage } from "@/lib/i18n/LanguageContext";

const template = [
  "name,type,location,ownerLevel3UnitId,status,bufferMinutes,runtimeHours,maintenanceThresholdHours,quickStartUrl,specifications,supportedExperiments,safetyProtocols,leadTechnicianEmail,safetyOfficerEmail",
  '"Bể ổn nhiệt","Thí nghiệm vật liệu","A5 - 104","","available","15","0","500","https://controls-group.com","Hãng sản xuất: CONTROLS; Điều khiển: Nhiệt độ tự động","Ổn định nhiệt độ mẫu nhựa đường; Ngâm mẫu tiêu chuẩn","Kiểm tra mực nước trước khi gia nhiệt; Tắt nguồn điện sau khi dùng","",""',
  '"Máy xác định chỉ số xuyên CBR","Địa kỹ thuật","A5 - 103","","available","20","0","500","","Hãng sản xuất: Matest / CONTROLS; Phép thử: CBR 2.5mm & 5mm","Đánh giá sức chịu tải đất nền đường; Thiết kế kết cấu áo đường","Kiểm tra piston xuyên trước khi chạy; Vệ sinh khuôn sau thí nghiệm","",""',
].join("\n");

export function BulkMachineImporter() {
  const { t, language } = useLanguage();
  const [csv, setCsv] = useState(template);
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Array<{ row: number; message: string }>>([]);

  function downloadTemplate() {
    const blob = new Blob([template], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "machine-import-template.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function readFile(file: File | undefined) {
    if (!file) {
      return;
    }

    setCsv(await file.text());
    setMessage(language === "vi" ? `Đã tải ${file.name}. Xem lại các hàng, sau đó tiến hành nhập.` : `Loaded ${file.name}. Review the rows, then import.`);
    setErrors([]);
  }

  async function importMachines() {
    setMessage(t.equipment.notifPrefSaving || "Saving...");
    setErrors([]);

    const response = await fetch("/api/admin/machines/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ csv }),
    });
    const body = await response.json();

    if (!response.ok) {
      setMessage(body.error ?? (language === "vi" ? "Nhập dữ liệu thất bại." : "Import failed."));
      setErrors(body.errors ?? []);
      return;
    }

    setMessage(language === "vi" 
      ? `Đã nhập thành công ${body.imported} thiết bị. Mã QR đã được tự động sinh ra.`
      : `Imported ${body.imported} machines. QR codes were generated automatically.`);
  }

  return (
    <div className="eq-admin-split-right">
      <section className="eq-panel" style={{ padding: '1.5rem' }}>
        <div className="eq-panel-title-bar" style={{ paddingBottom: '1rem', marginBottom: '1.5rem', display: 'flex', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
          <div>
            <h2 className="eq-panel-title">{t.equipment.bulkImportTitle || "Bulk Import Machines"}</h2>
            <p className="eq-subtitle" style={{ fontSize: '0.75rem', marginTop: '0.25rem' }}>{t.equipment.bulkImportSubtitle || "Paste CSV rows or upload a spreadsheet exported as CSV."}</p>
          </div>
          <button
            type="button"
            onClick={downloadTemplate}
            className="eq-btn-banner-action secondary"
            style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
          >
            <FileUp className="h-4 w-4" />
            {t.equipment.downloadTemplate || "Download template"}
          </button>
        </div>

        <label className="eq-form-label" style={{ marginTop: '1.5rem', display: 'block' }}>
          {t.equipment.uploadCsvFile || "Upload CSV File"}
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => readFile(event.target.files?.[0])}
            className="eq-input"
            style={{ marginTop: '0.5rem', padding: '0.5rem', display: 'flex', alignItems: 'center' }}
          />
        </label>

        <label className="eq-form-label" style={{ marginTop: '1.25rem', display: 'block' }}>
          {t.equipment.csvContentPreview || "CSV Content Preview & Edit"}
          <textarea
            value={csv}
            onChange={(event) => setCsv(event.target.value)}
            className="eq-textarea"
            style={{ marginTop: '0.5rem', minHeight: '24rem', fontFamily: 'monospace', fontSize: '0.75rem' }}
          />
        </label>

        <div style={{ marginTop: '1rem', display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={importMachines}
            className="eq-btn-primary"
            style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
          >
            <Upload className="h-4 w-4" />
            {t.equipment.importMachinesBtn || "Import machines"}
          </button>
          <Link
            href="/admin/machines/manage"
            className="eq-btn-banner-action secondary"
            style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
          >
            {t.equipment.addOneInstead || "Add one machine instead"}
          </Link>
        </div>

        {message && (
          <div className="eq-detail-banner emerald" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1rem', marginTop: '1.5rem', color: message.toLowerCase().includes('fail') || message.toLowerCase().includes('error') ? '#fca5a5' : '#a7f3d0', borderColor: message.toLowerCase().includes('fail') || message.toLowerCase().includes('error') ? 'rgba(244, 63, 94, 0.2)' : 'rgba(16, 185, 129, 0.2)', backgroundColor: message.toLowerCase().includes('fail') || message.toLowerCase().includes('error') ? 'rgba(244, 63, 94, 0.05)' : 'rgba(16, 185, 129, 0.05)' }}>
            <span style={{ fontSize: '0.875rem' }}>{message}</span>
          </div>
        )}
        {errors.length > 0 && (
          <div className="eq-detail-banner rose" style={{ marginTop: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            {errors.map((error) => (
              <p key={`${error.row}-${error.message}`} style={{ fontSize: '0.875rem' }}>{language === "vi" ? `Hàng ${error.row}` : `Row ${error.row}`}: {error.message}</p>
            ))}
          </div>
        )}
      </section>

      <aside style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <section className="eq-panel" style={{ padding: '1.25rem' }}>
          <h2 className="eq-panel-title" style={{ fontSize: '1rem', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '0.5rem', marginBottom: '0.75rem' }}>{t.equipment.requiredColumnsTitle || "Required Columns"}</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.825rem', color: '#cbd5e1' }}>
            <p><span style={{ color: '#ea580c', fontWeight: 600 }}>name</span> - {language === "vi" ? "tên thiết bị (bắt buộc)" : "equipment name (required)"}</p>
            <p><span style={{ color: '#ea580c', fontWeight: 600 }}>type</span> - {language === "vi" ? "loại thiết bị (bắt buộc)" : "machine category (required)"}</p>
            <p><span style={{ color: '#ea580c', fontWeight: 600 }}>location</span> - {language === "vi" ? "phòng hoặc trạm máy (bắt buộc)" : "room or station (required)"}</p>
            <p><span style={{ color: '#38bdf8', fontWeight: 600 }}>ownerLevel3UnitId</span> - {language === "vi" ? "tên hoặc mã đơn vị (tùy chọn, bỏ trống sẽ gán đơn vị mặc định)" : "unit ID or name (optional)"}</p>
          </div>
        </section>
        <section className="eq-panel" style={{ padding: '1.25rem' }}>
          <h2 className="eq-panel-title" style={{ fontSize: '1rem', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '0.5rem', marginBottom: '0.75rem' }}>{t.equipment.automaticDefaultsTitle || "Automatic Defaults"}</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.825rem', color: '#cbd5e1' }}>
            {language === "vi" ? (
              <>
                <p>Mã QR và Token được tạo tự động.</p>
                <p>Trạng thái bỏ trống mặc định là sẵn sàng.</p>
                <p>Thời gian đệm bỏ trống mặc định là 15 phút.</p>
                <p>Thiếu cán bộ phụ trách sẽ tự động chọn KTV/Cán bộ an toàn mặc định.</p>
              </>
            ) : (
              <>
                <p>QR tokens are generated automatically.</p>
                <p>Empty status becomes available.</p>
                <p>Empty buffer becomes 15 minutes.</p>
                <p>Missing contacts use the default technician and safety officer.</p>
              </>
            )}
          </div>
        </section>
        <section className="eq-panel" style={{ padding: '1.25rem' }}>
          <h2 className="eq-panel-title" style={{ fontSize: '1rem', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '0.5rem', marginBottom: '0.75rem' }}>{t.equipment.multiItemFieldsTitle || "Multi-Item Fields"}</h2>
          <p style={{ fontSize: '0.825rem', color: '#cbd5e1', lineHeight: '1.4' }}>
            {language === "vi"
              ? "Sử dụng dấu chấm phẩy giữa các thuộc tính trong một ô đối với thông số kỹ thuật, thí nghiệm và quy trình an toàn."
              : "Use semicolons inside one cell for specifications, experiments, and safety protocols."}
          </p>
        </section>
      </aside>
    </div>
  );
}

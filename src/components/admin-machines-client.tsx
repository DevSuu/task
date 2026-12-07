"use client";

import React from "react";
import Link from "next/link";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { QrDomainSettings } from "@/components/qr-domain-settings";
import { PrintButton } from "@/components/qr-copy-button";
import { QrPrintableList } from "@/components/qr-printable-list";
import { StatusBadge } from "@/components/status-badge";
import { MachineImageShowcase } from "@/components/machine-image-showcase";
import { unitPathLabel } from "@/lib/org";
import type { Machine, OrgUnit } from "@/lib/types";

interface AdminMachinesClientProps {
  machines: Machine[];
  orgUnits: OrgUnit[];
  settings: { qrBaseUrl: string };
  qrCards: any[];
}

export function AdminMachinesClient({ machines, orgUnits, settings, qrCards }: AdminMachinesClientProps) {
  const { t, language } = useLanguage();

  return (
    <>
      <div className="eq-title-section" style={{ display: 'flex', flexDirection: 'column', gap: '1rem', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'stretch' }}>
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
          <h1 className="eq-title">{t.equipment.assetsTitle}</h1>
          <p className="eq-subtitle">{t.equipment.assetsSubtitle}</p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <Link className="eq-btn-primary" style={{ width: 'auto', display: 'inline-flex', alignItems: 'center' }} href="/admin/machines/manage">
            {t.equipment.addEditMachines}
          </Link>
          <Link className="eq-btn-banner-action secondary" style={{ minHeight: '2.5rem' }} href="/admin/machines/import">
            {t.equipment.bulkImport}
          </Link>
          <PrintButton />
        </div>
      </div>
      
      <div className="eq-table-wrapper">
        <table className="eq-table">
          <thead>
            <tr>
              <th className="eq-table-th" style={{ letterSpacing: '0.05em', textTransform: 'uppercase', fontWeight: 700, fontSize: '0.725rem', color: '#64748b' }}>{t.equipment.machine}</th>
              <th className="eq-table-th" style={{ letterSpacing: '0.05em', textTransform: 'uppercase', fontWeight: 700, fontSize: '0.725rem', color: '#64748b' }}>{t.equipment.type}</th>
              <th className="eq-table-th" style={{ letterSpacing: '0.05em', textTransform: 'uppercase', fontWeight: 700, fontSize: '0.725rem', color: '#64748b' }}>{t.equipment.ownerUnit}</th>
              <th className="eq-table-th" style={{ letterSpacing: '0.05em', textTransform: 'uppercase', fontWeight: 700, fontSize: '0.725rem', color: '#64748b' }}>{t.equipment.buffer}</th>
              <th className="eq-table-th" style={{ letterSpacing: '0.05em', textTransform: 'uppercase', fontWeight: 700, fontSize: '0.725rem', color: '#64748b' }}>{t.equipment.runtime}</th>
              <th className="eq-table-th" style={{ letterSpacing: '0.05em', textTransform: 'uppercase', fontWeight: 700, fontSize: '0.725rem', color: '#64748b' }}>{t.equipment.status}</th>
            </tr>
          </thead>
          <tbody>
            {machines.map((machine, idx) => (
              <tr key={machine.id} className="eq-table-tr">
                <td className="eq-table-td font-medium">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <MachineImageShowcase machine={machine} variant="thumb" height={44} priority={idx < 9} />
                    <Link href={`/machines/${machine.slug}`} style={{ color: '#f97316', fontWeight: 600 }}>{machine.name}</Link>
                  </div>
                </td>
                <td className="eq-table-td">{machine.type.replaceAll("_", " ")}</td>
                <td className="eq-table-td">{unitPathLabel(machine.ownerLevel3UnitId, { orgUnits } as any)}</td>
                <td className="eq-table-td" style={{ fontFamily: 'var(--eq-font-mono)', fontWeight: 600 }}>{machine.bufferMinutes} {language === "vi" ? "phút" : "min"}</td>
                <td className="eq-table-td" style={{ fontFamily: 'var(--eq-font-mono)', fontWeight: 600 }}>{Number(machine.runtimeHours).toFixed(1)} / {Number(machine.maintenanceThresholdHours).toFixed(0)} {language === "vi" ? "giờ" : "h"}</td>
                <td className="eq-table-td"><StatusBadge status={machine.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <QrDomainSettings initialQrBaseUrl={settings.qrBaseUrl} />

      <section className="eq-panel printable-qr-section" style={{ marginTop: '2rem' }}>
        <div className="eq-panel-title-bar">
          <h2 className="eq-panel-title">{t.equipment.printLabels}</h2>
        </div>
        <p className="eq-subtitle" style={{ fontSize: '0.875rem', marginBottom: '1.5rem' }}>
          {language === "vi"
            ? "In một tem nhãn QR cho mỗi thiết bị và dán tại vị trí đặt máy. Khi quét mã bằng điện thoại, người dùng sẽ mở ngay trạm vận hành của thiết bị đó."
            : "Print one label per machine and place it at the equipment station. Scanning opens the matching machine profile."}
        </p>
        <QrPrintableList qrCards={qrCards} />
      </section>
    </>
  );
}

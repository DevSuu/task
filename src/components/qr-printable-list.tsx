"use client";

import React, { useState } from "react";
import { QrCopyButton } from "@/components/qr-copy-button";
import Link from "next/link";

interface MachineQrCard {
  machine: {
    id: string;
    name: string;
    location: string;
  };
  dataUrl: string;
  url: string;
}

export function QrPrintableList({ qrCards }: { qrCards: MachineQrCard[] }) {
  const [size, setSize] = useState<"small" | "standard" | "large">("standard");
  const [margin, setMargin] = useState<number>(16); // padding in pixels

  // Map label settings to pixel and rem specs
  const getSpecs = () => {
    switch (size) {
      case "small":
        return { 
          qrSize: "5rem", 
          fontSize: "0.8rem", 
          minWidth: "210px",
          cardPadding: `${margin}px` 
        };
      case "large":
        return { 
          qrSize: "9rem", 
          fontSize: "1.1rem", 
          minWidth: "340px",
          cardPadding: `${margin}px` 
        };
      case "standard":
      default:
        return { 
          qrSize: "7rem", 
          fontSize: "0.95rem", 
          minWidth: "270px",
          cardPadding: `${margin}px` 
        };
    }
  };

  const { qrSize, fontSize, minWidth, cardPadding } = getSpecs();

  // Safe universal print CSS string to completely hide layout sidebars, tables, and headers during printing
  const printStyles = `
    @media print {
      body, html {
        background: #ffffff !important;
        color: #000000 !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      /* Hide all sidebars, headers, other administration panels, buttons and text subtitles on paper */
      .eq-header, 
      .eq-title-section, 
      .eq-table-wrapper, 
      .eq-panel:not(.printable-qr-section),
      .eq-panel-title-bar,
      .eq-subtitle,
      .print\\:hidden, 
      button, 
      select, 
      input {
        display: none !important;
      }
      /* Expand main content container and printable section to full width */
      .eq-container, 
      .eq-main, 
      .printable-qr-section {
        background: #ffffff !important;
        margin: 0 !important;
        padding: 0 !important;
        border: none !important;
        box-shadow: none !important;
        width: 100% !important;
      }
      .printable-qr-grid {
        display: grid !important;
        grid-template-columns: repeat(auto-fill, minmax(${minWidth}, 1fr)) !important;
        gap: 1.5rem !important;
        background: #ffffff !important;
        width: 100% !important;
      }
      .printable-qr-card {
        padding: ${cardPadding} !important;
        border: 1px solid #000000 !important;
        background-color: #ffffff !important;
        color: #000000 !important;
        page-break-inside: avoid !important;
        box-shadow: none !important;
      }
      .printable-qr-image {
        width: ${qrSize} !important;
        height: ${qrSize} !important;
      }
      .printable-qr-text {
        color: #000000 !important;
        font-size: ${fontSize} !important;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
      }
      .printable-qr-text h3 {
        font-family: Outfit, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
        font-weight: 800 !important;
      }
      .printable-qr-text p {
        font-family: Courier, monospace !important;
        font-weight: 700 !important;
      }
    }
  `;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {/* 100% Safe Universal dynamic stylesheet block, avoiding any styled-jsx compilation issues */}
      <style dangerouslySetInnerHTML={{ __html: printStyles }} />

      {/* Interactive Admin Control Panel (Hidden when printing) */}
      <div 
        className="print:hidden" 
        style={{
          padding: "1rem",
          borderRadius: "0.5rem",
          border: "1px solid rgba(255, 255, 255, 0.08)",
          backgroundColor: "rgba(255, 255, 255, 0.02)",
          backdropFilter: "blur(8px)",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "1.5rem"
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "0.375rem" }}>
          <label style={{ fontSize: "0.725rem", fontWeight: 700, color: "#f97316", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Cỡ Nhãn In (Label Size)
          </label>
          <select 
            value={size} 
            onChange={(e) => setSize(e.target.value as "small" | "standard" | "large")} 
            className="eq-select"
            style={{ width: "145px", minHeight: "2.25rem", fontSize: "0.75rem", borderRadius: "0.375rem" }}
          >
            <option value="small">Nhỏ (Small)</option>
            <option value="standard">Tiêu chuẩn (Standard)</option>
            <option value="large">Lớn (Large)</option>
          </select>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "0.375rem", flex: 1, minWidth: "200px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <label style={{ fontSize: "0.725rem", fontWeight: 700, color: "#f97316", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Căn Lề Tem Nhãn (Margin/Padding)
            </label>
            <span style={{ fontSize: "0.75rem", fontFamily: "var(--eq-font-mono)", fontWeight: 700, color: "#94a3b8" }}>{margin}px</span>
          </div>
          <input 
            type="range" 
            min="8" 
            max="40" 
            value={margin} 
            onChange={(e) => setMargin(parseInt(e.target.value))} 
            style={{ 
              width: "100%", 
              accentColor: "#f97316",
              cursor: "pointer" 
            }}
          />
        </div>

        <div style={{ fontSize: "0.75rem", color: "#64748b", maxWidth: "250px", lineHeight: "1.4" }}>
          💡 Điều chỉnh các thuộc tính trên sẽ thay đổi tức thì kích thước nhãn và lề giấy in thực tế của máy in dán nhãn decal.
        </div>
      </div>

      {/* Dynamic Grid layout with inline responsive layout definitions for maximum safety */}
      <div 
        className="printable-qr-grid"
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${minWidth}), 1fr))`,
          gap: "1.5rem",
          transition: "grid-template-columns 0.2s ease"
        }}
      >
        {qrCards.map(({ machine, dataUrl, url }) => (
          <article 
            key={machine.id} 
            className="eq-card printable-qr-card" 
            style={{ 
              padding: cardPadding,
              transition: "all 0.2s ease",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between"
            }}
          >
            <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem", alignItems: "center" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img 
                src={dataUrl} 
                alt={`QR code for ${machine.name}`} 
                className="printable-qr-image"
                style={{ 
                  height: qrSize, 
                  width: qrSize, 
                  borderRadius: "0.375rem", 
                  border: "1px solid rgba(255, 255, 255, 0.08)", 
                  backgroundColor: "#ffffff", 
                  padding: "0.25rem",
                  transition: "all 0.2s ease"
                }} 
              />
              <div style={{ minWidth: 0, flex: 1 }} className="printable-qr-text">
                <h3 className="eq-card-title" style={{ fontSize: fontSize === "0.8rem" ? "0.875rem" : fontSize === "1.1rem" ? "1.125rem" : "1.05rem", transition: "font-size 0.2s ease" }}>
                  {machine.name}
                </h3>
                <p className="eq-card-subtitle" style={{ fontSize: "0.725rem", marginTop: "0.25rem", textTransform: "uppercase", letterSpacing: "0.03em", fontWeight: 700, fontFamily: "var(--eq-font-mono)", color: "var(--eq-primary)" }}>
                  {machine.location}
                </p>
                <p style={{ marginTop: "0.5rem", wordBreak: "break-all", fontSize: "10px", color: "#64748b", fontFamily: "var(--eq-font-mono)" }} className="print:hidden">
                  {url}
                </p>
              </div>
            </div>
            <div style={{ marginTop: "1rem", display: "flex", gap: "0.5rem", flexWrap: "wrap" }} className="print:hidden">
              <QrCopyButton value={url} />
              <Link 
                className="eq-btn-banner-action secondary" 
                style={{ minHeight: "2rem", padding: "0 0.75rem", fontSize: "0.75rem", display: "inline-flex", alignItems: "center" }} 
                href={url}
              >
                Mở trang quét
              </Link>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

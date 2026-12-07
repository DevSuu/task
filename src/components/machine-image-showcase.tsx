"use client";

import React, { useState } from "react";
import { preload } from "react-dom";
import { Cpu, Maximize2, X, MapPin } from "lucide-react";
import type { Machine } from "@/lib/types";
import { EQUIPMENT_FAST_IMAGE_MAP } from "@/lib/equipment-blur-map";

interface MachineImageShowcaseProps {
  machine: Pick<Machine, "name" | "type" | "location" | "specifications">;
  height?: number;
  variant?: "card" | "hero" | "thumb";
  enableZoom?: boolean;
  priority?: boolean;
  onClickCard?: () => void;
}

export function getMachineImage(machine?: Pick<Machine, "specifications"> | null): string | undefined {
  if (!machine?.specifications) return undefined;
  return (
    machine.specifications.imageUrl ||
    machine.specifications["Ảnh minh họa"] ||
    undefined
  );
}

export function MachineImageShowcase({
  machine,
  height = 215,
  variant = "card",
  enableZoom = true,
  priority,
  onClickCard,
}: MachineImageShowcaseProps) {
  const [zoomOpen, setZoomOpen] = useState(false);
  const [imgError, setImgError] = useState(false);
  const imageUrl = getMachineImage(machine);
  const hasValidImage = Boolean(imageUrl && !imgError);
  const fastAsset = imageUrl ? EQUIPMENT_FAST_IMAGE_MAP[imageUrl] : undefined;
  const displaySrc = variant === "hero" ? imageUrl : (fastAsset?.thumbUrl || imageUrl);
  const blurSrc = fastAsset?.blurDataUrl || displaySrc;
  const isPriority = priority ?? (variant === "hero");
  const shouldLoadEager = isPriority || Boolean(fastAsset);

  // Emit an SSR <link rel="preload" as="image"> in <head> for above-the-fold cards & hero views
  if (hasValidImage && isPriority && displaySrc) {
    preload(displaySrc, { as: "image", fetchPriority: "high" });
  }

  if (variant === "thumb") {
    return (
      <div
        style={{
          width: `${height}px`,
          height: `${height}px`,
          borderRadius: "8px",
          overflow: "hidden",
          flexShrink: 0,
          border: "1px solid rgba(255, 255, 255, 0.12)",
          background: fastAsset?.blurDataUrl
            ? `#0f172a url("${fastAsset.blurDataUrl}") center / cover no-repeat`
            : "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
        }}
      >
        {hasValidImage ? (
          <img
            src={displaySrc}
            alt={machine.name}
            loading={shouldLoadEager ? "eager" : "lazy"}
            decoding="async"
            fetchPriority={isPriority ? "high" : "auto"}
            onError={() => setImgError(true)}
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
          />
        ) : (
          <Cpu style={{ width: "48%", height: "48%", color: "#38bdf8", opacity: 0.85 }} />
        )}
      </div>
    );
  }

  return (
    <>
      <div
        onMouseEnter={() => {
          if (enableZoom && hasValidImage && imageUrl && imageUrl !== displaySrc) {
            preload(imageUrl, { as: "image" });
          }
        }}
        onClick={(e) => {
          if (onClickCard) {
            onClickCard();
          } else if (enableZoom && hasValidImage) {
            e.preventDefault();
            e.stopPropagation();
            setZoomOpen(true);
          }
        }}
        style={{
          position: "relative",
          width: "100%",
          height: `${height}px`,
          borderRadius: "10px",
          overflow: "hidden",
          border: "1px solid rgba(255, 255, 255, 0.1)",
          background: "radial-gradient(circle at 50% 35%, #1e293b 0%, #090d16 100%)",
          cursor: onClickCard || (enableZoom && hasValidImage) ? "pointer" : "default",
          marginBottom: variant === "card" ? "0.75rem" : 0,
          userSelect: "none",
        }}
      >
        {hasValidImage ? (
          <>
            {/* Zero-latency inline Base64 blurred backdrop (avoids a duplicate <img> fetch & GPU decode) */}
            <div
              aria-hidden="true"
              style={{
                position: "absolute",
                inset: 0,
                backgroundImage: blurSrc ? `url("${blurSrc}")` : undefined,
                backgroundSize: "cover",
                backgroundPosition: "center",
                filter: "blur(14px) brightness(0.4) saturate(1.2)",
                transform: "scale(1.12)",
                pointerEvents: "none",
              }}
            />
            {/* Full uncropped equipment foreground so user recognizes the machine immediately */}
            <img
              src={displaySrc}
              alt={machine.name}
              loading={shouldLoadEager ? "eager" : "lazy"}
              decoding="async"
              fetchPriority={isPriority ? "high" : "auto"}
              onError={() => setImgError(true)}
              style={{
                position: "relative",
                zIndex: 1,
                width: "100%",
                height: "100%",
                objectFit: "contain",
                padding: "6px",
                display: "block",
                filter: "drop-shadow(0 6px 16px rgba(0, 0, 0, 0.55))",
              }}
            />
          </>
        ) : (
          <div
            style={{
              width: "100%",
              height: "100%",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "0.5rem",
              background: "linear-gradient(135deg, rgba(15, 23, 42, 0.95) 0%, rgba(30, 58, 138, 0.35) 100%)",
              color: "#94a3b8",
              padding: "1rem",
              textAlign: "center",
            }}
          >
            <div
              style={{
                width: "52px",
                height: "52px",
                borderRadius: "14px",
                background: "rgba(56, 189, 248, 0.12)",
                border: "1px solid rgba(56, 189, 248, 0.28)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Cpu style={{ width: "26px", height: "26px", color: "#38bdf8" }} />
            </div>
            <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "#cbd5e1" }}>
              {machine.type.replace(/_/g, " ")}
            </span>
          </div>
        )}

        {/* Location pill overlay at bottom-left */}
        {machine.location && (
          <span
            style={{
              position: "absolute",
              bottom: "8px",
              left: "8px",
              zIndex: 2,
              background: "rgba(9, 13, 22, 0.82)",
              backdropFilter: "blur(6px)",
              border: "1px solid rgba(255, 255, 255, 0.14)",
              borderRadius: "6px",
              padding: "2px 8px",
              fontSize: "0.7rem",
              fontWeight: 700,
              color: "#f8fafc",
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
            }}
          >
            <MapPin style={{ width: "0.72rem", height: "0.72rem", color: "#f97316" }} />
            {machine.location}
          </span>
        )}

        {/* Zoom Lightbox button at top-right */}
        {enableZoom && hasValidImage && (
          <button
            type="button"
            title="Phóng to ảnh thiết bị"
            aria-label="Phóng to ảnh thiết bị"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setZoomOpen(true);
            }}
            style={{
              position: "absolute",
              top: "8px",
              right: "8px",
              zIndex: 3,
              width: "32px",
              height: "32px",
              minHeight: "32px",
              borderRadius: "8px",
              border: "1px solid rgba(255, 255, 255, 0.2)",
              background: "rgba(9, 13, 22, 0.78)",
              backdropFilter: "blur(6px)",
              color: "#f8fafc",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              padding: 0,
            }}
          >
            <Maximize2 style={{ width: "0.9rem", height: "0.9rem" }} />
          </button>
        )}
      </div>

      {/* Fullscreen Lightbox Preview */}
      {zoomOpen && hasValidImage && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setZoomOpen(false);
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 100000,
            backgroundColor: "rgba(2, 6, 23, 0.92)",
            backdropFilter: "blur(10px)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "1.25rem",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: "960px",
              width: "100%",
              maxHeight: "90vh",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "0.75rem",
              position: "relative",
            }}
          >
            <div
              style={{
                width: "100%",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "1rem",
                color: "#f8fafc",
              }}
            >
              <div>
                <div style={{ fontSize: "1.05rem", fontWeight: 800 }}>{machine.name}</div>
                <div style={{ fontSize: "0.8rem", color: "#94a3b8" }}>
                  Phòng: {machine.location} &bull; {machine.type.replace(/_/g, " ")}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                style={{
                  width: "38px",
                  height: "38px",
                  minHeight: "38px",
                  borderRadius: "50%",
                  border: "1px solid rgba(255,255,255,0.2)",
                  background: "rgba(255,255,255,0.1)",
                  color: "#ffffff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
                title="Đóng ảnh"
              >
                <X style={{ width: "1.15rem", height: "1.15rem" }} />
              </button>
            </div>
            <img
              src={imageUrl}
              alt={machine.name}
              style={{
                maxWidth: "100%",
                maxHeight: "calc(90vh - 70px)",
                objectFit: "contain",
                borderRadius: "12px",
                border: "1px solid rgba(255, 255, 255, 0.15)",
                boxShadow: "0 25px 60px rgba(0, 0, 0, 0.8)",
                backgroundColor: "#090d16",
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}

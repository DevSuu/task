"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BatteryFull,
  Camera,
  CheckCircle2,
  ExternalLink,
  Layers,
  QrCode,
  RefreshCw,
  RotateCw,
  Shield,
  Signal,
  Smartphone,
  Wifi,
} from "lucide-react";
import styles from "./iphone-simulator.module.css";
import { extractQrToken, withSimParam } from "./api";
import {
  DEVICE_PRESETS,
  QUICK_JUMP_MODULES,
  type DevicePresetId,
  type EquipmentPayload,
  type MachineItem,
} from "./types";

const MODULE_GROUPS = [
  "Công việc",
  "Cơ sở vật chất",
  "Hiệu suất & Nhân sự",
  "Quản trị",
] as const;

export function IphoneSimulatorWorkbench() {
  const [presetId, setPresetId] = useState<DevicePresetId>("iphone15pro");
  const [landscape, setLandscape] = useState(false);
  const [zoom, setZoom] = useState<0.85 | 1>(1);
  const [currentPath, setCurrentPath] = useState<string>("/dashboard");
  const [iframeSrc, setIframeSrc] = useState<string>(withSimParam("/dashboard"));
  const [clockText, setClockText] = useState("09:41");

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const qrSectionRef = useRef<HTMLDivElement | null>(null);

  // Simulated Hardware QR Scanner State
  const [machines, setMachines] = useState<MachineItem[]>([]);
  const [machinesLoading, setMachinesLoading] = useState(true);
  const [manualQr, setManualQr] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const preset = DEVICE_PRESETS.find((p) => p.id === presetId) ?? DEVICE_PRESETS[0];
  const screenWidth = landscape ? preset.height : preset.width;
  const screenHeight = landscape ? preset.width : preset.height;

  const navigateSimulator = useCallback((path: string) => {
    const clean = path.startsWith("/") ? path : `/${path}`;
    const target = withSimParam(clean);
    setCurrentPath(clean);
    setIframeSrc(target);
    if (iframeRef.current?.contentWindow) {
      try {
        iframeRef.current.contentWindow.location.assign(target);
      } catch {
        setIframeSrc(target);
      }
    }
  }, []);

  const openQrTokenInPhone = useCallback(
    (rawTokenOrUrl: string) => {
      const token = extractQrToken(rawTokenOrUrl);
      if (!token) return;
      navigateSimulator(`/scan/${encodeURIComponent(token)}`);
    },
    [navigateSimulator],
  );

  // Clock ticker for iOS status bar
  useEffect(() => {
    const updateClock = () => {
      setClockText(
        new Date().toLocaleTimeString("vi-VN", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }),
      );
    };
    updateClock();
    const timer = window.setInterval(updateClock, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Load real equipment QR directory for instant 1-tap QR testing
  useEffect(() => {
    let cancelled = false;
    async function loadMachines() {
      setMachinesLoading(true);
      try {
        let authHeader: Record<string, string> = {};
        const tokenRes = await fetch("/api/mobile/auth/from-web-session", {
          method: "POST",
          credentials: "include",
        });
        if (tokenRes.ok) {
          const authJson = (await tokenRes.json()) as { token?: string };
          if (authJson.token) {
            authHeader = { Authorization: `Bearer ${authJson.token}` };
          }
        }
        const eqRes = await fetch("/api/mobile/equipment", {
          headers: authHeader,
          credentials: "include",
        });
        if (eqRes.ok && !cancelled) {
          const payload = (await eqRes.json()) as EquipmentPayload;
          setMachines(Array.isArray(payload.machines) ? payload.machines : []);
        }
      } catch {
        // Optional helper list; ignored if signed out
      } finally {
        if (!cancelled) setMachinesLoading(false);
      }
    }
    void loadMachines();
    return () => {
      cancelled = true;
    };
  }, []);

  // Listen for QR button taps inside simulated iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data && (event.data as { type?: string }).type === "utt-open-qr") {
        qrSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const startCamera = async () => {
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Trình duyệt không hỗ trợ webcam. Hãy chọn tem QR máy bên dưới.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setCameraError("Không truy cập được webcam PC. Dùng nút chọn máy bên dưới để giả lập quét QR.");
    }
  };

  useEffect(() => {
    if (!cameraActive || !videoRef.current) return;
    const Detector = (
      window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => {
          detect: (el: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
        };
      }
    ).BarcodeDetector;
    if (!Detector) return;
    const detector = new Detector({ formats: ["qr_code"] });
    const timer = window.setInterval(async () => {
      if (!videoRef.current || videoRef.current.readyState < 2) return;
      try {
        const codes = await detector.detect(videoRef.current);
        const raw = codes[0]?.rawValue;
        if (raw) {
          stopCamera();
          openQrTokenInPhone(raw);
        }
      } catch {
        // Ignore transient decode frame errors
      }
    }, 600);
    return () => window.clearInterval(timer);
  }, [cameraActive, stopCamera, openQrTokenInPhone]);

  const handleIframeLoad = () => {
    try {
      const win = iframeRef.current?.contentWindow as
        | (Window & {
            __UTT_NATIVE_IOS__?: boolean;
            uttOpenNativeQr?: () => void;
          })
        | null
        | undefined;
      if (!win) return;
      win.__UTT_NATIVE_IOS__ = true;
      win.uttOpenNativeQr = () => {
        window.postMessage({ type: "utt-open-qr" }, window.location.origin);
      };
      const cleanPath = win.location.pathname || "/dashboard";
      setCurrentPath(cleanPath);
    } catch {
      // Cross-origin redirect guard (e.g. Google OAuth)
    }
  };

  const handleBack = () => {
    try {
      iframeRef.current?.contentWindow?.history.back();
    } catch {
      // ignore
    }
  };

  const handleForward = () => {
    try {
      iframeRef.current?.contentWindow?.history.forward();
    } catch {
      // ignore
    }
  };

  const handleReload = () => {
    try {
      iframeRef.current?.contentWindow?.location.reload();
    } catch {
      setIframeSrc(withSimParam(currentPath));
    }
  };

  return (
    <div className={styles.workbench}>
      <header className={styles.toolbar}>
        <div className={styles.toolbarLeft}>
          <Link href="/dashboard" className={styles.backLink}>
            <ArrowLeft size={15} /> Về Web App
          </Link>
          <div className={styles.brandGroup}>
            <span className={styles.brandBadge}>
              <Smartphone size={12} /> Full Parity Simulator
            </span>
            <span className={styles.brandTitle}>UTT-Smart iOS 1:1 (Live Web App)</span>
          </div>
        </div>

        <div className={styles.toolbarControls}>
          <select
            className={styles.selectInput}
            value={presetId}
            onChange={(e) => setPresetId(e.target.value as DevicePresetId)}
            aria-label="Chọn dòng iPhone"
          >
            {DEVICE_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className={styles.controlBtn}
            onClick={() => setLandscape((v) => !v)}
          >
            <RotateCw size={14} /> {landscape ? "Ngang" : "Dọc"}
          </button>

          <button
            type="button"
            className={styles.controlBtn}
            onClick={() => setZoom((z) => (z === 1 ? 0.85 : 1))}
          >
            Zoom: {Math.round(zoom * 100)}%
          </button>

          <button
            type="button"
            className={`${styles.controlBtn} ${styles.controlBtnPrimary}`}
            onClick={handleReload}
          >
            <RefreshCw size={14} /> Tải lại màn hình
          </button>
        </div>
      </header>

      <main className={styles.stage}>
        <div
          className={styles.phoneScaleWrap}
          style={{
            transform: `scale(${zoom})`,
            marginBottom: zoom < 1 ? `${(zoom - 1) * screenHeight}px` : undefined,
          }}
        >
          <div
            className={`${styles.phoneChassis} ${preset.classicBezel ? styles.phoneChassisClassic : ""}`}
          >
            <div className={styles.sideBtnVolUp} />
            <div className={styles.sideBtnVolDown} />
            <div className={styles.sideBtnPower} />

            <div
              className={`${styles.phoneScreen} ${preset.classicBezel ? styles.phoneScreenClassic : ""}`}
              style={{ width: screenWidth, height: screenHeight }}
            >
              <div className={styles.statusBar}>
                <span>{clockText}</span>
                {!preset.classicBezel && !landscape && (
                  <div className={styles.dynamicIsland}>
                    <div className={styles.islandLens} />
                  </div>
                )}
                <div className={styles.statusIcons}>
                  <Signal size={13} />
                  <Wifi size={13} />
                  <BatteryFull size={15} />
                </div>
              </div>

              <iframe
                ref={iframeRef}
                src={iframeSrc}
                onLoad={handleIframeLoad}
                className={styles.liveFrame}
                title="UTT-Smart iOS Live Simulator"
              />

              <div className={styles.homeIndicator} />
            </div>
          </div>
        </div>

        {/* PC Simulator Control, Quick Jump & Native Hardware QR Bridge */}
        <aside className={styles.sidePanel}>
          <div className={styles.sideCard}>
            <h2 className={styles.sideHeading}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Layers size={15} color="#F97316" /> Điều hướng & Chuyển nhanh 19 phân hệ
              </span>
            </h2>

            <div className={styles.navBarRow}>
              <button
                type="button"
                className={styles.navIconBtn}
                onClick={handleBack}
                title="Quay lại"
              >
                <ArrowLeft size={15} />
              </button>
              <button
                type="button"
                className={styles.navIconBtn}
                onClick={handleForward}
                title="Tiến tới"
              >
                <ArrowRight size={15} />
              </button>
              <button
                type="button"
                className={styles.navIconBtn}
                onClick={handleReload}
                title="Tải lại"
              >
                <RefreshCw size={14} />
              </button>
              <div className={styles.urlReadout} title={currentPath}>
                {currentPath}
              </div>
              <a
                href={currentPath}
                target="_blank"
                rel="noreferrer"
                className={styles.navIconBtn}
                title="Mở trang này ở tab mới"
              >
                <ExternalLink size={14} />
              </a>
            </div>

            {MODULE_GROUPS.map((group) => {
              const items = QUICK_JUMP_MODULES.filter((m) => m.group === group);
              return (
                <div key={group}>
                  <div className={styles.moduleGroupLabel}>{group}</div>
                  <div className={styles.moduleGrid}>
                    {items.map((item) => {
                      const active = currentPath === item.path;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => navigateSimulator(item.path)}
                          className={`${styles.moduleBtn} ${active ? styles.moduleBtnActive : ""}`}
                        >
                          <span>{item.icon}</span>
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {item.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <div className={styles.sideCard} ref={qrSectionRef}>
            <h2 className={styles.sideHeading}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <QrCode size={15} color="#38BDF8" /> Giả lập Camera quét QR (iOS Native)
              </span>
              <button
                type="button"
                className={styles.secondaryBtn}
                style={{ padding: "4px 10px", fontSize: 11.5 }}
                onClick={() => (cameraActive ? stopCamera() : void startCamera())}
              >
                <Camera size={13} /> {cameraActive ? "Tắt Webcam" : "Bật Webcam"}
              </button>
            </h2>

            {cameraActive && (
              <video
                ref={videoRef}
                muted
                playsInline
                style={{
                  width: "100%",
                  height: 170,
                  objectFit: "cover",
                  borderRadius: 10,
                  marginBottom: 8,
                  background: "#000",
                }}
              />
            )}

            {cameraError && (
              <div style={{ fontSize: 11.5, color: "#FBBF24", marginBottom: 8 }}>
                {cameraError}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                openQrTokenInPhone(manualQr);
              }}
              style={{ display: "flex", gap: 6 }}
            >
              <input
                className={styles.input}
                placeholder="Dán link QR hoặc token thiết bị..."
                value={manualQr}
                onChange={(e) => setManualQr(e.target.value)}
              />
              <button
                type="submit"
                className={styles.secondaryBtn}
                style={{ background: "#f97316", borderColor: "#f97316", color: "#fff" }}
              >
                Quét
              </button>
            </form>

            {machinesLoading ? (
              <p className={styles.sideText} style={{ marginTop: 8 }}>
                Đang tải danh sách mã QR thiết bị...
              </p>
            ) : machines.length > 0 ? (
              <div className={styles.qrPickerList}>
                {machines.slice(0, 8).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => openQrTokenInPhone(m.qrToken)}
                    className={styles.qrPickerItem}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700 }}>{m.name}</div>
                      <div style={{ fontSize: 11, color: "#94a3b8" }}>
                        QR: {m.qrToken} {m.location ? `• ${m.location}` : ""}
                      </div>
                    </div>
                    <CheckCircle2 size={15} color="#34D399" style={{ flexShrink: 0 }} />
                  </button>
                ))}
              </div>
            ) : (
              <p className={styles.sideText} style={{ marginTop: 8 }}>
                Đăng nhập trên màn hình iPhone để hiển thị danh sách quét nhanh tem QR thiết bị.
              </p>
            )}
          </div>

          <div className={styles.sideCard}>
            <h2 className={styles.sideHeading}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Shield size={15} color="#34D399" /> 100% Đồng bộ Web & iPhone
              </span>
            </h2>
            <p className={styles.sideText}>
              Trình giả lập này chạy trực tiếp giao diện Web thật ở chế độ responsive iPhone — bao
              gồm đủ thanh trạng thái Kanban (<strong>Pending</strong> / <strong>In Progress</strong>{" "}
              / <strong>Review</strong> / <strong>External Review</strong> / <strong>Done</strong>),
              AI Auto-Log, Focus Mode, Phòng họp, Lộ trình, PVCD, Wiki, Analytics và toàn bộ trang Quản trị.
            </p>
          </div>
        </aside>
      </main>
    </div>
  );
}

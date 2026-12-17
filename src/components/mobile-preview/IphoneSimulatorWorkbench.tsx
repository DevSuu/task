"use client";

import { CalendarDays, CheckSquare, Cpu, LayoutGrid, QrCode } from "lucide-react";
import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import { loadStoredSimAuth, saveStoredSimAuth, simRequest } from "./api";
import styles from "./iphone-simulator.module.css";
import { NativeSimAiChatbot } from "./NativeSimAiChatbot";
import { NativeSimCalendarTab } from "./NativeSimCalendarTab";
import { NativeSimEquipmentTab, NativeSimQrTab } from "./NativeSimEquipAndQrTab";
import { NativeSimTasksTab } from "./NativeSimTasksTab";
import { NativeSimWorkspaceTab } from "./NativeSimWorkspaceTab";
import { SimApiTraceItem, SimTabKey, SimUser, SimWorkspaceModule } from "./types";

type DevicePreset = "15pro" | "16promax" | "se";

const PRESETS: Record<DevicePreset, { label: string; width: number; height: number }> = {
  "15pro": { label: "iPhone 15 Pro", width: 393, height: 852 },
  "16promax": { label: "iPhone 16 Pro Max", width: 430, height: 932 },
  se: { label: "iPhone SE", width: 375, height: 667 },
};

export function IphoneSimulatorWorkbench() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<SimUser | null>(null);
  const [activeTab, setActiveTab] = useState<SimTabKey>("tasks");
  const [workspaceModule, setWorkspaceModule] = useState<SimWorkspaceModule>("menu");
  const [unreadCount, setUnreadCount] = useState(0);
  const [aiOpenSignal, setAiOpenSignal] = useState(0);

  // Device Controls
  const [preset, setPreset] = useState<DevicePreset>("15pro");
  const [scale, setScale] = useState<number>(0.94);
  const [landscape, setLandscape] = useState(false);

  // Login State
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Telemetry Trace
  const [traces, setTraces] = useState<SimApiTraceItem[]>([]);
  const pushTrace = useCallback((item: SimApiTraceItem) => {
    setTraces((prev) => [item, ...prev].slice(0, 25));
  }, []);

  useEffect(() => {
    const saved = loadStoredSimAuth();
    if (saved.token && saved.user) {
      setToken(saved.token);
      setUser(saved.user);
      void simRequest<{ user: SimUser }>("/api/mobile/auth/login", { token: saved.token, onTrace: pushTrace })
        .then((res) => {
          if (res.user) {
            setUser(res.user);
            saveStoredSimAuth(saved.token, res.user);
          }
        })
        .catch(() => {
          saveStoredSimAuth(null, null);
          setToken(null);
          setUser(null);
        });
    }
  }, [pushTrace]);

  const handleSyncWebSession = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const started = performance.now();
      const res = await fetch("/api/mobile/auth/from-web-session", { method: "POST", credentials: "include" });
      const elapsed = Math.round(performance.now() - started);
      pushTrace({
        id: `${Date.now()}-sync`,
        method: "POST",
        path: "/api/mobile/auth/from-web-session",
        status: res.status,
        ms: elapsed,
        at: new Date().toLocaleTimeString("vi-VN", { hour12: false }),
      });
      const json = (await res.json()) as { token?: string; user?: SimUser; error?: string };
      if (!res.ok || !json.token || !json.user) {
        throw new Error(json.error || "Chưa đăng nhập phiên Web trên trình duyệt này.");
      }
      saveStoredSimAuth(json.token, json.user);
      setToken(json.token);
      setUser(json.user);
    } catch (e) {
      setAuthError(e instanceof Error ? e.message : "Lỗi đồng bộ phiên");
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await simRequest<{ token: string; user: SimUser }>("/api/mobile/auth/login", {
        method: "POST",
        body: { email: email.trim(), password },
        onTrace: pushTrace,
      });
      saveStoredSimAuth(res.token, res.user);
      setToken(res.token);
      setUser(res.user);
      setPassword("");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Sai tài khoản hoặc mật khẩu");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = () => {
    saveStoredSimAuth(null, null);
    setToken(null);
    setUser(null);
    setWorkspaceModule("menu");
  };

  const dims = PRESETS[preset];
  const frameWidth = landscape ? dims.height : dims.width;
  const frameHeight = landscape ? dims.width : dims.height;

  return (
    <div className={styles.workbench}>
      <div className={styles.stagePanel}>
        <div className={styles.topBar}>
          <span className={styles.brandBadge}>
            iPhone Native SwiftUI Mirror (Mobile-First • Zero WebView)
          </span>
          <Link href="/tasks" className={styles.backLink}>
            ← Quay lại giao diện Web
          </Link>
        </div>

        <div className={styles.phoneScaleWrap} style={{ transform: `scale(${scale})` }}>
          <div
            className={styles.iphoneChassis}
            style={{ width: frameWidth + 24, height: frameHeight + 24 }}
          >
            <div className={styles.iphoneScreenShell}>
              <div className={styles.statusBar}>
                <span>{new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", hour12: false })}</span>
                <div className={styles.dynamicIsland} />
                <span>5G • 100%</span>
              </div>

              <div className={styles.appViewport}>
                {!token || !user ? (
                  <div className={styles.scrollBody} style={{ justifyContent: "center", padding: 24 }}>
                    <div style={{ textAlign: "center", marginBottom: 18 }}>
                      <div style={{ fontSize: 38, marginBottom: 6 }}>🏛</div>
                      <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: "#fff" }}>UTT SmartLab</h2>
                      <p style={{ margin: "4px 0 0", fontSize: 12, color: "#94a3b8" }}>
                        Native iOS Client • Keychain JWT Auth
                      </p>
                    </div>

                    <button
                      type="button"
                      className={`${styles.iconBtn} ${styles.iconBtnPrimary}`}
                      style={{ justifyContent: "center", padding: "12px 14px", fontSize: 13, marginBottom: 10 }}
                      onClick={() => void handleSyncWebSession()}
                      disabled={authLoading}
                    >
                      {authLoading ? "Đang đồng bộ..." : "⚡ Đồng bộ Token Web (1 chạm)"}
                    </button>

                    <div style={{ textAlign: "center", fontSize: 11, color: "#64748b", margin: "6px 0" }}>
                      — Hoặc đăng nhập trực tiếp bằng JWT —
                    </div>

                    <form onSubmit={handlePasswordLogin} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <input
                        className={styles.simInput}
                        type="email"
                        placeholder="Email UTT..."
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                      />
                      <input
                        className={styles.simInput}
                        type="password"
                        placeholder="Mật khẩu..."
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                      />
                      {authError && <div style={{ fontSize: 11, color: "#f87171" }}>{authError}</div>}
                      <button
                        type="submit"
                        className={styles.iconBtn}
                        style={{ justifyContent: "center", padding: "11px 14px", fontSize: 13, background: "#20273f" }}
                        disabled={authLoading}
                      >
                        Đăng nhập
                      </button>
                    </form>
                  </div>
                ) : (
                  <>
                    <div style={{ flex: 1, minHeight: 0, position: "relative" }}>
                      {activeTab === "tasks" && (
                        <NativeSimTasksTab token={token} currentUser={user} onTrace={pushTrace} />
                      )}
                      {activeTab === "calendar" && (
                        <NativeSimCalendarTab token={token} currentUser={user} onTrace={pushTrace} />
                      )}
                      {activeTab === "qr" && (
                        <NativeSimQrTab token={token} onTrace={pushTrace} />
                      )}
                      {activeTab === "equipment" && (
                        <NativeSimEquipmentTab token={token} onTrace={pushTrace} />
                      )}
                      {activeTab === "workspace" && (
                        <NativeSimWorkspaceTab
                          token={token}
                          currentUser={user}
                          activeModule={workspaceModule}
                          onModuleChange={setWorkspaceModule}
                          onUnreadChange={setUnreadCount}
                          onSignOut={handleSignOut}
                          onTrace={pushTrace}
                        />
                      )}
                    </div>

                    <div className={styles.tabBar}>
                      <button
                        type="button"
                        className={`${styles.tabItem} ${activeTab === "tasks" ? styles.tabItemActive : ""}`}
                        onClick={() => setActiveTab("tasks")}
                      >
                        <CheckSquare size={19} strokeWidth={2.2} />
                        <span>Công việc</span>
                      </button>
                      <button
                        type="button"
                        className={`${styles.tabItem} ${activeTab === "calendar" ? styles.tabItemActive : ""}`}
                        onClick={() => setActiveTab("calendar")}
                      >
                        <CalendarDays size={19} strokeWidth={2.2} />
                        <span>Lịch & Phòng</span>
                      </button>
                      <button
                        type="button"
                        className={`${styles.tabItem} ${activeTab === "qr" ? styles.tabItemActive : ""}`}
                        onClick={() => setActiveTab("qr")}
                      >
                        <span className={styles.qrCenterTab}>
                          <QrCode size={20} strokeWidth={2.4} />
                        </span>
                        <span>Quét QR</span>
                      </button>
                      <button
                        type="button"
                        className={`${styles.tabItem} ${activeTab === "equipment" ? styles.tabItemActive : ""}`}
                        onClick={() => setActiveTab("equipment")}
                      >
                        <Cpu size={19} strokeWidth={2.2} />
                        <span>Thiết bị</span>
                      </button>
                      <button
                        type="button"
                        className={`${styles.tabItem} ${activeTab === "workspace" ? styles.tabItemActive : ""}`}
                        onClick={() => {
                          setActiveTab("workspace");
                          setWorkspaceModule("menu");
                        }}
                      >
                        <LayoutGrid size={19} strokeWidth={2.2} />
                        <span>Tổng hợp</span>
                        {unreadCount > 0 && <span className={styles.tabBadge}>{unreadCount}</span>}
                      </button>
                    </div>

                    <NativeSimAiChatbot
                      token={token}
                      currentUser={user}
                      onTrace={pushTrace}
                      externalOpenSignal={aiOpenSignal}
                    />
                  </>
                )}
              </div>

              <div className={styles.homeIndicator}>
                <div className={styles.homeBar} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right PC Workbench Telemetry & Quick Jump */}
      <aside className={styles.sidePanel}>
        <div className={styles.sideSection}>
          <strong style={{ fontSize: 13, color: "#38bdf8" }}>Cấu hình khung iPhone Simulator</strong>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {(Object.keys(PRESETS) as DevicePreset[]).map((k) => (
              <button
                key={k}
                type="button"
                className={`${styles.stagePill} ${preset === k ? styles.stagePillActive : ""}`}
                onClick={() => setPreset(k)}
              >
                {PRESETS[k].label}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12 }}>
            <span>Thu phóng: {Math.round(scale * 100)}%</span>
            <input
              type="range"
              min={0.65}
              max={1.08}
              step={0.02}
              value={scale}
              onChange={(e) => setScale(Number(e.target.value))}
              style={{ flex: 1 }}
            />
            <button type="button" className={styles.iconBtn} onClick={() => setLandscape((v) => !v)}>
              {landscape ? "Dọc" : "Ngang"}
            </button>
          </div>
        </div>

        <div className={styles.sideSection}>
          <strong style={{ fontSize: 13, color: "#f97316" }}>Nhảy nhanh tới màn hình Native</strong>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <button
              type="button"
              className={`${styles.iconBtn} ${styles.iconBtnPrimary}`}
              onClick={() => setAiOpenSignal((v) => v + 1)}
            >
              🤖 Mở Trợ lý AI (Chat / Mic)
            </button>
            <button type="button" className={styles.iconBtn} onClick={() => setActiveTab("tasks")}>Công việc</button>
            <button type="button" className={styles.iconBtn} onClick={() => setActiveTab("calendar")}>Lịch & Phòng</button>
            <button type="button" className={styles.iconBtn} onClick={() => setActiveTab("qr")}>Quét QR</button>
            <button type="button" className={styles.iconBtn} onClick={() => setActiveTab("equipment")}>Thiết bị</button>
            {(["roadmap", "pvc", "wiki", "analytics", "team", "admin"] as SimWorkspaceModule[]).map((m) => (
              <button
                key={m}
                type="button"
                className={styles.iconBtn}
                onClick={() => {
                  setActiveTab("workspace");
                  setWorkspaceModule(m);
                }}
              >
                {m.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.sideSection}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong style={{ fontSize: 13, color: "#34d399" }}>Nhật ký REST API (Bearer JWT)</strong>
            <button type="button" className={styles.iconBtn} onClick={() => setTraces([])}>Xóa log</button>
          </div>
          <div className={styles.traceList}>
            {traces.length === 0 ? (
              <div style={{ fontSize: 11, color: "#64748b" }}>Chưa có request nào từ Simulator.</div>
            ) : (
              traces.map((tr) => (
                <div key={tr.id} className={styles.traceItem}>
                  <span style={{ color: tr.status < 400 ? "#34d399" : "#f87171", fontWeight: 700 }}>
                    {tr.method} {tr.status}
                  </span>
                  <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "#cbd5e1" }}>
                    {tr.path}
                  </span>
                  <span style={{ color: "#64748b" }}>{tr.ms}ms</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className={styles.sideSection}>
          <strong style={{ fontSize: 12 }}>Thiết kế chuẩn Di động (Mobile-First)</strong>
          <div style={{ fontSize: 11, color: "#94a3b8", lineHeight: 1.5 }}>
            • Thẻ công việc 1 chạm chuyển bước (không cần kéo thả Kanban).<br />
            • Nút hành động nổi nằm trong vùng ngón cái.<br />
            • Chi tiết phân tab Tổng quan / Trao đổi / Tệp giúp không phải cuộn dài.
          </div>
        </div>
      </aside>
    </div>
  );
}

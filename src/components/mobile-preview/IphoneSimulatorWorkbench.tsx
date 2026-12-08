"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BatteryFull,
  Bell,
  Calendar,
  CheckSquare,
  Cpu,
  QrCode,
  RefreshCw,
  Shield,
  Signal,
  Smartphone,
  Wifi,
  Zap,
} from "lucide-react";
import styles from "./iphone-simulator.module.css";
import {
  mobileRequest,
  SIM_SIGNOUT_KEY,
  SIM_TOKEN_KEY,
  SIM_USER_KEY,
  type ApiTrace,
} from "./api";
import {
  DEVICE_PRESETS,
  type DevicePresetId,
  type MobileUser,
  type NotificationItem,
  type SimulatorTab,
} from "./types";
import { SimTasksTab } from "./SimTasksTab";
import { SimCalendarTab } from "./SimCalendarTab";
import { SimEquipmentAndQrTab } from "./SimEquipmentAndQrTab";
import { SimNotificationsTab } from "./SimNotificationsTab";

export function IphoneSimulatorWorkbench() {
  const [presetId, setPresetId] = useState<DevicePresetId>("iphone15pro");
  const [zoom, setZoom] = useState<0.85 | 1>(1);
  const [activeTab, setActiveTab] = useState<SimulatorTab>("tasks");

  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<MobileUser | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);

  // Login screen state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState("");

  // In-phone toast & PC API telemetry log
  const [toast, setToast] = useState<{ msg: string; tone: "success" | "error" } | null>(null);
  const [traces, setTraces] = useState<ApiTrace[]>([]);
  const [clockText, setClockText] = useState("09:41");

  const preset = DEVICE_PRESETS.find((p) => p.id === presetId) ?? DEVICE_PRESETS[0];

  const handleTrace = useCallback((trace: ApiTrace) => {
    setTraces((prev) => [trace, ...prev].slice(0, 8));
  }, []);

  const showToast = useCallback((msg: string, tone: "success" | "error" = "success") => {
    setToast({ msg, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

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

  const saveSession = useCallback((nextToken: string, nextUser: MobileUser) => {
    setToken(nextToken);
    setUser(nextUser);
    try {
      localStorage.setItem(SIM_TOKEN_KEY, nextToken);
      localStorage.setItem(SIM_USER_KEY, JSON.stringify(nextUser));
      sessionStorage.removeItem(SIM_SIGNOUT_KEY);
    } catch {
      // Ignore storage quota issues
    }
  }, []);

  const clearSession = useCallback((manual = false) => {
    setToken(null);
    setUser(null);
    setUnreadCount(0);
    try {
      localStorage.removeItem(SIM_TOKEN_KEY);
      localStorage.removeItem(SIM_USER_KEY);
      if (manual) {
        sessionStorage.setItem(SIM_SIGNOUT_KEY, "1");
      }
    } catch {
      // Ignore
    }
  }, []);

  const handleUnauthorized = useCallback(() => {
    clearSession(false);
    showToast("Phiên đăng nhập đã hết hạn", "error");
  }, [clearSession, showToast]);

  const syncUnreadBadge = useCallback(
    async (activeToken: string) => {
      try {
        const res = await mobileRequest<NotificationItem[] | { notifications?: NotificationItem[] }>(
          "/api/notifications?limit=30",
          { token: activeToken, onTrace: handleTrace },
        );
        const list = Array.isArray(res)
          ? res
          : Array.isArray(res.notifications)
            ? res.notifications
            : [];
        setUnreadCount(list.filter((n) => !n.isRead).length);
      } catch {
        // Non-blocking badge sync
      }
    },
    [handleTrace],
  );

  const syncFromWebSession = useCallback(
    async (silent = false) => {
      try {
        const res = await mobileRequest<{ token: string; user: MobileUser }>(
          "/api/mobile/auth/from-web-session",
          {
            method: "POST",
            onTrace: handleTrace,
          },
        );
        saveSession(res.token, res.user);
        void syncUnreadBadge(res.token);
        if (!silent) {
          showToast(`Đã đồng bộ: ${res.user.name}`, "success");
        }
        return true;
      } catch (err) {
        if (!silent) {
          showToast(
            err instanceof Error ? err.message : "Chưa có phiên Web đang đăng nhập",
            "error",
          );
        }
        return false;
      }
    },
    [handleTrace, saveSession, showToast, syncUnreadBadge],
  );

  // Restore saved Keychain token or auto-sync active web cookie on startup
  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const savedToken = localStorage.getItem(SIM_TOKEN_KEY);
        const savedUserRaw = localStorage.getItem(SIM_USER_KEY);
        const signedOutManually = sessionStorage.getItem(SIM_SIGNOUT_KEY) === "1";

        if (savedToken) {
          try {
            const verify = await mobileRequest<{ user?: { id: string; fullName?: string; name?: string; email: string; role: string; department?: string } }>(
              "/api/mobile/auth/login",
              { token: savedToken, onTrace: handleTrace },
            );
            if (!cancelled && verify.user) {
              const parsedSaved = savedUserRaw ? (JSON.parse(savedUserRaw) as Partial<MobileUser>) : {};
              saveSession(savedToken, {
                id: verify.user.id,
                name: verify.user.fullName || verify.user.name || parsedSaved.name || verify.user.email,
                email: verify.user.email,
                role: verify.user.role,
                department: verify.user.department ?? parsedSaved.department,
                equipHubRole: parsedSaved.equipHubRole,
                orgUnitId: parsedSaved.orgUnitId,
              });
              void syncUnreadBadge(savedToken);
              setBootstrapping(false);
              return;
            }
          } catch {
            clearSession(false);
          }
        }

        if (!cancelled && !signedOutManually) {
          await syncFromWebSession(true);
        }
      } finally {
        if (!cancelled) setBootstrapping(false);
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, [clearSession, handleTrace, saveSession, syncFromWebSession, syncUnreadBadge]);

  const handleManualLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setLoginLoading(true);
    try {
      const res = await mobileRequest<{ token: string; user: MobileUser }>(
        "/api/mobile/auth/login",
        {
          method: "POST",
          body: { email: email.trim(), password },
          onTrace: handleTrace,
        },
      );
      saveSession(res.token, res.user);
      setPassword("");
      void syncUnreadBadge(res.token);
      showToast(`Chào mừng ${res.user.name}`, "success");
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "Đăng nhập thất bại");
    } finally {
      setLoginLoading(false);
    }
  };

  return (
    <div className={styles.workbench}>
      <header className={styles.toolbar}>
        <div className={styles.toolbarLeft}>
          <Link href="/" className={styles.backLink}>
            <ArrowLeft size={15} /> Về Web App
          </Link>
          <div className={styles.brandGroup}>
            <span className={styles.brandBadge}>
              <Smartphone size={12} /> iOS Simulator 1:1
            </span>
            <span className={styles.brandTitle}>UTT-Smart SwiftUI Workbench</span>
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
            onClick={() => setZoom((z) => (z === 1 ? 0.85 : 1))}
          >
            Zoom: {Math.round(zoom * 100)}%
          </button>

          <button
            type="button"
            className={`${styles.controlBtn} ${styles.controlBtnPrimary}`}
            onClick={() => void syncFromWebSession(false)}
          >
            <Zap size={14} /> Đồng bộ Web Session
          </button>
        </div>
      </header>

      <main className={styles.stage}>
        <div
          className={styles.phoneScaleWrap}
          style={{
            transform: `scale(${zoom})`,
            marginBottom: zoom < 1 ? `${(zoom - 1) * preset.height}px` : undefined,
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
              style={{ width: preset.width, height: preset.height }}
            >
              {/* iOS Status Bar */}
              <div className={styles.statusBar}>
                <span>{clockText}</span>
                {!preset.classicBezel && (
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

              {/* In-phone Toast Banner */}
              {toast && (
                <div
                  className={styles.toastBanner}
                  style={{
                    background:
                      toast.tone === "error" ? "rgba(185, 28, 28, 0.95)" : "rgba(6, 95, 70, 0.95)",
                    border: "1px solid rgba(255,255,255,0.18)",
                    color: "#ffffff",
                  }}
                >
                  <span>{toast.msg}</span>
                </div>
              )}

              {bootstrapping ? (
                <div
                  className={styles.viewport}
                  style={{ alignItems: "center", justifyContent: "center" }}
                >
                  <RefreshCw size={28} color="#F97316" />
                  <div style={{ fontSize: 13.5, color: "#94a3b8" }}>
                    Đang khởi động UTT-Smart iOS...
                  </div>
                </div>
              ) : !token ? (
                /* SwiftUI LoginView 1:1 */
                <div
                  className={styles.viewport}
                  style={{ justifyContent: "center", padding: "24px 20px" }}
                >
                  <div style={{ textAlign: "center", marginBottom: 14 }}>
                    <div
                      style={{
                        width: 68,
                        height: 68,
                        borderRadius: 20,
                        margin: "0 auto 12px",
                        background: "linear-gradient(135deg, #f97316, #ea580c)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        boxShadow: "0 12px 28px rgba(249, 115, 22, 0.35)",
                      }}
                    >
                      <Shield size={34} color="#fff" />
                    </div>
                    <div style={{ fontSize: 23, fontWeight: 800, color: "#fff" }}>UTT-Smart</div>
                    <div style={{ fontSize: 12.5, color: "#94a3b8", marginTop: 4 }}>
                      Điều hành công việc • Lịch họp • Thiết bị QR
                    </div>
                  </div>

                  <div className={styles.card}>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      style={{
                        marginBottom: 12,
                        borderColor: "rgba(56, 189, 248, 0.4)",
                        color: "#38BDF8",
                        background: "rgba(56, 189, 248, 0.1)",
                      }}
                      onClick={() => void syncFromWebSession(false)}
                    >
                      <Zap size={15} /> Đồng bộ tài khoản Web đang mở
                    </button>

                    <form
                      onSubmit={handleManualLogin}
                      style={{ display: "flex", flexDirection: "column", gap: 10 }}
                    >
                      <input
                        type="email"
                        className={styles.input}
                        placeholder="Email UTT (@utt.edu.vn)"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                      />
                      <input
                        type="password"
                        className={styles.input}
                        placeholder="Mật khẩu"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                      />
                      {loginError && (
                        <div style={{ fontSize: 12, color: "#F87171" }}>{loginError}</div>
                      )}
                      <button type="submit" className={styles.primaryBtn} disabled={loginLoading}>
                        {loginLoading ? "Đang xác thực..." : "Đăng nhập (Mobile JWT)"}
                      </button>
                    </form>
                  </div>
                </div>
              ) : (
                <>
                  {activeTab === "tasks" && (
                    <SimTasksTab
                      token={token}
                      onTrace={handleTrace}
                      onUnauthorized={handleUnauthorized}
                      onToast={showToast}
                    />
                  )}
                  {activeTab === "calendar" && (
                    <SimCalendarTab
                      token={token}
                      onTrace={handleTrace}
                      onUnauthorized={handleUnauthorized}
                      onToast={showToast}
                    />
                  )}
                  {activeTab === "qr" && (
                    <SimEquipmentAndQrTab
                      mode="qr"
                      token={token}
                      onTrace={handleTrace}
                      onUnauthorized={handleUnauthorized}
                      onToast={showToast}
                    />
                  )}
                  {activeTab === "equipment" && (
                    <SimEquipmentAndQrTab
                      mode="equipment"
                      token={token}
                      onTrace={handleTrace}
                      onUnauthorized={handleUnauthorized}
                      onToast={showToast}
                    />
                  )}
                  {activeTab === "notifications" && (
                    <SimNotificationsTab
                      token={token}
                      user={user}
                      onUnreadCountChange={setUnreadCount}
                      onSignOut={() => {
                        clearSession(true);
                        showToast("Đã đăng xuất khỏi Simulator", "success");
                      }}
                      onTrace={handleTrace}
                      onUnauthorized={handleUnauthorized}
                      onToast={showToast}
                    />
                  )}

                  {/* iOS Bottom TabBar (5 tabs matching MainTabView.swift) */}
                  <nav className={styles.tabBar} aria-label="iOS Tab Navigation">
                    <button
                      type="button"
                      className={`${styles.tabItem} ${activeTab === "tasks" ? styles.tabItemActive : ""}`}
                      onClick={() => setActiveTab("tasks")}
                    >
                      <CheckSquare size={19} />
                      <span>Công việc</span>
                    </button>
                    <button
                      type="button"
                      className={`${styles.tabItem} ${activeTab === "calendar" ? styles.tabItemActive : ""}`}
                      onClick={() => setActiveTab("calendar")}
                    >
                      <Calendar size={19} />
                      <span>Lịch họp</span>
                    </button>
                    <button
                      type="button"
                      className={`${styles.tabItem} ${activeTab === "qr" ? styles.tabItemActive : ""}`}
                      onClick={() => setActiveTab("qr")}
                    >
                      <QrCode size={19} />
                      <span>Quét QR</span>
                    </button>
                    <button
                      type="button"
                      className={`${styles.tabItem} ${activeTab === "equipment" ? styles.tabItemActive : ""}`}
                      onClick={() => setActiveTab("equipment")}
                    >
                      <Cpu size={19} />
                      <span>Thiết bị</span>
                    </button>
                    <button
                      type="button"
                      className={`${styles.tabItem} ${activeTab === "notifications" ? styles.tabItemActive : ""}`}
                      onClick={() => setActiveTab("notifications")}
                    >
                      <Bell size={19} />
                      <span>Thông báo</span>
                      {unreadCount > 0 && (
                        <span className={styles.tabBadge}>
                          {unreadCount > 99 ? "99+" : unreadCount}
                        </span>
                      )}
                    </button>
                  </nav>
                </>
              )}

              <div className={styles.homeIndicator} />
            </div>
          </div>
        </div>

        {/* Companion Info & API Telemetry on PC */}
        <aside className={styles.sidePanel}>
          <div className={styles.sideCard}>
            <h2 className={styles.sideHeading}>
              <Smartphone size={15} color="#F97316" /> Chế độ Test App trực tiếp trên PC
            </h2>
            <p className={styles.sideText}>
              Khung iPhone bên trái dùng chung 100% API Bearer JWT thật của bản native SwiftUI (
              <code>ios/UTTSmart</code>). Mọi thao tác tạo việc, đặt phòng, quét QR, check-in/check-out
              và cài đặt email đều ghi trực tiếp vào cơ sở dữ liệu thật — không cần build hay ký lại
              <code>.ipa</code> sau mỗi lần sửa giao diện hoặc API.
            </p>
          </div>

          <div className={styles.sideCard}>
            <h2 className={styles.sideHeading}>
              <Zap size={15} color="#38BDF8" /> API Trace (Mobile Bearer JWT)
            </h2>
            {traces.length === 0 ? (
              <p className={styles.sideText}>Chưa có request nào được ghi nhận.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {traces.map((tr, idx) => (
                  <div
                    key={`${tr.at}-${tr.path}-${idx}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "6px 8px",
                      borderRadius: 9,
                      background: "rgba(255,255,255,0.04)",
                      fontSize: 11.5,
                    }}
                  >
                    <div style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      <strong style={{ color: "#fb923c" }}>{tr.method}</strong>{" "}
                      <span style={{ color: "#cbd5e1" }}>{tr.path}</span>
                    </div>
                    <span
                      style={{
                        flexShrink: 0,
                        fontWeight: 700,
                        color: tr.status >= 400 ? "#F87171" : "#34D399",
                      }}
                    >
                      {tr.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={styles.sideCard}>
            <h2 className={styles.sideHeading}>
              <Shield size={15} color="#34D399" /> Khi nào cần xuất file .ipa?
            </h2>
            <p className={styles.sideText}>
              Khi đã test ưng ý trên Simulator PC, chỉ cần đẩy tag <code>ios-v*</code> (ví dụ{" "}
              <code>ios-v1.0.5</code>) hoặc bấm <strong>Run workflow</strong> trên nhánh{" "}
              <code>dev</code> tại GitHub Actions để xuất bản <code>UTT-Smart-Unsigned.ipa</code> mới
              nhất. Nhánh <code>main</code> vẫn được giữ nguyên bảo lưu.
            </p>
          </div>
        </aside>
      </main>
    </div>
  );
}

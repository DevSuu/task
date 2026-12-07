"use client";
import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Kiểm tra thiết bị Android thực sự (không phải tablet hay desktop giả UA) */
function isAndroidPhone(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /Android/i.test(ua) && /Mobile/i.test(ua);
}

/** Kiểm tra đang chạy standalone (đã cài PWA) */
function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (navigator as any).standalone === true
  );
}

export default function AndroidInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showBanner, setShowBanner] = useState(false);
  // "native" = gọi được Chrome prompt | "manual" = hiện hướng dẫn thủ công
  const [mode, setMode] = useState<"native" | "manual">("native");
  const [installing, setInstalling] = useState(false);
  const [step, setStep] = useState<"banner" | "guide">("banner");

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Đã cài rồi (standalone) → không hiện
    if (isStandalone()) return;

    // Không phải Android → không hiện
    if (!isAndroidPhone()) return;

    // Đã bấm "Để sau" trong session này → không hiện lại trong session
    const sessionDismissed = sessionStorage.getItem("android_prompt_dismissed");
    if (sessionDismissed) return;

    // Đã cài thành công trước đó → không hiện
    const permanentlyInstalled = localStorage.getItem("android_app_installed");
    if (permanentlyInstalled) return;

    // Lắng nghe beforeinstallprompt (Chrome tự bắn)
    const promptHandler = (e: Event) => {
      e.preventDefault(); // Ngăn Chrome tự hiện prompt mặc định
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setMode("native");
    };
    window.addEventListener("beforeinstallprompt", promptHandler);

    // Lắng nghe appinstalled
    const installedHandler = () => {
      localStorage.setItem("android_app_installed", "true");
      setShowBanner(false);
    };
    window.addEventListener("appinstalled", installedHandler);

    // Hiện banner sau 800ms (đủ để trang render xong, không bị giật)
    // Nếu trong 1.5s mà Chrome chưa kích hoạt beforeinstallprompt
    // → chuyển sang chế độ manual guide
    const showTimer = setTimeout(() => {
      setShowBanner(true);
    }, 800);

    const fallbackTimer = setTimeout(() => {
      setDeferredPrompt((prev) => {
        if (!prev) {
          // Chrome không bắn event → dùng hướng dẫn thủ công
          setMode("manual");
        }
        return prev;
      });
    }, 1500);

    return () => {
      clearTimeout(showTimer);
      clearTimeout(fallbackTimer);
      window.removeEventListener("beforeinstallprompt", promptHandler);
      window.removeEventListener("appinstalled", installedHandler);
    };
  }, []);

  const handleNativeInstall = async () => {
    if (!deferredPrompt) return;
    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        localStorage.setItem("android_app_installed", "true");
        setShowBanner(false);
      } else {
        // Người dùng từ chối native prompt → chuyển sang manual guide
        setMode("manual");
        setStep("guide");
      }
    } catch {
      setMode("manual");
      setStep("guide");
    } finally {
      setInstalling(false);
      setDeferredPrompt(null);
    }
  };

  const handleDismiss = () => {
    // Chỉ dismiss trong session, lần mở mới sẽ hiện lại
    sessionStorage.setItem("android_prompt_dismissed", "true");
    setShowBanner(false);
  };

  if (!showBanner) return null;

  // ---------- UI ----------
  return (
    <>
      <style>{`
        @keyframes adr-slide-up {
          from { transform: translateY(110%); }
          to   { transform: translateY(0); }
        }
        @keyframes adr-fade-in {
          from { opacity: 0; }
          to   { opacity: 1; }
        }
        .adr-overlay {
          position: fixed; inset: 0; z-index: 9998;
          background: rgba(var(--eq-bg-rgb, 15, 17, 26), 0.75);
          backdrop-filter: blur(var(--eq-glass-blur, 12px));
          -webkit-backdrop-filter: blur(var(--eq-glass-blur, 12px));
          animation: adr-fade-in 0.25s ease;
        }
        .adr-sheet {
          position: fixed; bottom: 0; left: 0; right: 0; z-index: 9999;
          background: var(--eq-glass-bg, rgba(26, 29, 45, 0.75));
          border-top: 1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.06));
          border-radius: 24px 24px 0 0;
          box-shadow: 0 -12px 48px rgba(0,0,0,0.5);
          backdrop-filter: blur(20px);
          -webkit-backdrop-filter: blur(20px);
          animation: adr-slide-up 0.38s cubic-bezier(0.22,1,0.36,1);
          font-family: system-ui, -apple-system, sans-serif;
          overflow: hidden;
          /* safe area for devices with home indicator */
          padding-bottom: calc(1.75rem + env(safe-area-inset-bottom, 20px));
        }
        .adr-handle {
          width: 36px; height: 4px; background: rgba(255, 255, 255, 0.15);
          border-radius: 99px; margin: 10px auto 0;
        }
        .adr-body { padding: 18px 22px 20px; }
        .adr-row { display: flex; align-items: center; gap: 14px; margin-bottom: 16px; }
        .adr-appicon { width: 60px; height: 60px; border-radius: 14px; flex-shrink: 0; border: 1px solid var(--eq-glass-border, rgba(255,255,255,0.08)); }
        .adr-app-name { font-size: 17px; font-weight: 700; color: var(--eq-text-primary, #ffffff); }
        .adr-app-sub { font-size: 12px; color: var(--eq-text-muted, #94a3b8); margin-top: 3px; }
        .adr-tags { display: flex; gap: 5px; flex-wrap: wrap; margin-top: 7px; }
        .adr-tag {
          font-size: 10px; font-weight: 600; color: var(--eq-primary, #f97316);
          background: rgba(var(--eq-primary-rgb, 249, 115, 22), 0.12); border: 1px solid rgba(var(--eq-primary-rgb, 249, 115, 22), 0.25); border-radius: 99px; padding: 2px 8px;
        }
        .adr-desc { font-size: 13px; color: var(--eq-text-secondary, #cbd5e1); line-height: 1.6; margin-bottom: 16px; }
        .adr-btn-primary {
          width: 100%; padding: 14px 0; font-size: 16px; font-weight: 700;
          color: #fff; border: none; border-radius: 14px;
          background: linear-gradient(135deg, var(--eq-primary, #f97316) 0%, var(--eq-primary-hover, #ea580c) 100%);
          box-shadow: 0 4px 12px rgba(var(--eq-primary-rgb, 249, 115, 22), 0.3);
          cursor: pointer; margin-bottom: 8px; letter-spacing: 0.01em;
          transition: all 0.2s ease;
        }
        .adr-btn-primary:active { transform: scale(0.98); }
        .adr-btn-primary:disabled { background: #4b5563; color: #9ca3af; cursor: not-allowed; box-shadow: none; }
        .adr-btn-secondary {
          width: 100%; padding: 11px 0; font-size: 14px; font-weight: 600;
          color: var(--eq-text-muted, #94a3b8); background: rgba(255, 255, 255, 0.02); border: 1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.05));
          border-radius: 14px; cursor: pointer; transition: all 0.2s ease;
        }
        .adr-btn-secondary:hover { background: rgba(255, 255, 255, 0.05); color: var(--eq-text-primary, #ffffff); }
        /* Manual guide steps */
        .adr-steps { margin-bottom: 16px; }
        .adr-step {
          display: flex; align-items: flex-start; gap: 10px;
          padding: 10px 0; border-bottom: 1px solid var(--eq-glass-border, rgba(255, 255, 255, 0.05));
        }
        .adr-step:last-child { border-bottom: none; }
        .adr-step-num {
          min-width: 26px; height: 26px; border-radius: 50%;
          background: var(--eq-primary, #f97316); color: #fff;
          font-size: 12px; font-weight: 700;
          display: flex; align-items: center; justify-content: center;
          flex-shrink: 0;
        }
        .adr-step-text { font-size: 13px; color: var(--eq-text-secondary, #cbd5e1); line-height: 1.5; }
        .adr-step-text b { color: var(--eq-text-primary, #ffffff); }
        .adr-menu-icon {
          display: inline-block; vertical-align: middle;
          width: 18px; height: 18px; margin: 0 2px;
        }
      `}</style>

      {/* Overlay */}
      <div className="adr-overlay" onClick={handleDismiss} />

      {/* Bottom sheet */}
      <div className="adr-sheet" role="dialog" aria-modal="true" aria-label="Cài đặt ứng dụng">
        <div className="adr-handle" />
        <div className="adr-body">

          {/* App info */}
          <div className="adr-row">
            <img src="/icon-192x192.png" alt="UTT-Smart" className="adr-appicon" />
            <div>
              <div className="adr-app-name">UTT-Smart</div>
              <div className="adr-app-sub">Ứng dụng quản lý công việc</div>
              <div className="adr-tags">
                {["⚡ Nhanh hơn", "📴 Offline", "🔔 Thông báo"].map((t) => (
                  <span key={t} className="adr-tag">{t}</span>
                ))}
              </div>
            </div>
          </div>

          {/* ---- Chế độ NATIVE (Chrome prompt sẵn sàng) ---- */}
          {mode === "native" && step === "banner" && (
            <>
              <p className="adr-desc">
                Cài UTT-Smart vào màn hình chính để nhận thông báo nhiệm vụ,
                lịch họp và phản hồi ngay lập tức — không cần mở trình duyệt.
              </p>
              <button
                className="adr-btn-primary"
                onClick={handleNativeInstall}
                disabled={installing}
              >
                {installing ? "Đang cài đặt..." : "📲  Cài đặt ngay"}
              </button>
              <button className="adr-btn-secondary" onClick={handleDismiss}>
                Để sau
              </button>
            </>
          )}

          {/* ---- Chế độ MANUAL (Chrome chưa sẵn sàng / từ chối) ---- */}
          {(mode === "manual" || step === "guide") && (
            <>
              <p className="adr-desc">
                Thêm UTT-Smart vào màn hình chính bằng cách làm theo 3 bước dưới đây:
              </p>
              <div className="adr-steps">
                <div className="adr-step">
                  <div className="adr-step-num">1</div>
                  <div className="adr-step-text">
                    Nhấn vào biểu tượng{" "}
                    <b>menu (⋮)</b> ở <b>góc trên bên phải</b> trình duyệt Chrome
                  </div>
                </div>
                <div className="adr-step">
                  <div className="adr-step-num">2</div>
                  <div className="adr-step-text">
                    Chọn <b>&quot;Thêm vào màn hình chính&quot;</b>{" "}
                    hoặc <b>&quot;Cài đặt ứng dụng&quot;</b>
                  </div>
                </div>
                <div className="adr-step">
                  <div className="adr-step-num">3</div>
                  <div className="adr-step-text">
                    Nhấn <b>Cài đặt</b> trong hộp thoại xác nhận của Chrome
                  </div>
                </div>
              </div>
              <button className="adr-btn-secondary" onClick={handleDismiss}>
                Đã hiểu, đóng
              </button>
            </>
          )}

        </div>
      </div>
    </>
  );
}

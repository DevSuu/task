"use client";

import { signIn } from "next-auth/react";
import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "./page.module.css";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isQr = typeof window !== "undefined" && (window.location.hostname.startsWith("qr.") || window.location.hostname.includes("qr.i4t.pro.vn"));
  const defaultTarget = isQr ? "/hub" : "/dashboard";
  const rawCallback = searchParams.get("callbackUrl");
  const callbackUrl = (!rawCallback || rawCallback === "/" || (isQr && rawCallback === "/dashboard"))
    ? defaultTarget
    : rawCallback;
  
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(searchParams.get("error") ? "Invalid credentials or login failed" : "");
  const [loading, setLoading] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);

  useEffect(() => {
    // Hide the Google CTA when the provider was not registered server-side (env vars missing).
    fetch("/api/auth/providers")
      .then(res => res.ok ? res.json() : null)
      .then(data => setGoogleEnabled(Boolean(data && data.google)))
      .catch(() => setGoogleEnabled(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    const res = await signIn("credentials", {
      email,
      password,
      redirect: true,
      callbackUrl: callbackUrl,
    });

    // Because redirect: true is set, execution will stop here and the browser will route.
  };

  return (
    <div className={styles.container}>
      <div className={styles.loginBox} style={{ position: 'relative' }}>
        <button 
           onClick={() => router.back()} 
           style={{ position: 'absolute', top: '1rem', left: '1rem', background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
        >
           ← Go Back
        </button>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '0.85rem', marginTop: '0.5rem' }}>
          <img 
            src="/utt-logo-transparent.png" 
            alt="UTT Logo" 
            style={{ height: '62px', width: 'auto', objectFit: 'contain', filter: 'drop-shadow(0 4px 12px rgba(249, 115, 22, 0.35))' }} 
          />
        </div>
        <h1 className={styles.title} style={{ marginTop: '0.25rem' }}>
          {isQr ? "UTT EquipHub" : "UTT-Smart"}
        </h1>
        <p className={styles.subtitle}>
          {isQr 
            ? "Cổng Quản Lý & Đặt Lịch Thiết Bị Phòng Lab" 
            : "Hệ thống Quản lý Công việc & Đào tạo UTT"}
        </p>

        <form onSubmit={handleSubmit} className={styles.form}>
          {searchParams.get("registered") === "true" && (
             <div style={{ background: 'rgba(16, 185, 129, 0.1)', border: '1px solid #10b981', color: '#34d399', padding: '0.75rem', borderRadius: '4px', marginBottom: '1rem', textAlign: 'center', fontSize: '0.9rem', fontWeight: 'bold' }}>
                Account successfully created! Please log in.
             </div>
          )}
          {error && <div className={styles.error}>{error}</div>}
          
          <div className={styles.inputGroup}>
            <label htmlFor="email" className={styles.label}>Email</label>
            <input
              id="email"
              type="email"
              required
              className={styles.input}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
            />
          </div>

          <div className={styles.inputGroup}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
               <label htmlFor="password" className={styles.label} style={{ margin: 0 }}>Password</label>
               <a href="/forgot-password" style={{ color: '#fb923c', fontSize: '0.8rem', textDecoration: 'none' }}>Forgot Password?</a>
            </div>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                required
                className={styles.input}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                style={{ width: '100%', paddingRight: '2.5rem' }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                style={{
                  position: 'absolute',
                  right: '0.75rem',
                  background: 'none',
                  border: 'none',
                  color: '#94a3b8',
                  cursor: 'pointer',
                  padding: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {showPassword ? (
                  <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                ) : (
                  <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858-.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.539 7.539l3.29 3.29M3 3l18 18"/></svg>
                )}
              </button>
            </div>
          </div>

          <button type="submit" disabled={loading} className={styles.button}>
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

        {googleEnabled && (<><div style={{ display: 'flex', alignItems: 'center', margin: '1.5rem 0', color: 'rgba(255,255,255,0.4)', fontSize: '0.8rem' }}>
          <div style={{ flex: 1, height: '1px', background: 'rgba(255,255,255,0.1)' }} />
          <span style={{ margin: '0 1rem' }}>OR</span>
          <div style={{ flex: 1, height: '1px', background: 'rgba(255,255,255,0.1)' }} />
        </div>

        <button 
           type="button" 
           onClick={() => signIn("google", { callbackUrl })} 
           style={{ width: '100%', padding: '0.75rem', borderRadius: '0.5rem', background: 'white', color: 'black', border: '1px solid #e2e8f0', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', fontWeight: 'bold' }}
        >
           <svg width="18" height="18" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.611,20.083H42V20H24v8h11.303c-1.649,4.657-6.08,8-11.303,8c-6.627,0-12-5.373-12-12c0-6.627,5.373-12,12-12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C12.955,4,4,12.955,4,24c0,11.045,8.955,20,20,20c11.045,0,20-8.955,20-20C44,22.659,43.862,21.35,43.611,20.083z"/><path fill="#FF3D00" d="M6.306,14.691l6.571,4.819C14.655,15.108,18.961,12,24,12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C16.318,4,9.656,8.337,6.306,14.691z"/><path fill="#4CAF50" d="M24,44c5.166,0,9.86-1.977,13.409-5.192l-6.19-5.238C29.211,35.091,26.715,36,24,36c-5.202,0-9.619-3.317-11.283-7.946l-6.522,5.025C9.505,39.556,16.227,44,24,44z"/><path fill="#1976D2" d="M43.611,20.083H42V20H24v8h11.303c-0.792,2.237-2.231,4.166-4.087,5.571c0.001-0.001,0.002-0.001,0.003-0.002l6.19,5.238C36.971,39.205,44,34,44,24C44,22.659,43.862,21.35,43.611,20.083z"/></svg>
           Sign in with Google
        </button></>)}

        <div style={{ marginTop: '2rem', paddingTop: '1.5rem', borderTop: '1px solid rgba(255,255,255,0.1)', textAlign: 'center' }}>
           <p style={{ color: '#9ca3af', fontSize: '0.9rem', marginBottom: '1rem' }}>
              Don't have an account yet?
           </p>
           <a 
              href="/register"
              style={{ display: 'block', width: '100%', padding: '0.75rem', borderRadius: '0.5rem', background: 'transparent', color: '#fb923c', border: '2px solid #fb923c', cursor: 'pointer', fontWeight: 'bold', textDecoration: 'none' }}
           >
              Register New Account
           </a>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className={styles.container}>
          <div className={styles.loginBox} style={{ position: "relative" }}>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                marginBottom: "0.85rem",
                marginTop: "0.5rem",
              }}
            >
              <img
                src="/utt-logo-transparent.png"
                alt="UTT Logo"
                style={{
                  height: "62px",
                  width: "auto",
                  objectFit: "contain",
                  filter: "drop-shadow(0 4px 12px rgba(249, 115, 22, 0.35))",
                }}
              />
            </div>
            <h1 className={styles.title} style={{ marginTop: "0.25rem" }}>
              UTT EquipHub
            </h1>
            <p className={styles.subtitle}>
              Cổng Quản Lý & Đặt Lịch Thiết Bị Phòng Lab
            </p>
          </div>
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}

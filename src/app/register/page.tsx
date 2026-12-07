"use client";

import { useState, useEffect } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import styles from "../login/page.module.css"; // Reuse login styles

export default function RegisterPage() {
  const router = useRouter();
  const isQr = typeof window !== "undefined" && (window.location.hostname.startsWith("qr.") || window.location.hostname.includes("qr.i4t.pro.vn"));
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [orgUnits, setOrgUnits] = useState<any[]>([]);
  const [selectedOrgUnitId, setSelectedOrgUnitId] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);

  useEffect(() => {
    // Hide the Google CTA when the provider was not registered server-side (env vars missing).
    fetch("/api/auth/providers")
      .then(res => res.ok ? res.json() : null)
      .then(data => setGoogleEnabled(Boolean(data && data.google)))
      .catch(() => setGoogleEnabled(false));

    fetch("/api/orgs")
      .then(res => res.json())
      .then(data => setOrgUnits(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      setError("Passwords do not match!");
      return;
    }
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, orgUnitId: selectedOrgUnitId || null }),
      });

      if (res.ok) {
         router.push("/login?registered=true");
      } else {
        const errData = await res.json();
        setError(errData.error || "Registration failed");
      }
    } catch (err) {
      setError("An unexpected error occurred");
    } finally {
      setLoading(false);
    }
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
          {isQr ? "Đăng ký UTT EquipHub" : "Đăng ký Tài khoản"}
        </h1>
        <p className={styles.subtitle}>
          {isQr 
            ? "Tạo tài khoản quản lý & đặt lịch thiết bị phòng lab" 
            : "Đăng ký tài khoản hệ thống UTT-Smart"}
        </p>

        {error && <div className={styles.error}>{error}</div>}

        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.inputGroup}>
            <label htmlFor="name" className={styles.label}>Full Name</label>
            <input
              id="name"
              type="text"
              required
              className={styles.input}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Alex Smith"
            />
          </div>

          <div className={styles.inputGroup}>
            <label htmlFor="email" className={styles.label}>Email Address</label>
            <input
              id="email"
              type="email"
              required
              className={styles.input}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alex@example.com"
            />
          </div>

          <div className={styles.inputGroup}>
            <label htmlFor="password" className={styles.label}>Password</label>
            <input
              id="password"
              type="password"
              required
              className={styles.input}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>

          <div className={styles.inputGroup}>
            <label htmlFor="confirmPassword" className={styles.label}>Retype Password</label>
            <input
              id="confirmPassword"
              type="password"
              required
              className={styles.input}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>

          <div className={styles.inputGroup}>
            <label htmlFor="orgUnit" className={styles.label}>Corporate Division / Unit (Optional)</label>
            <select
              id="orgUnit"
              className={styles.input}
              value={selectedOrgUnitId}
              onChange={(e) => setSelectedOrgUnitId(e.target.value)}
              style={{ background: 'rgba(0,0,0,0.2)', color: 'white', border: '1px solid rgba(255,255,255,0.1)' }}
            >
              <option value="">Select your Division...</option>
              {orgUnits.map(unit => (
                <option key={unit.id} value={unit.id} style={{ color: 'black' }}>
                  {unit.level === 1 ? "[Cap 1] " : unit.level === 2 ? "  -- [Cap 2] " : "      -- [Cap 3] "}{unit.name}
                </option>
              ))}
            </select>
          </div>

          <button type="submit" disabled={loading} className={styles.button}>
            {loading ? "Creating Account..." : "Sign Up"}
          </button>
        </form>

        {googleEnabled && (<><div style={{ display: 'flex', alignItems: 'center', margin: '1.5rem 0', color: 'rgba(255,255,255,0.4)', fontSize: '0.8rem' }}>
          <div style={{ flex: 1, height: '1px', background: 'rgba(255,255,255,0.1)' }} />
          <span style={{ margin: '0 1rem' }}>OR</span>
          <div style={{ flex: 1, height: '1px', background: 'rgba(255,255,255,0.1)' }} />
        </div>

        <button 
           type="button" 
           onClick={() => signIn("google", { callbackUrl: "/dashboard" })} 
           style={{ width: '100%', padding: '0.75rem', borderRadius: '0.5rem', background: 'white', color: 'black', border: '1px solid #e2e8f0', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', fontWeight: 'bold' }}
        >
           <svg width="18" height="18" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.611,20.083H42V20H24v8h11.303c-1.649,4.657-6.08,8-11.303,8c-6.627,0-12-5.373-12-12c0-6.627,5.373-12,12-12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C12.955,4,4,12.955,4,24c0,11.045,8.955,20,20,20c11.045,0,20-8.955,20-20C44,22.659,43.862,21.35,43.611,20.083z"/><path fill="#FF3D00" d="M6.306,14.691l6.571,4.819C14.655,15.108,18.961,12,24,12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C16.318,4,9.656,8.337,6.306,14.691z"/><path fill="#4CAF50" d="M24,44c5.166,0,9.86-1.977,13.409-5.192l-6.19-5.238C29.211,35.091,26.715,36,24,36c-5.202,0-9.619-3.317-11.283-7.946l-6.522,5.025C9.505,39.556,16.227,44,24,44z"/><path fill="#1976D2" d="M43.611,20.083H42V20H24v8h11.303c-0.792,2.237-2.231,4.166-4.087,5.571c0.001-0.001,0.002-0.001,0.003-0.002l6.19,5.238C36.971,39.205,44,34,44,24C44,22.659,43.862,21.35,43.611,20.083z"/></svg>
           Sign up with Google
        </button></>)}

        <p style={{ marginTop: '1.5rem', textAlign: 'center', color: '#9ca3af', fontSize: '0.9rem' }}>
           Already have an account? <Link href="/login" style={{ color: '#fb923c', textDecoration: 'none' }}>Log in here</Link>
        </p>
      </div>
    </div>
  );
}

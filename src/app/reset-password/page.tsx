"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "../login/page.module.css"; 

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  if (!token) {
     return (
        <div className={styles.container}>
           <div className={styles.loginBox} style={{ textAlign: 'center' }}>
              <h1 className={styles.title}>Error</h1>
              <p className={styles.subtitle}>Invalid or missing cryptographic token.</p>
              <button onClick={() => router.push('/login')} className={styles.button} style={{ width: '100%' }}>Return to Login</button>
           </div>
        </div>
     );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
       setStatus("error");
       setMessage("Passwords do not match!");
       return;
    }

    setStatus("loading");

    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword: password }),
      });

      const data = await res.json();

      if (res.ok) {
         setStatus("success");
         setMessage(data.message);
      } else {
         setStatus("error");
         setMessage(data.error || "Failed to reset password.");
      }
    } catch (err) {
      setStatus("error");
      setMessage("An unexpected error occurred.");
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.loginBox}>
        <h1 className={styles.title}>UTT-Smart</h1>
        <p className={styles.subtitle}>Enter your new secure password</p>

        {status === "success" ? (
           <div style={{ textAlign: 'center' }}>
              <div style={{ background: 'rgba(16, 185, 129, 0.1)', border: '1px solid #10b981', color: '#34d399', padding: '1rem', borderRadius: '4px', marginBottom: '1.5rem', fontSize: '0.9rem', fontWeight: 'bold' }}>
                 Password successfully updated!<br/><br/>
                 <span style={{ fontSize: '0.8rem', fontWeight: 'normal', color: '#a7f3d0' }}>Your old credentials have been destroyed.</span>
              </div>
              <button onClick={() => router.push('/login')} className={styles.button} style={{ width: '100%' }}>
                 Login Now
              </button>
           </div>
        ) : (
           <form onSubmit={handleSubmit} className={styles.form}>
             {status === "error" && <div className={styles.error}>{message}</div>}

             <div className={styles.inputGroup}>
               <label htmlFor="password" className={styles.label}>New Master Password</label>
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

             <button type="submit" disabled={status === "loading"} className={styles.button}>
               {status === "loading" ? "Encrypting..." : "Finalize Reset"}
             </button>
           </form>
        )}
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className={styles.container}><div style={{ color: 'white' }}>Loading reset system...</div></div>}>
      <ResetPasswordForm />
    </Suspense>
  );
}

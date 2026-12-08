"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../login/page.module.css"; 

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("loading");

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const data = await res.json();

      if (res.ok) {
         setStatus("success");
         setMessage(data.message);
      } else {
         setStatus("error");
         setMessage(data.error || "Failed to submit request.");
      }
    } catch (err) {
      setStatus("error");
      setMessage("An unexpected error occurred.");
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
        <h1 className={styles.title} style={{ marginTop: '1.5rem' }}>UTT-Smart</h1>
        <p className={styles.subtitle}>Secure Password Recovery</p>

        {status === "success" ? (
           <div style={{ background: 'rgba(16, 185, 129, 0.1)', border: '1px solid #10b981', color: '#34d399', padding: '1rem', borderRadius: '4px', textAlign: 'center', fontSize: '0.9rem', fontWeight: 'bold' }}>
              Reset link deployed!<br/><br/>
              <span style={{ fontSize: '0.8rem', fontWeight: 'normal', color: '#a7f3d0' }}>Please check your email inbox to securely alter your password.</span>
           </div>
        ) : (
           <form onSubmit={handleSubmit} className={styles.form}>
             {status === "error" && <div className={styles.error}>{message}</div>}

             <div className={styles.inputGroup}>
               <label htmlFor="email" className={styles.label}>Account Email Address</label>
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

             <button type="submit" disabled={status === "loading"} className={styles.button}>
               {status === "loading" ? "Scanning Database..." : "Send Reset Link"}
             </button>
           </form>
        )}
      </div>
    </div>
  );
}

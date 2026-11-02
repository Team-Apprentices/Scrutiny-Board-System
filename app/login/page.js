"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLogin(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError) throw signInError;
      router.replace("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err.message || "Unable to sign in. Check your email and password.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-shell">
      <div className="auth-card">
        <section className="auth-brand">
          <div>
            <div className="brand-lockup">
              <div className="brand-mark">SB</div>
              <div><div className="brand-title">Scrutiny Board</div><div className="brand-sub">Management System</div></div>
            </div>
            <h1>Pre-Examination<br />Paper Scrutiny</h1>
            <p>A centralized platform for examination paper submission, moderation, scrutiny and approval.</p>
          </div>
          <footer>Rajarata University of Sri Lanka<br />Department of Computing<br />Made by Appranties</footer>
        </section>
        <section className="auth-form">
          <div className="eyebrow">Secure access</div>
          <h2>Welcome back</h2>
          <p className="subcopy">Sign in to your scrutiny workspace.</p>
          <form onSubmit={handleLogin}>
            <div className="field"><label htmlFor="email">Email address</label><input id="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@university.edu" /></div>
            <div className="field"><label htmlFor="password">Password</label><input id="password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" /></div>
            {error && <div className="message error" role="alert">{error}</div>}
            <button className="btn" style={{ width: "100%", marginTop: 8 }} disabled={loading}>{loading ? "Signing in…" : "Sign in"}</button>
          </form>
          <div style={{ textAlign: "right", marginTop: 14 }}><Link className="tiny" style={{ color: "var(--blue)", fontWeight: 700 }} href="/reset-password">Forgot password?</Link></div>
          <div className="auth-footer">Authorized users only. Access is monitored.</div>
        </section>
      </div>
    </main>
  );
}

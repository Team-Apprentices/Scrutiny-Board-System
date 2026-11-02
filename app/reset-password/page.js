"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";

export default function ResetPasswordPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function requestReset(event) {
    event.preventDefault(); setLoading(true); setMessage("");
    const supabase = createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setLoading(false);
    if (error) setMessage(error.message);
    else { setSent(true); setMessage("Password recovery email sent. Open the link in that email, then return here to set a new password."); }
  }

  async function savePassword(event) {
    event.preventDefault(); setLoading(true); setMessage("");
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (error) setMessage(error.message);
    else setMessage("Password updated successfully. You can now sign in with your new password.");
  }

  return <main className="auth-shell"><div className="auth-card" style={{ minHeight: 0, maxWidth: 760, gridTemplateColumns: "1fr" }}><section className="auth-form"><div className="eyebrow">Account recovery</div><h2>Reset your password</h2><p className="subcopy">Request a recovery link or set a new password after opening the email link.</p>{!sent ? <form onSubmit={requestReset}><div className="field"><label>Email address</label><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div><button className="btn" disabled={loading}>{loading ? "Sending…" : "Send recovery email"}</button></form> : <form onSubmit={savePassword}><div className="message success">{message}</div><div className="field"><label>New password</label><input type="password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} /></div><button className="btn" disabled={loading}>{loading ? "Saving…" : "Update password"}</button></form>}{message && !sent && <div className="message error">{message}</div>}<p className="tiny" style={{ marginTop: 20 }}><Link href="/login">← Back to sign in</Link></p></section></div></main>;
}

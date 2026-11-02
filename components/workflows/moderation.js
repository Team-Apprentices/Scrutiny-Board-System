"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "../../lib/supabase/client";

export default function ModerationWorkspace() {
  const supabase = useMemo(() => createClient(), []);
  const [user, setUser] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [versions, setVersions] = useState({});
  const [form, setForm] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    const { data: auth } = await supabase.auth.getUser();
    const currentUser = auth?.user || null;
    setUser(currentUser);
    if (!currentUser) { setLoading(false); return; }
    const { data, error: queryError } = await supabase.from("paper_submissions").select("*").eq("assigned_moderator_id", currentUser.id).eq("status", "under_moderation").order("submitted_at", { ascending: true });
    if (queryError) setError(queryError.message);
    const list = data || [];
    setSubmissions(list);
    const versionMap = {};
    await Promise.all(list.map(async (submission) => {
      const { data: rows } = await supabase.from("paper_versions").select("version_id, version_number, uploaded_at, change_summary").eq("submission_id", submission.submission_id).order("version_number", { ascending: false }).limit(1);
      if (rows?.[0]) versionMap[submission.submission_id] = rows[0];
    }));
    setVersions(versionMap);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  async function saveReview(submission) {
    const entry = form[submission.submission_id] || {};
    const version = versions[submission.submission_id];
    if (!version) { setError("No paper version exists for this submission."); return; }
    if (!entry.recommendation) { setError("Choose a recommendation."); return; }
    setBusyId(submission.submission_id); setError(""); setNotice("");
    const { data: review, error: insertError } = await supabase.from("moderation_reviews").insert({
      version_id: version.version_id,
      moderator_id: user.id,
      recommendation: entry.recommendation,
      comments: entry.comments || null,
      marks_checked: Boolean(entry.marks_checked),
      syllabus_checked: Boolean(entry.syllabus_checked),
    }).select().single();
    if (insertError) { setError(insertError.message); setBusyId(""); return; }
    const { error: workflowError } = await supabase.rpc("complete_moderation_review", { p_review_id: review.review_id });
    if (workflowError) setError(`Review saved, but workflow status was not updated: ${workflowError.message}. Ask the administrator to apply the workflow SQL.`);
    else setNotice(`Review saved for “${submission.paper_title}”.`);
    await load(); setBusyId("");
  }

  async function openLatest(submissionId) {
    const version = versions[submissionId];
    if (!version) return;
    const { data: docs, error: docsError } = await supabase.from("documents").select("storage_path, original_filename").eq("version_id", version.version_id);
    if (docsError) { setError(docsError.message); return; }
    const question = (docs || []).find((doc) => doc.original_filename.toLowerCase().endsWith(".pdf"));
    if (!question) { setError("No PDF document was found."); return; }
    const { data, error: signedError } = await supabase.storage.from("exam-papers").createSignedUrl(question.storage_path, 120);
    if (signedError) setError(signedError.message); else window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  return <>
    <div className="page-heading"><div><div className="eyebrow">Quality review</div><h1>Moderation workspace</h1><p>Review papers assigned to you and record a recommendation for the Scrutiny Board.</p></div><span className="badge">{submissions.length} awaiting review</span></div>
    <div className="section-note">Moderators can review only submissions assigned to their account. Each review is stored as a permanent record against a specific paper version.</div>
    {error && <div className="message error">{error}</div>}{notice && <div className="message success">{notice}</div>}
    {loading ? <div className="panel loading">Loading assigned papers…</div> : submissions.length === 0 ? <div className="panel empty-state">No papers are currently assigned to you for moderation.</div> : submissions.map((submission) => {
      const entry = form[submission.submission_id] || {};
      return <section className="panel" key={submission.submission_id}>
        <div className="panel-head"><div><h2>{submission.paper_title}</h2><div className="tiny muted">Reference: {submission.paper_reference} · Submitted {submission.submitted_at ? new Date(submission.submitted_at).toLocaleString() : "—"}</div></div><span className="badge amber">Under moderation</span></div>
        <div className="toolbar"><span className="tiny muted">Latest version: {versions[submission.submission_id]?.version_number ?? "—"}</span><button className="btn btn-secondary btn-small" onClick={() => openLatest(submission.submission_id)}>Open question paper PDF</button></div>
        <div className="form-grid">
          <div className="field"><label>Recommendation</label><select value={entry.recommendation || ""} onChange={(e) => setForm({ ...form, [submission.submission_id]: { ...entry, recommendation: e.target.value } })}><option value="">Select recommendation</option><option value="recommended_for_scrutiny">Recommended for scrutiny</option><option value="correction_required">Correction required</option><option value="rejected">Rejected</option></select></div>
          <div className="field"><label>Moderator comments</label><textarea value={entry.comments || ""} onChange={(e) => setForm({ ...form, [submission.submission_id]: { ...entry, comments: e.target.value } })} placeholder="Explain your findings and required corrections…" /></div>
          <label className="tiny"><input type="checkbox" checked={Boolean(entry.syllabus_checked)} onChange={(e) => setForm({ ...form, [submission.submission_id]: { ...entry, syllabus_checked: e.target.checked } })} /> Syllabus and learning outcomes checked</label>
          <label className="tiny"><input type="checkbox" checked={Boolean(entry.marks_checked)} onChange={(e) => setForm({ ...form, [submission.submission_id]: { ...entry, marks_checked: e.target.checked } })} /> Marks allocation and total checked</label>
        </div>
        <div className="form-actions"><button className="btn" disabled={busyId === submission.submission_id} onClick={() => saveReview(submission)}>{busyId === submission.submission_id ? "Saving review…" : "Submit moderation review"}</button></div>
      </section>;
    })}
    <div className="footer-line">Moderation records are retained for audit · Made by Appranties</div>
  </>;
}

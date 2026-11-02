"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "../../lib/supabase/client";

function cleanFileName(name) {
  return name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120);
}

export default function PaperSubmissions() {
  const supabase = useMemo(() => createClient(), []);
  const [user, setUser] = useState(null);
  const [roles, setRoles] = useState([]);
  const [offerings, setOfferings] = useState([]);
  const [cycles, setCycles] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [moderators, setModerators] = useState([]);
  const [form, setForm] = useState({ offering_id: "", cycle_id: "", paper_title: "", paper_reference: "MAIN" });
  const [questionFile, setQuestionFile] = useState(null);
  const [schemeFile, setSchemeFile] = useState(null);
  const [assignments, setAssignments] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const roleCodes = roles.map((role) => role.role_code);
  const isExaminer = roleCodes.includes("examiner");
  const canAssign = roleCodes.includes("system_admin") || roleCodes.includes("examination_officer");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    const { data: auth } = await supabase.auth.getUser();
    const currentUser = auth?.user || null;
    setUser(currentUser);
    if (!currentUser) { setLoading(false); return; }
    const { data: roleAssignments } = await supabase.from("user_roles").select("role_id").eq("user_id", currentUser.id);
    const ids = (roleAssignments || []).map((item) => item.role_id);
    const { data: roleData } = ids.length ? await supabase.from("roles").select("role_code, role_name").in("role_id", ids) : { data: [] };
    setRoles(roleData || []);
    const [{ data: offeringData }, { data: cycleData }, { data: submissionData }] = await Promise.all([
      supabase.from("course_offerings").select("offering_id, academic_year, semester, course_id").order("academic_year", { ascending: false }).limit(300),
      supabase.from("exam_cycles").select("cycle_id, cycle_name, status").order("created_at", { ascending: false }).limit(100),
      supabase.from("paper_submissions").select("*").order("created_at", { ascending: false }).limit(100),
    ]);
    setOfferings(offeringData || []); setCycles(cycleData || []); setSubmissions(submissionData || []);
    if (canAssign || (roleData || []).some((item) => ["system_admin", "examination_officer"].includes(item.role_code))) {
      const [{ data: profileData }, { data: allRoleAssignments }, { data: allRoles }] = await Promise.all([
        supabase.from("profiles").select("user_id, full_name").limit(500),
        supabase.from("user_roles").select("user_id, role_id").limit(1000),
        supabase.from("roles").select("role_id, role_code"),
      ]);
      const moderatorRoleIds = (allRoles || []).filter((item) => item.role_code === "moderator").map((item) => item.role_id);
      const moderatorIds = (allRoleAssignments || []).filter((item) => moderatorRoleIds.includes(item.role_id)).map((item) => item.user_id);
      setModerators((profileData || []).filter((profile) => moderatorIds.includes(profile.user_id)));
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  async function submitPaper(event) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    if (!user) { setError("Please sign in again."); setBusy(false); return; }
    if (!questionFile || questionFile.type !== "application/pdf") { setError("Select the question paper as a PDF file."); setBusy(false); return; }
    if (schemeFile && schemeFile.type !== "application/pdf") { setError("The marking scheme must also be a PDF file."); setBusy(false); return; }
    if (questionFile.size > 20 * 1024 * 1024 || (schemeFile && schemeFile.size > 20 * 1024 * 1024)) { setError("Each PDF must be 20 MB or smaller."); setBusy(false); return; }

    const { data: submission, error: submissionError } = await supabase.from("paper_submissions").insert({
      offering_id: form.offering_id,
      cycle_id: form.cycle_id,
      examiner_id: user.id,
      paper_reference: form.paper_reference.trim() || "MAIN",
      paper_title: form.paper_title.trim(),
      status: "draft",
    }).select().single();
    if (submissionError) { setError(submissionError.message); setBusy(false); return; }

    const { data: version, error: versionError } = await supabase.from("paper_versions").insert({
      submission_id: submission.submission_id,
      version_number: 1,
      uploaded_by: user.id,
      change_summary: "Initial submission",
    }).select().single();
    if (versionError) { setError(`Draft ${submission.submission_id.slice(0, 8)} was created, but version creation failed: ${versionError.message}`); setBusy(false); await load(); return; }

    const files = [{ file: questionFile, type: "question_paper" }, ...(schemeFile ? [{ file: schemeFile, type: "marking_scheme" }] : [])];
    for (const item of files) {
      const path = `${version.version_id}/${Date.now()}-${cleanFileName(item.file.name)}`;
      const { error: uploadError } = await supabase.storage.from("exam-papers").upload(path, item.file, { contentType: "application/pdf", upsert: false });
      if (uploadError) { setError(`Draft created, but PDF upload failed: ${uploadError.message}. Check that Script 08 storage policies and the exam-papers bucket are installed.`); setBusy(false); await load(); return; }
      const { error: metadataError } = await supabase.from("documents").insert({
        version_id: version.version_id,
        document_type: item.type,
        bucket_name: "exam-papers",
        storage_path: path,
        original_filename: item.file.name,
        mime_type: item.file.type,
        file_size_bytes: item.file.size,
        uploaded_by: user.id,
      });
      if (metadataError) { setError(`PDF uploaded, but document metadata failed: ${metadataError.message}. Contact the administrator before submitting this draft.`); setBusy(false); await load(); return; }
    }

    const { error: workflowError } = await supabase.rpc("submit_paper", { p_submission_id: submission.submission_id });
    if (workflowError) setError(`Files uploaded and draft saved, but submission could not be finalized: ${workflowError.message}. Apply supabase/workflow_functions.sql and try again.`);
    else {
      setNotice("Question paper submitted successfully. It is now awaiting moderator assignment.");
      setForm({ offering_id: "", cycle_id: "", paper_title: "", paper_reference: "MAIN" });
      setQuestionFile(null); setSchemeFile(null);
      event.target.reset();
    }
    await load(); setBusy(false);
  }

  async function assignModerator(submissionId) {
    const moderatorId = assignments[submissionId];
    if (!moderatorId) { setError("Select a moderator first."); return; }
    setError(""); setNotice("");
    const { error: rpcError } = await supabase.rpc("assign_moderator", { p_submission_id: submissionId, p_moderator_id: moderatorId });
    if (rpcError) setError(rpcError.message);
    else { setNotice("Moderator assigned. The paper is now under moderation."); await load(); }
  }

  async function uploadCorrection(submission, file) {
    if (!file) return;
    if (file.type !== "application/pdf" || file.size > 20 * 1024 * 1024) {
      setError("Choose a PDF file no larger than 20 MB."); return;
    }
    setBusy(true); setError(""); setNotice("");
    const { data: previous, error: versionQueryError } = await supabase
      .from("paper_versions").select("version_number")
      .eq("submission_id", submission.submission_id)
      .order("version_number", { ascending: false }).limit(1);
    if (versionQueryError) { setError(versionQueryError.message); setBusy(false); return; }
    const nextVersion = (previous?.[0]?.version_number || 0) + 1;
    const { data: version, error: versionError } = await supabase.from("paper_versions").insert({
      submission_id: submission.submission_id,
      version_number: nextVersion,
      uploaded_by: user.id,
      change_summary: "Corrected paper submitted after scrutiny comments",
    }).select().single();
    if (versionError) { setError(versionError.message); setBusy(false); return; }
    const path = `${version.version_id}/${Date.now()}-${cleanFileName(file.name)}`;
    const { error: uploadError } = await supabase.storage.from("exam-papers").upload(path, file, { contentType: "application/pdf", upsert: false });
    if (uploadError) { setError(uploadError.message); setBusy(false); await load(); return; }
    const { error: metadataError } = await supabase.from("documents").insert({
      version_id: version.version_id, document_type: "question_paper", bucket_name: "exam-papers",
      storage_path: path, original_filename: file.name, mime_type: file.type,
      file_size_bytes: file.size, uploaded_by: user.id,
    });
    if (metadataError) { setError(metadataError.message); setBusy(false); await load(); return; }
    const { error: submitError } = await supabase.rpc("submit_paper", { p_submission_id: submission.submission_id });
    if (submitError) setError(submitError.message);
    else setNotice(`Corrected version ${nextVersion} submitted successfully.`);
    await load(); setBusy(false);
  }

  async function releasePaper(submissionId) {
    if (!window.confirm("Release this approved paper to the Examination Division?")) return;
    setError(""); setNotice("");
    const { error: releaseError } = await supabase.rpc("release_approved_paper", { p_submission_id: submissionId });
    if (releaseError) setError(releaseError.message);
    else { setNotice("Approved paper released successfully."); await load(); }
  }

  async function openDocument(submissionId) {
    const { data: versions } = await supabase.from("paper_versions").select("version_id").eq("submission_id", submissionId).order("version_number", { ascending: false }).limit(1);
    if (!versions?.length) { setError("No paper version found."); return; }
    const { data: docs } = await supabase.from("documents").select("storage_path, original_filename").eq("version_id", versions[0].version_id);
    if (!docs?.length) { setError("No documents found for the latest version."); return; }
    const doc = docs.find((item) => item.original_filename.toLowerCase().endsWith(".pdf")) || docs[0];
    const { data, error: signedError } = await supabase.storage.from("exam-papers").createSignedUrl(doc.storage_path, 120);
    if (signedError) setError(signedError.message);
    else window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  return <>
    <div className="page-heading"><div><div className="eyebrow">Examination workflow</div><h1>Paper submissions</h1><p>Upload question papers and supporting documents, then track moderation and scrutiny status.</p></div><span className="badge">{submissions.length} visible</span></div>
    {error && <div className="message error">{error}</div>}{notice && <div className="message success">{notice}</div>}
    {isExaminer && <section className="panel">
      <div className="panel-head"><h2>Submit a question paper</h2><span className="badge green">Examiner</span></div>
      <div className="section-note">Choose an open examination cycle. The question paper is required; the marking scheme is optional. Only PDF files up to 20 MB are accepted by this starter.</div>
      <form onSubmit={submitPaper}>
        <div className="form-grid">
          <div className="field"><label>Course offering *</label><select required value={form.offering_id} onChange={(e) => setForm({ ...form, offering_id: e.target.value })}><option value="">Select course offering</option>{offerings.map((item) => <option key={item.offering_id} value={item.offering_id}>{item.academic_year} · {item.semester} · {item.offering_id.slice(0, 8)}</option>)}</select></div>
          <div className="field"><label>Open examination cycle *</label><select required value={form.cycle_id} onChange={(e) => setForm({ ...form, cycle_id: e.target.value })}><option value="">Select open cycle</option>{cycles.filter((item) => item.status === "open").map((item) => <option key={item.cycle_id} value={item.cycle_id}>{item.cycle_name}</option>)}</select></div>
          <div className="field"><label>Paper title *</label><input required value={form.paper_title} onChange={(e) => setForm({ ...form, paper_title: e.target.value })} placeholder="e.g. Database Systems - Final Examination" /></div>
          <div className="field"><label>Paper reference</label><input value={form.paper_reference} onChange={(e) => setForm({ ...form, paper_reference: e.target.value })} placeholder="MAIN" /></div>
          <div className="field"><label>Question paper PDF *</label><input required type="file" accept="application/pdf,.pdf" onChange={(e) => setQuestionFile(e.target.files?.[0] || null)} /></div>
          <div className="field"><label>Marking scheme PDF (optional)</label><input type="file" accept="application/pdf,.pdf" onChange={(e) => setSchemeFile(e.target.files?.[0] || null)} /></div>
        </div>
        <div className="form-actions"><button className="btn" disabled={busy}>{busy ? "Uploading and submitting…" : "Upload & submit paper"}</button></div>
      </form>
    </section>}
    {canAssign && <div className="section-note" style={{ marginTop: 16 }}>As an administrator or examination officer, assign a moderator to a submitted paper. The selected moderator must already have the Moderator role.</div>}
    <section className="panel">
      <div className="panel-head"><h2>Submission register</h2><button className="btn btn-secondary btn-small" onClick={load}>Refresh</button></div>
      {loading ? <div className="loading">Loading submissions…</div> : submissions.length === 0 ? <div className="empty-state">No paper submissions are visible to your account yet.</div> : <div className="table-wrap"><table className="data-table"><thead><tr><th>Paper</th><th>Reference</th><th>Status</th><th>Submitted</th><th>Documents</th>{canAssign && <th>Assign moderator / release</th>}</tr></thead><tbody>{submissions.map((item) => <tr key={item.submission_id}><td><strong>{item.paper_title}</strong><div className="tiny muted">{item.submission_id.slice(0, 8)}…</div></td><td>{item.paper_reference}</td><td><span className={`badge ${["approved", "released"].includes(item.status) ? "green" : item.status === "rejected" ? "red" : "amber"}`}>{item.status.replaceAll("_", " ")}</span></td><td>{item.submitted_at ? new Date(item.submitted_at).toLocaleDateString() : "Draft"}</td><td><div style={{ display: "flex", gap: 6, alignItems: "center" }}><button className="btn btn-secondary btn-small" onClick={() => openDocument(item.submission_id)}>Open latest PDF</button>{item.status === "correction_required" && item.examiner_id === user?.id && <label className="btn btn-small" style={{ cursor: "pointer" }}>Upload correction<input type="file" accept="application/pdf,.pdf" style={{ display: "none" }} disabled={busy} onChange={(e) => uploadCorrection(item, e.target.files?.[0])} /></label>}</div></td>{canAssign && <td><div style={{ display: "flex", gap: 6 }}><select className="control" style={{ minWidth: 145, padding: 7 }} value={assignments[item.submission_id] || ""} onChange={(e) => setAssignments({ ...assignments, [item.submission_id]: e.target.value })}><option value="">Select moderator</option>{moderators.map((moderator) => <option key={moderator.user_id} value={moderator.user_id}>{moderator.full_name}</option>)}</select><button className="btn btn-small" disabled={item.status !== "submitted"} onClick={() => assignModerator(item.submission_id)}>Assign</button>{item.status === "approved" && <button className="btn btn-secondary btn-small" onClick={() => releasePaper(item.submission_id)}>Release</button>}</div></td>}</tr>)}</tbody></table></div>}
    </section>
    {!isExaminer && <div className="section-note">Your account does not have the Examiner role, so paper submission is unavailable. Your role determines the available actions; database policies enforce access.</div>}
    <div className="footer-line">Confidential examination material · Made by Appranties</div>
  </>;
}

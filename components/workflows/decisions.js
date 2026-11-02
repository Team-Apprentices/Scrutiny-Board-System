"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "../../lib/supabase/client";

export default function DecisionsWorkspace() {
  const supabase = useMemo(() => createClient(), []);
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    const { data, error: queryError } = await supabase.from("meeting_agenda_items").select("*").order("created_at", { ascending: false }).limit(200);
    if (queryError) { setError(queryError.message); setItems([]); setLoading(false); return; }
    const agenda = data || [];
    const [meetingsResult, submissionsResult] = await Promise.all([
      supabase.from("scrutiny_meetings").select("meeting_id, meeting_number, meeting_date, meeting_status"),
      supabase.from("paper_submissions").select("submission_id, paper_title, paper_reference, status"),
    ]);
    setItems(agenda.map((item) => ({
      ...item,
      meeting: (meetingsResult.data || []).find((meeting) => meeting.meeting_id === item.meeting_id),
      submission: (submissionsResult.data || []).find((submission) => submission.submission_id === item.submission_id),
    })));
    setLoading(false);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  async function recordDecision(item) {
    const entry = form[item.agenda_item_id] || {};
    if (!entry.decision_status) { setError("Choose a board decision."); return; }
    setBusyId(item.agenda_item_id); setError(""); setNotice("");
    const { error: rpcError } = await supabase.rpc("record_scrutiny_decision", {
      p_submission_id: item.submission_id,
      p_version_id: item.version_id,
      p_meeting_id: item.meeting_id,
      p_decision_status: entry.decision_status,
      p_comments: entry.comments || null,
    });
    if (rpcError) setError(rpcError.message);
    else { setNotice(`Decision recorded for ${item.submission?.paper_title || "the paper"}.`); await load(); }
    setBusyId("");
  }

  return <>
    <div className="page-heading"><div><div className="eyebrow">Board outcome</div><h1>Final scrutiny decisions</h1><p>Record decisions only for paper versions listed on a scrutiny meeting agenda.</p></div><span className="badge">{items.length} agenda items</span></div>
    <div className="section-note">The board secretary or chairperson must be an active member of the board assigned to the meeting. The database checks the meeting agenda/version relationship before accepting a decision.</div>
    {error && <div className="message error">{error}</div>}{notice && <div className="message success">{notice}</div>}
    {loading ? <div className="panel loading">Loading meeting agenda…</div> : items.length === 0 ? <div className="panel empty-state">No agenda papers are visible to your account.</div> : items.map((item) => {
      const entry = form[item.agenda_item_id] || {};
      return <section className="panel" key={item.agenda_item_id}>
        <div className="panel-head"><div><h2>{item.submission?.paper_title || "Paper submission"}</h2><div className="tiny muted">Meeting #{item.meeting?.meeting_number ?? "—"} · {item.meeting?.meeting_date || "Date not set"} · Agenda item {item.agenda_order}</div></div><span className={`badge ${item.submission?.status === "moderation_recommended" ? "green" : "amber"}`}>{(item.submission?.status || "unknown").replaceAll("_", " ")}</span></div>
        {item.submission && !["moderation_recommended", "under_scrutiny"].includes(item.submission.status) && <div className="tiny muted">This paper is not currently at the final scrutiny decision stage. The record is shown for reference.</div>}
        <div className="form-grid" style={{ marginTop: 15 }}>
          <div className="field"><label>Board decision</label><select value={entry.decision_status || ""} onChange={(e) => setForm({ ...form, [item.agenda_item_id]: { ...entry, decision_status: e.target.value } })}><option value="">Select decision</option><option value="approved">Approved</option><option value="correction_required">Correction required</option><option value="rejected">Rejected</option><option value="deferred">Deferred</option></select></div>
          <div className="field"><label>Decision comments</label><textarea value={entry.comments || ""} onChange={(e) => setForm({ ...form, [item.agenda_item_id]: { ...entry, comments: e.target.value } })} placeholder="Record the board's reasons, conditions or action points…" /></div>
        </div>
        <div className="form-actions"><button className="btn" disabled={busyId === item.agenda_item_id || !item.submission || !["moderation_recommended", "under_scrutiny"].includes(item.submission.status)} onClick={() => recordDecision(item)}>{busyId === item.agenda_item_id ? "Recording…" : "Record board decision"}</button></div>
      </section>;
    })}
    <div className="footer-line">Decisions are recorded against meeting agenda versions · Made by Appranties</div>
  </>;
}

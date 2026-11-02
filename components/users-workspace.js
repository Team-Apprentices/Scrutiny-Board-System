"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "../lib/supabase/client";

export default function UsersWorkspace() {
  const supabase = useMemo(() => createClient(), []);
  const [profiles, setProfiles] = useState([]);
  const [roles, setRoles] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [selectedUser, setSelectedUser] = useState("");
  const [selectedRole, setSelectedRole] = useState("");
  const [currentUserId, setCurrentUserId] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    const [{ data: auth }, { data: profileData, error: profileError }, { data: roleData, error: roleError }, { data: assignmentData, error: assignmentError }] = await Promise.all([
      supabase.auth.getUser(),
      supabase.from("profiles").select("user_id, full_name, staff_number, department_id, is_active, created_at").order("full_name").limit(300),
      supabase.from("roles").select("role_id, role_code, role_name").order("role_name"),
      supabase.from("user_roles").select("user_id, role_id").limit(1000),
    ]);
    setCurrentUserId(auth?.user?.id || "");
    if (profileError) setError(profileError.message);
    else setProfiles(profileData || []);
    if (roleError) setError(roleError.message);
    else setRoles(roleData || []);
    if (assignmentError) setError(assignmentError.message);
    else setAssignments(assignmentData || []);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  async function assignRole(event) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    if (!selectedUser || !selectedRole) { setError("Select a user and a role."); setBusy(false); return; }
    const { error: insertError } = await supabase.from("user_roles").insert({ user_id: selectedUser, role_id: Number(selectedRole) });
    if (insertError) setError(insertError.message);
    else { setNotice("Role assigned successfully."); setSelectedRole(""); await load(); }
    setBusy(false);
  }

  async function removeRole(userId, roleId) {
    if (userId === currentUserId) {
      setError("For safety, you cannot remove a role from your own account here.");
      return;
    }
    if (!window.confirm("Remove this role assignment?")) return;
    setError(""); setNotice("");
    const { error: deleteError } = await supabase.from("user_roles").delete().eq("user_id", userId).eq("role_id", roleId);
    if (deleteError) setError(deleteError.message);
    else { setNotice("Role assignment removed."); await load(); }
  }

  const rolesByUser = assignments.reduce((map, assignment) => {
    const role = roles.find((item) => item.role_id === assignment.role_id);
    if (!map[assignment.user_id]) map[assignment.user_id] = [];
    if (role) map[assignment.user_id].push({ ...role, role_id: assignment.role_id });
    return map;
  }, {});

  return <>
    <div className="page-heading"><div><div className="eyebrow">Administration</div><h1>Users & roles</h1><p>Review registered profiles and assign application roles. Create user accounts in Supabase Authentication first.</p></div><span className="badge">{profiles.length} profiles</span></div>
    <div className="section-note"><strong>New user process:</strong> create/invite the account in Supabase → Authentication → Users. The database trigger creates its profile automatically. Then assign one or more roles below. Never share passwords with other users.</div>
    {error && <div className="message error">{error}</div>}{notice && <div className="message success">{notice}</div>}
    <section className="panel">
      <div className="panel-head"><h2>Assign a role</h2><span className="tiny muted">Administrator only</span></div>
      <form onSubmit={assignRole} className="form-grid">
        <div className="field"><label>User profile</label><select required value={selectedUser} onChange={(e) => setSelectedUser(e.target.value)}><option value="">Select user</option>{profiles.map((profile) => <option key={profile.user_id} value={profile.user_id}>{profile.full_name}{profile.staff_number ? ` (${profile.staff_number})` : ""}</option>)}</select></div>
        <div className="field"><label>Role</label><select required value={selectedRole} onChange={(e) => setSelectedRole(e.target.value)}><option value="">Select role</option>{roles.map((role) => <option key={role.role_id} value={role.role_id}>{role.role_name}</option>)}</select></div>
        <div className="form-actions" style={{ gridColumn: "1 / -1" }}><button className="btn" disabled={busy}>{busy ? "Saving…" : "Assign role"}</button></div>
      </form>
    </section>
    <section className="panel">
      <div className="panel-head"><h2>Registered profiles</h2><button className="btn btn-secondary btn-small" onClick={load}>Refresh</button></div>
      {loading ? <div className="loading">Loading profiles…</div> : profiles.length === 0 ? <div className="empty-state">No profiles available.</div> : <div className="table-wrap"><table className="data-table"><thead><tr><th>Name</th><th>Staff number</th><th>Status</th><th>Assigned roles</th></tr></thead><tbody>{profiles.map((profile) => <tr key={profile.user_id}><td><strong>{profile.full_name}</strong><div className="tiny muted">{profile.user_id.slice(0, 8)}…</div></td><td>{profile.staff_number || "—"}</td><td><span className={`badge ${profile.is_active ? "green" : "red"}`}>{profile.is_active ? "Active" : "Inactive"}</span></td><td><div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{(rolesByUser[profile.user_id] || []).map((role) => <span className="badge" key={role.role_id}>{role.role_name}{profile.user_id !== currentUserId && <button title="Remove role" onClick={() => removeRole(profile.user_id, role.role_id)} style={{ border: 0, background: "transparent", color: "inherit", marginLeft: 5, padding: 0 }}>×</button>}</span>)}{!(rolesByUser[profile.user_id] || []).length && <span className="muted tiny">No role assigned</span>}</div></td></tr>)}</tbody></table></div>}
    </section>
    <div className="footer-line">Scrutiny Board Management System · Made by Appranties</div>
  </>;
}

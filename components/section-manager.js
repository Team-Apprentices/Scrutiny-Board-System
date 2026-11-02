"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "../lib/supabase/client";
import { moduleConfig } from "../lib/module-config";
import PaperSubmissions from "./workflows/paper-submissions";
import ModerationWorkspace from "./workflows/moderation";
import DecisionsWorkspace from "./workflows/decisions";
import UsersWorkspace from "./users-workspace";

function shortValue(value) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  const text = String(value);
  if (text.length > 46) return `${text.slice(0, 42)}…`;
  return text;
}

export default function SectionManager({ section }) {
  if (section === "paper-submissions") return <PaperSubmissions />;
  if (section === "moderation") return <ModerationWorkspace />;
  if (section === "decisions") return <DecisionsWorkspace />;
  if (section === "users") return <UsersWorkspace />;
  return <GenericModule section={section} />;
}

function GenericModule({ section }) {
  const config = moduleConfig[section];
  const supabase = useMemo(() => createClient(), []);
  const [rows, setRows] = useState([]);
  const [references, setReferences] = useState({});
  const [values, setValues] = useState({});
  const [user, setUser] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null);

  const load = useCallback(async () => {
    if (!config) return;
    setLoading(true); setError("");
    const { data: authData } = await supabase.auth.getUser();
    setUser(authData?.user || null);
    let query = supabase.from(config.table).select("*").limit(100);
    if (config.order) query = query.order(config.order, { ascending: false });
    const { data, error: queryError } = await query;
    if (queryError) setError(queryError.message);
    else setRows(data || []);

    const refs = [...new Set(config.fields.filter((field) => field.ref).map((field) => field.ref))];
    const referenceData = {};
    await Promise.all(refs.map(async (table) => {
      const field = config.fields.find((item) => item.ref === table);
      const selectColumns = [field.refKey, field.refLabel, field.secondaryLabel].filter(Boolean).join(",");
      const { data: options } = await supabase.from(table).select(selectColumns).limit(300);
      referenceData[table] = options || [];
    }));
    setReferences(referenceData);
    setLoading(false);
  }, [config, supabase]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!config) return;
    const initial = {};
    config.fields.forEach((field) => { initial[field.name] = field.defaultValue ?? ""; });
    setValues(initial);
  }, [config]);

  if (!config) return <div className="message error">Unknown module: {section}</div>;

  function updateField(name, value) { setValues((current) => ({ ...current, [name]: value })); }

  async function createRecord(event) {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    const payload = {};
    for (const field of config.fields) {
      const raw = values[field.name];
      if (field.required && (raw === "" || raw === null || raw === undefined)) {
        setError(`${field.label} is required.`); setSaving(false); return;
      }
      if (raw === "" || raw === null || raw === undefined) continue;
      payload[field.name] = field.type === "number" ? Number(raw) : raw;
    }
    Object.entries(config.autoFields || {}).forEach(([key, source]) => {
      if (source === "user" && user?.id) payload[key] = user.id;
    });
    let mutation;
    if (editing) {
      mutation = supabase.from(config.table).update(payload).eq(config.primaryKey, editing[config.primaryKey]);
      if (config.compositeKey) mutation = mutation.eq(config.compositeKey, editing[config.compositeKey]);
    } else {
      mutation = supabase.from(config.table).insert(payload);
    }
    const { error: mutationError } = await mutation;
    if (mutationError) setError(mutationError.message);
    else {
      setNotice(editing ? "Record updated successfully." : "Record created successfully.");
      const reset = {}; config.fields.forEach((field) => { reset[field.name] = field.defaultValue ?? ""; });
      setValues(reset); setEditing(null);
      await load();
    }
    setSaving(false);
  }

  function startEdit(row) {
    const next = {};
    config.fields.forEach((field) => { next[field.name] = row[field.name] ?? ""; });
    setValues(next); setEditing(row); setError(""); setNotice("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEdit() {
    const reset = {}; config.fields.forEach((field) => { reset[field.name] = field.defaultValue ?? ""; });
    setValues(reset); setEditing(null);
  }

  async function deleteRecord(row) {
    if (!config.deletable) return;
    if (!window.confirm("Delete this record? This may be blocked when other records depend on it.")) return;
    let query = supabase.from(config.table).delete().eq(config.primaryKey, row[config.primaryKey]);
    if (config.compositeKey) query = query.eq(config.compositeKey, row[config.compositeKey]);
    const { error: deleteError } = await query;
    if (deleteError) setError(deleteError.message);
    else { setNotice("Record deleted."); await load(); }
  }

  const visibleRows = rows.filter((row) => JSON.stringify(row).toLowerCase().includes(search.toLowerCase()));
  const titleMap = {
    departments: "Departments", courses: "Courses", "course-offerings": "Course offerings",
    "exam-cycles": "Examination cycles", "exam-timetables": "Examination timetable",
    "scrutiny-boards": "Scrutiny boards", "board-members": "Board members",
    "scrutiny-meetings": "Scrutiny meetings", "meeting-agenda": "Meeting agenda",
    "meeting-attendance": "Meeting attendance", "audit-logs": "Audit logs",
  };

  return (
    <>
      <div className="page-heading"><div><div className="eyebrow">Management module</div><h1>{titleMap[section] || config.title}</h1><p>{config.description}</p></div><span className="badge">{rows.length} loaded</span></div>
      {error && <div className="message error">{error}</div>}
      {notice && <div className="message success">{notice}</div>}
      {!config.readOnly && config.fields.length > 0 && <section className="panel">
        <div className="panel-head"><h2>{editing ? "Edit record" : "Add new record"}</h2><span className="tiny muted">Database validates permissions and relationships</span></div>
        <form onSubmit={createRecord}>
          <div className="form-grid">
            {config.fields.map((field) => <div className="field" key={field.name}>
              <label htmlFor={field.name}>{field.label}{field.required ? " *" : ""}</label>
              {field.ref ? <select id={field.name} required={field.required} value={values[field.name] ?? ""} onChange={(e) => updateField(field.name, e.target.value)}>
                <option value="">Select {field.label.toLowerCase()}</option>
                {(references[field.ref] || []).map((option) => <option key={option[field.refKey]} value={option[field.refKey]}>{String(option[field.refLabel] ?? "Record")}{field.secondaryLabel && option[field.secondaryLabel] ? ` — ${option[field.secondaryLabel]}` : ""}</option>)}
              </select> : field.type === "select" ? <select id={field.name} required={field.required} value={values[field.name] ?? ""} onChange={(e) => updateField(field.name, e.target.value)}><option value="">Select</option>{field.options.map((option) => <option key={option} value={option}>{option.replaceAll("_", " ")}</option>)}</select> : field.type === "textarea" ? <textarea id={field.name} required={field.required} value={values[field.name] ?? ""} onChange={(e) => updateField(field.name, e.target.value)} /> : <input id={field.name} type={field.type || "text"} required={field.required} placeholder={field.placeholder || ""} value={values[field.name] ?? ""} onChange={(e) => updateField(field.name, e.target.value)} />}
            </div>)}
          </div>
          <div className="form-actions">{editing && <button type="button" className="btn btn-secondary" onClick={cancelEdit}>Cancel</button>}<button className="btn" disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Create record"}</button></div>
        </form>
      </section>}
      <section className="panel">
        <div className="toolbar"><div><h2 style={{ margin: 0, fontSize: 15 }}>Records</h2><div className="tiny muted" style={{ marginTop: 4 }}>Showing up to 100 records permitted for your account.</div></div><input className="control search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search records…" /></div>
        {loading ? <div className="loading">Loading records…</div> : visibleRows.length === 0 ? <div className="empty-state">No records found. Add a record above or adjust your search.</div> : <div className="table-wrap"><table className="data-table"><thead><tr>{config.columns.map((column) => <th key={column}>{column.replaceAll("_", " ")}</th>)}{(config.fields.length > 0 || config.deletable) && <th>Action</th>}</tr></thead><tbody>{visibleRows.map((row, index) => <tr key={row[config.primaryKey] || `${index}`}>
          {config.columns.map((column) => <td key={column} title={String(row[column] ?? "")}>{column === "status" || column === "meeting_status" ? <span className={`badge ${["approved", "released", "completed", "open"].includes(row[column]) ? "green" : ["rejected", "cancelled"].includes(row[column]) ? "red" : "amber"}`}>{String(row[column] ?? "—").replaceAll("_", " ")}</span> : shortValue(row[column])}</td>)}
          {(config.fields.length > 0 || config.deletable) && <td><div className="table-actions">{config.fields.length > 0 && <button className="btn btn-secondary btn-small" onClick={() => startEdit(row)}>Edit</button>}{config.deletable && <button className="btn btn-danger btn-small" onClick={() => deleteRecord(row)}>Delete</button>}</div></td>}
        </tr>)}</tbody></table></div>}
      </section>
      <div className="footer-line">Scrutiny Board Management System · Made by Appranties</div>
    </>
  );
}

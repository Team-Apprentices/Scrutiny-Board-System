import Link from "next/link";
import { createClient } from "../../lib/supabase/server";

export const dynamic = "force-dynamic";

const cards = [
  { title: "Users & roles", desc: "Manage authorised system users and role assignments.", href: "/dashboard/users", symbol: "♙" },
  { title: "Academic setup", desc: "Maintain departments, courses and course offerings.", href: "/dashboard/departments", symbol: "▤" },
  { title: "Examination cycles", desc: "Open examination periods and schedules.", href: "/dashboard/exam-cycles", symbol: "◷" },
  { title: "Paper submissions", desc: "Submit question papers and monitor their progress.", href: "/dashboard/paper-submissions", symbol: "⇧" },
  { title: "Moderation", desc: "Review assigned papers and record recommendations.", href: "/dashboard/moderation", symbol: "✓" },
  { title: "Scrutiny meetings", desc: "Plan meetings, agendas, attendance and decisions.", href: "/dashboard/scrutiny-meetings", symbol: "◫" },
];

async function countRows(supabase, table) {
  const { count, error } = await supabase.from(table).select("*", { count: "exact", head: true });
  return error ? "—" : (count ?? 0);
}

export default async function DashboardPage() {
  const supabase = await createClient();
  const [departments, courses, cycles, submissions, meetings] = await Promise.all([
    countRows(supabase, "departments"),
    countRows(supabase, "courses"),
    countRows(supabase, "exam_cycles"),
    countRows(supabase, "paper_submissions"),
    countRows(supabase, "scrutiny_meetings"),
  ]);

  const stats = [
    ["Departments", departments, "Academic units"],
    ["Courses", courses, "Registered courses"],
    ["Exam cycles", cycles, "Examination periods"],
    ["Paper submissions", submissions, "Visible to your account"],
    ["Scrutiny meetings", meetings, "Scheduled and completed"],
  ];

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">System overview</div>
          <h1>Welcome to your workspace</h1>
          <p>Monitor pre-examination paper scrutiny from submission through final decision.</p>
        </div>
        <span className="badge green">Connected to Supabase</span>
      </div>

      <section className="grid-cards">
        {stats.map(([label, value, foot]) => (
          <div className="stat-card" key={label}>
            <div className="stat-label">{label}</div>
            <div className="stat-value">{value}</div>
            <div className="stat-foot">{foot}</div>
          </div>
        ))}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>System modules</h2>
          <span className="badge">Role-based access</span>
        </div>
        <div className="module-grid">
          {cards.map((card) => (
            <Link href={card.href} className="module-card" key={card.title}>
              <div className="module-symbol">{card.symbol}</div>
              <h3>{card.title}</h3>
              <p>{card.desc}</p>
              <span className="open-label">Open module →</span>
            </Link>
          ))}
        </div>
      </section>
      <div className="footer-line">Scrutiny Board Management System · Made by Appranties</div>
    </>
  );
}

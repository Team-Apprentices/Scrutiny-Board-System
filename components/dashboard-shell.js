"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "../lib/supabase/client";

const navigation = [
  { label: "Overview", href: "/dashboard", icon: "▦", roles: ["all"] },
  { label: "Users & roles", href: "/dashboard/users", icon: "♙", roles: ["system_admin"] },
  { label: "Departments", href: "/dashboard/departments", icon: "▤", roles: ["system_admin", "examination_officer", "department_head"] },
  { label: "Courses", href: "/dashboard/courses", icon: "▣", roles: ["system_admin", "examination_officer", "department_head"] },
  { label: "Course offerings", href: "/dashboard/course-offerings", icon: "▧", roles: ["system_admin", "examination_officer", "department_head"] },
  { label: "Exam cycles", href: "/dashboard/exam-cycles", icon: "◷", roles: ["system_admin", "examination_officer"] },
  { label: "Exam timetable", href: "/dashboard/exam-timetables", icon: "▦", roles: ["system_admin", "examination_officer"] },
  { label: "Paper submissions", href: "/dashboard/paper-submissions", icon: "⇧", roles: ["system_admin", "examination_officer", "examiner", "moderator", "board_secretary", "board_member"] },
  { label: "Moderation", href: "/dashboard/moderation", icon: "✓", roles: ["system_admin", "moderator"] },
  { label: "Scrutiny boards", href: "/dashboard/scrutiny-boards", icon: "♧", roles: ["system_admin", "examination_officer", "board_secretary", "board_member"] },
  { label: "Board members", href: "/dashboard/board-members", icon: "♙", roles: ["system_admin", "examination_officer", "board_secretary"] },
  { label: "Meetings", href: "/dashboard/scrutiny-meetings", icon: "◫", roles: ["system_admin", "examination_officer", "board_secretary", "board_member"] },
  { label: "Meeting agenda", href: "/dashboard/meeting-agenda", icon: "☷", roles: ["system_admin", "examination_officer", "board_secretary", "board_member"] },
  { label: "Attendance", href: "/dashboard/meeting-attendance", icon: "☑", roles: ["system_admin", "board_secretary", "board_member"] },
  { label: "Final decisions", href: "/dashboard/decisions", icon: "⚖", roles: ["system_admin", "board_secretary", "board_member"] },
  { label: "Audit logs", href: "/dashboard/audit-logs", icon: "◉", roles: ["system_admin"] },
];

export default function DashboardShell({ children, user, profile, roles }) {
  const pathname = usePathname();
  const router = useRouter();
  const roleCodes = roles.map((role) => role.role_code);
  const visible = navigation.filter((item) =>
    item.roles.includes("all") || item.roles.some((role) => roleCodes.includes(role))
  );

  async function signOut() {
    const supabase = createClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      window.alert(error.message);
      return;
    }
    router.replace("/login");
    router.refresh();
  }

  const initials = (profile?.full_name || user.email || "U")
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
  const currentTitle = navigation.find((item) => item.href === pathname)?.label || "Workspace";

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-lockup">
            <div className="brand-mark">SB</div>
            <div>
              <div className="brand-title">Scrutiny Board</div>
              <div className="brand-sub">Management System</div>
            </div>
          </div>
        </div>
        <div className="sidebar-label">Workspace</div>
        <nav className="nav-list">
          {visible.map((item) => {
            const active = item.href === "/dashboard"
              ? pathname === "/dashboard"
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link key={item.href} href={item.href} className={`nav-link ${active ? "active" : ""}`}>
                <span className="nav-icon">{item.icon}</span>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <strong>Rajarata University of Sri Lanka</strong><br />
          Department of Computing<br />
          Made by Appranties
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div>
            <div className="topbar-title">{currentTitle}</div>
            <div className="topbar-meta">Pre-Examination Paper Scrutiny Workspace</div>
          </div>
          <div className="user-chip">
            <div className="avatar">{initials || "U"}</div>
            <div>
              <div className="user-email">{profile?.full_name || user.email}</div>
              <div className="user-role">{roles.map((role) => role.role_name).join(" · ") || "No role assigned"}</div>
            </div>
            <button className="btn btn-secondary btn-small" onClick={signOut}>Sign out</button>
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}

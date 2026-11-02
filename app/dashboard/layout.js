import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import DashboardShell from "../../components/dashboard-shell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }) {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) redirect("/login");

  const [{ data: profile }, { data: assignments }] = await Promise.all([
    supabase.from("profiles").select("full_name, staff_number, department_id").eq("user_id", user.id).maybeSingle(),
    supabase.from("user_roles").select("role_id").eq("user_id", user.id),
  ]);

  const roleIds = (assignments || []).map((item) => item.role_id);
  let roles = [];
  if (roleIds.length) {
    const { data } = await supabase.from("roles").select("role_id, role_code, role_name").in("role_id", roleIds);
    roles = data || [];
  }

  return <DashboardShell user={user} profile={profile} roles={roles}>{children}</DashboardShell>;
}

import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { IdleTimeout } from "@/components/layout/idle-timeout";
import { can, getCurrentUser } from "@/lib/auth";
import { NAV_SECTIONS } from "@/lib/nav";
import { createClient } from "@/lib/supabase/server";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUser();
  const supabase = await createClient();

  const [{ count: unread }, { data: timeout }] = await Promise.all([
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("is_read", false),
    supabase.from("app_settings").select("value").eq("key", "session_timeout_min").maybeSingle(),
  ]);

  const sections = NAV_SECTIONS.map((s) => ({
    ...s,
    items: s.items.filter((i) => (i.adminOnly ? user.isAdmin : i.module ? can(user, i.module) : true)),
  })).filter((s) => s.items.length > 0);

  return (
    <div className="min-h-screen">
      <Sidebar sections={sections} />
      <div className="lg:pl-60">
        <Topbar user={user} unread={unread ?? 0} />
        <main className="mx-auto max-w-[1400px] p-4 md:p-6">{children}</main>
      </div>
      <IdleTimeout minutes={Number(timeout?.value ?? 30)} />
    </div>
  );
}

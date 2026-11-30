import Link from "next/link";
import clsx from "clsx";
import { PageHeader, StatTile, StatusPill } from "@/components/ui";
import { can, getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { OPEN_STATUSES, STATUS_TONE, statusLabel, type LeadStatus } from "@/lib/leads";
import { formatDate, formatINRShort, formatMobile, todayIST } from "@/lib/format";

export default async function DashboardPage() {
  const user = await getCurrentUser();
  const supabase = await createClient();
  const today = todayIST();
  const monthStart = `${today.slice(0, 7)}-01T00:00:00+05:30`;

  const leadCount = () => supabase.from("leads").select("id", { count: "exact", head: true }).eq("is_deleted", false);
  const showLeads = can(user, "leads");
  const showProjects = can(user, "projects");
  const showMoney = can(user, "payments");

  const [newLeads, wonLeads, overdue, followups, projects, receivables] = await Promise.all([
    showLeads ? leadCount().gte("created_at", monthStart) : null,
    showLeads ? leadCount().eq("status", "won").gte("updated_at", monthStart) : null,
    showLeads ? leadCount().in("status", OPEN_STATUSES).lt("follow_up_date", today) : null,
    showLeads
      ? supabase
          .from("leads")
          .select("id, customer_name, mobile, city, status, follow_up_date")
          .eq("is_deleted", false)
          .eq("assigned_to", user.id)
          .in("status", OPEN_STATUSES)
          .lte("follow_up_date", today)
          .order("follow_up_date")
          .limit(10)
      : null,
    showProjects ? supabase.from("projects").select("status").eq("is_deleted", false) : null,
    showMoney ? supabase.from("instalments_v").select("payer, balance, status") : null,
  ]);

  const conv = newLeads?.count ? Math.round(((wonLeads?.count ?? 0) / newLeads.count) * 100) : 0;
  const projectRows = (projects?.data ?? []) as { status: string }[];
  const active = projectRows.filter((p) => p.status === "in_progress" || p.status === "not_started").length;
  const inst = (receivables?.data ?? []) as { payer: string; balance: number; status: string }[];
  const due = (payer: string) =>
    inst.filter((i) => i.payer === payer && i.status !== "not_due" && i.status !== "paid").reduce((s, i) => s + Number(i.balance), 0);
  const overdueAmt = inst.filter((i) => i.status === "overdue").reduce((s, i) => s + Number(i.balance), 0);

  const hour = Number(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false }).format(new Date()));
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <>
      <PageHeader title={`${greet}, ${user.fullName.split(" ")[0]}`} subtitle={formatDate(today)} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {showLeads && (
          <>
            <StatTile label="Leads this month" value={newLeads?.count ?? 0} hint={`${conv}% converted`} href="/leads?view=list" />
            <StatTile
              label="Overdue follow-ups"
              value={overdue?.count ?? 0}
              tone={(overdue?.count ?? 0) > 0 ? "red" : "green"}
              hint={(overdue?.count ?? 0) > 0 ? "Call today" : "All on time"}
              href="/leads?overdue=1&view=list"
            />
          </>
        )}
        {showProjects && <StatTile label="Active projects" value={active} hint={`${projectRows.length} total`} href="/projects" />}
        {showMoney && (
          <StatTile
            label="Receivables (customer + bank)"
            value={formatINRShort(due("customer") + due("bank"))}
            tone={overdueAmt > 0 ? "red" : undefined}
            hint={overdueAmt > 0 ? `${formatINRShort(overdueAmt)} overdue` : "Customer and bank dues"}
            href="/payments"
          />
        )}
      </div>

      {showLeads && (
        <section className="card mt-5">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <h2 className="text-[14px] font-semibold text-ink">My follow-ups due today</h2>
            <Link href="/leads?view=list&status=open" className="text-[12px] text-primary hover:underline">
              All open leads
            </Link>
          </div>
          {(followups?.data ?? []).length === 0 ? (
            <p className="px-5 py-6 text-[13px] text-subtle">Nothing due. 🎉</p>
          ) : (
            <ul className="divide-y divide-line">
              {followups!.data!.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-[13px]">
                  <Link href={`/leads/${l.id}`} className="font-semibold text-primary hover:underline">
                    {l.customer_name}
                  </Link>
                  <span className="tabular text-subtle">{formatMobile(l.mobile)}</span>
                  <span className="text-subtle">{l.city}</span>
                  <StatusPill tone={STATUS_TONE[l.status as LeadStatus]}>{statusLabel(l.status as LeadStatus)}</StatusPill>
                  <span className={clsx("tabular ml-auto", l.follow_up_date! < today ? "font-semibold text-danger" : "text-ink")}>
                    {formatDate(l.follow_up_date)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="card mt-5 p-5 text-[13px] text-subtle">
        More dashboard tiles (kW sold, collections, payables, pending deliveries, WCR / SO / net metering, stuck subsidies
        and loans) appear as each module is built.
      </section>
    </>
  );
}

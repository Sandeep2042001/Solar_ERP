import type { Metadata } from "next";
import Link from "next/link";
import clsx from "clsx";
import { Download, KanbanSquare, List, Plus, Upload } from "lucide-react";
import { ButtonLink, EmptyState, PageHeader, StatTile, StatusPill } from "@/components/ui";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getLeadMasters } from "@/lib/masters";
import { leadsQuery, readFilters, type LeadListRow } from "@/lib/leads-query";
import { OPEN_STATUSES, STATUS_TONE, statusLabel } from "@/lib/leads";
import { formatDate, formatDateTime, formatINR, formatMobile, todayIST } from "@/lib/format";
import { LeadFiltersBar } from "./filters";
import { LeadBoard } from "./board";
import { getTemplate } from "@/lib/wa";

export const metadata: Metadata = { title: "Leads" };

const PAGE_SIZE = 50;

export default async function LeadsPage({ searchParams }: PageProps<"/leads">) {
  const user = await requirePermission("leads");
  const sp = await searchParams;
  const filters = readFilters(sp);
  const view = sp.view === "list" ? "list" : "board";
  const page = Math.max(1, Number(sp.page ?? 1) || 1);

  const supabase = await createClient();
  const today = todayIST();
  const monthStart = `${today.slice(0, 7)}-01T00:00:00+05:30`;

  const base = () => supabase.from("leads").select("id", { count: "exact", head: true }).eq("is_deleted", false);
  const [masters, openC, newC, overdueC, wonC] = await Promise.all([
    getLeadMasters(),
    base().in("status", OPEN_STATUSES),
    base().gte("created_at", monthStart),
    base().in("status", OPEN_STATUSES).lt("follow_up_date", today),
    base().eq("status", "won").gte("updated_at", monthStart),
  ]);
  const conversion = newC.count ? Math.round(((wonC.count ?? 0) / newC.count) * 100) : 0;

  let rows: LeadListRow[] = [];
  let total = 0;
  if (view === "board") {
    const { data } = await leadsQuery(supabase, filters).order("follow_up_date", { ascending: true }).limit(600);
    rows = (data ?? []) as unknown as LeadListRow[];
  } else {
    const { data, count } = await leadsQuery(supabase, filters, { count: true })
      .order("created_at", { ascending: false })
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
    rows = (data ?? []) as unknown as LeadListRow[];
    total = count ?? 0;
  }

  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    Object.entries({ ...filters, view, ...patch }).forEach(([k, v]) => v && p.set(k, v));
    return `/leads?${p.toString()}`;
  };
  const exportQs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][]).toString();

  return (
    <>
      <PageHeader
        title="Leads"
        subtitle="Every enquiry, its follow-up and next step."
        actions={
          <>
            {can(user, "leads", "create") && (
              <ButtonLink href="/leads/import" variant="secondary" size="sm">
                <Upload size={14} /> Import CSV
              </ButtonLink>
            )}
            <a href={`/leads/export?${exportQs}`} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-[12px] font-medium text-ink hover:bg-muted">
              <Download size={14} /> Export CSV
            </a>
            {can(user, "leads", "create") && (
              <ButtonLink href="/leads/new" size="sm">
                <Plus size={14} /> New lead
              </ButtonLink>
            )}
          </>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Open leads" value={openC.count ?? 0} href="/leads?status=open&view=list" />
        <StatTile label="New this month" value={newC.count ?? 0} hint={`${conversion}% converted`} />
        <StatTile
          label="Overdue follow-ups"
          value={overdueC.count ?? 0}
          tone={(overdueC.count ?? 0) > 0 ? "red" : "green"}
          hint={(overdueC.count ?? 0) > 0 ? "Needs a call today" : "All on time"}
          href="/leads?overdue=1&view=list"
        />
        <StatTile label="Won this month" value={wonC.count ?? 0} tone="green" hint="Via accepted quotes" />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <LeadFiltersBar masters={masters} />
        <div className="ml-auto flex rounded-md border border-line bg-surface p-0.5">
          <Link
            href={qs({ view: "board", page: undefined })}
            className={clsx("flex items-center gap-1 rounded px-2.5 py-1 text-[12px]", view === "board" ? "bg-primary text-white" : "text-subtle")}
          >
            <KanbanSquare size={14} /> Board
          </Link>
          <Link
            href={qs({ view: "list", page: undefined })}
            className={clsx("flex items-center gap-1 rounded px-2.5 py-1 text-[12px]", view === "list" ? "bg-primary text-white" : "text-subtle")}
          >
            <List size={14} /> List
          </Link>
        </div>
      </div>

      {view === "board" ? (
        <LeadBoard
          leads={rows.map((r) => ({
            id: r.id,
            name: r.customer_name,
            mobile: r.mobile,
            city: [r.city, masters.states.find((x) => x.value === r.state_code)?.label].filter(Boolean).join(", "),
            status: r.status,
            followUp: r.follow_up_date,
            bill: r.monthly_bill,
            assignee: r.assignee?.full_name ?? "",
            createdAt: r.created_at,
          }))}
          today={today}
          canEdit={can(user, "leads", "edit")}
          isAdmin={user.isAdmin}
          waTemplate={await getTemplate("lead_followup")}
        />
      ) : rows.length === 0 ? (
        <EmptyState title="No leads match these filters">Try clearing the filters, or add a new lead.</EmptyState>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-[13px]">
            <thead className="border-b border-line bg-muted/60 text-[11px] uppercase tracking-wide text-subtle">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Customer</th>
                <th className="px-4 py-2.5 font-semibold">Mobile</th>
                <th className="px-4 py-2.5 font-semibold">Source</th>
                <th className="px-4 py-2.5 font-semibold">Status</th>
                <th className="px-4 py-2.5 font-semibold">Follow-up</th>
                <th className="px-4 py-2.5 text-right font-semibold">Monthly bill</th>
                <th className="px-4 py-2.5 font-semibold">Assigned to</th>
                <th className="px-4 py-2.5 font-semibold">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => {
                const overdue = OPEN_STATUSES.includes(r.status) && r.follow_up_date && r.follow_up_date < today;
                return (
                  <tr key={r.id} className="hover:bg-muted/40">
                    <td className="px-4 py-2.5">
                      <Link href={`/leads/${r.id}`} className="font-semibold text-primary hover:underline">
                        {r.customer_name}
                      </Link>
                      <div className="text-[12px] text-subtle">{[r.city, r.district !== r.city ? r.district : null, masters.states.find((x) => x.value === r.state_code)?.label].filter(Boolean).join(", ") || "—"}</div>
                    </td>
                    <td className="tabular px-4 py-2.5">{formatMobile(r.mobile)}</td>
                    <td className="px-4 py-2.5">{r.source?.name ?? "—"}</td>
                    <td className="px-4 py-2.5">
                      <StatusPill tone={STATUS_TONE[r.status]}>{statusLabel(r.status)}</StatusPill>
                    </td>
                    <td className={clsx("tabular px-4 py-2.5", overdue && "font-semibold text-danger")}>
                      {OPEN_STATUSES.includes(r.status) ? formatDate(r.follow_up_date) : "—"}
                    </td>
                    <td className="tabular px-4 py-2.5 text-right">{formatINR(r.monthly_bill)}</td>
                    <td className="px-4 py-2.5">{r.assignee?.full_name ?? "—"}</td>
                    <td className="tabular px-4 py-2.5 text-subtle">{formatDateTime(r.created_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-[12px] text-subtle">
            <span>
              Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total.toLocaleString("en-IN")}
            </span>
            <span className="flex gap-2">
              {page > 1 && (
                <Link href={qs({ page: String(page - 1) })} className="text-primary hover:underline">
                  ← Previous
                </Link>
              )}
              {page * PAGE_SIZE < total && (
                <Link href={qs({ page: String(page + 1) })} className="text-primary hover:underline">
                  Next →
                </Link>
              )}
            </span>
          </div>
        </div>
      )}
    </>
  );
}

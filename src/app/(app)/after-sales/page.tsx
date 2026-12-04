import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink, Mono, PageHeader, StatTile, StatusPill } from "@/components/ui";
import { SubmitButton, Tabs } from "@/components/ui/extra";
import { Alert, EmptyRow, Section, Table, Td } from "@/components/ui/table";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { usersWithRole } from "@/lib/masters";
import { formatDate, formatINR, todayIST } from "@/lib/format";
import { CLAIM_STATUS, ISSUE_TYPE, pill, TICKET_STATUS } from "@/lib/status";
import { createAmc, markVisit, updateClaim } from "./actions";

export const metadata: Metadata = { title: "After-sales" };

export default async function AfterSalesPage({ searchParams }: PageProps<"/after-sales">) {
  const user = await requirePermission("after_sales");
  const sp = await searchParams;
  const tab = typeof sp.tab === "string" ? sp.tab : "tickets";
  const f = (k: string) => (typeof sp[k] === "string" && sp[k] ? (sp[k] as string) : undefined);
  const supabase = await createClient();
  const today = todayIST();
  const canEdit = can(user, "after_sales", "edit") || can(user, "after_sales", "create");

  let tq = supabase
    .from("service_tickets")
    .select("id, ticket_no, issue_type, description, status, priority, reported_on, under_warranty, project:projects(project_code, customer:customers(name)), technician:profiles!service_tickets_technician_id_fkey(full_name)")
    .order("reported_on", { ascending: false })
    .limit(300);
  if (f("issue")) tq = tq.eq("issue_type", f("issue")!);
  if (f("status")) tq = tq.eq("status", f("status")!);
  if (f("tech")) tq = tq.eq("technician_id", f("tech")!);
  const [{ data: tickets }, { data: amcs }, { data: claims }, { data: projects }, techs] = await Promise.all([
    tq,
    supabase.from("amc_contracts").select("id, contract_no, start_date, end_date, visits_per_year, amount, status, project:projects(project_code, customer:customers(name)), amc_visits(id, planned_date, done_date, notes)").order("end_date"),
    supabase.from("warranty_claims").select("id, claim_no, claim_date, status, serial, brand_ref, notes, item:items(name, make), project:projects(project_code)").order("claim_date", { ascending: false }),
    supabase.from("projects").select("id, project_code, customer:customers(name)").in("status", ["commissioned", "closed", "in_progress"]).order("project_code"),
    usersWithRole("survey"),
  ]);
  type T = { id: string; ticket_no: string; issue_type: string; description: string; status: string; priority: string; reported_on: string; under_warranty: boolean | null; project: { project_code: string; customer: { name: string } }; technician: { full_name: string } | null };
  const T = (tickets ?? []) as unknown as T[];
  type A = { id: string; contract_no: string; start_date: string; end_date: string; visits_per_year: number; amount: number; status: string; project: { project_code: string; customer: { name: string } }; amc_visits: { id: string; planned_date: string; done_date: string | null; notes: string | null }[] };
  const A = (amcs ?? []) as unknown as A[];
  const nextVisits = A.flatMap((a) => a.amc_visits.filter((v) => !v.done_date).map((v) => ({ ...v, a }))).sort((x, y) => x.planned_date.localeCompare(y.planned_date));
  type C = { id: string; claim_no: string; claim_date: string; status: string; serial: string | null; brand_ref: string | null; notes: string | null; item: { name: string; make: string | null } | null; project: { project_code: string } };
  const C = (claims ?? []) as unknown as C[];
  const projOpts = ((projects ?? []) as unknown as { id: string; project_code: string; customer: { name: string } }[]);

  return (
    <>
      <PageHeader
        title="After-sales"
        subtitle="Service tickets, AMC contracts and warranty claims for installed systems."
        actions={canEdit && <ButtonLink href="/after-sales/new" size="sm">New ticket</ButtonLink>}
      />
      {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Open tickets" value={T.filter((t) => t.status === "open").length} tone="red" href="/after-sales?status=open" />
        <StatTile label="In progress" value={T.filter((t) => t.status === "in_progress").length} tone="amber" href="/after-sales?status=in_progress" />
        <StatTile label="Active AMCs" value={A.filter((a) => a.status === "active" && a.end_date >= today).length} href="/after-sales?tab=amc" />
        <StatTile label="AMC visits due (30 days)" value={nextVisits.filter((v) => v.planned_date <= new Date(Date.parse(today) + 30 * 86400000).toISOString().slice(0, 10)).length} tone="amber" href="/after-sales?tab=amc" />
      </div>
      <Tabs tabs={[{ key: "tickets", label: "Service tickets" }, { key: "amc", label: "AMC contracts" }, { key: "claims", label: "Warranty claims" }]} />

      {tab === "tickets" && (
        <>
          <form action="/after-sales" className="mb-3 flex flex-wrap gap-2">
            <select name="issue" defaultValue={f("issue") ?? ""} className="input h-8 w-auto py-0">
              <option value="">All issue types</option>
              {Object.entries(ISSUE_TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select name="status" defaultValue={f("status") ?? ""} className="input h-8 w-auto py-0">
              <option value="">All statuses</option>
              {Object.entries(TICKET_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <select name="tech" defaultValue={f("tech") ?? ""} className="input h-8 w-auto py-0">
              <option value="">All technicians</option>
              {techs.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <button className="h-8 rounded-md bg-primary px-3 text-[12px] font-medium text-white">Apply</button>
          </form>
          <Table head={["Ticket", "Project", "Issue", "Status", "Warranty", "Reported", "Technician"]} minWidth={960}>
            {T.length === 0 && <EmptyRow cols={7} text="No service tickets." />}
            {T.map((t) => (
              <tr key={t.id} className="hover:bg-muted/40">
                <Td><Link href={`/after-sales/${t.id}`} className="text-primary hover:underline"><Mono>{t.ticket_no}</Mono></Link>{t.priority === "high" && <span className="ml-1 text-[11px] font-semibold text-danger">HIGH</span>}</Td>
                <Td><Mono>{t.project?.project_code}</Mono><div className="text-[12px] text-subtle">{t.project?.customer?.name}</div></Td>
                <Td>{ISSUE_TYPE[t.issue_type]}<div className="max-w-xs truncate text-[12px] text-subtle">{t.description}</div></Td>
                <Td><StatusPill tone={pill(TICKET_STATUS, t.status).tone}>{pill(TICKET_STATUS, t.status).label}</StatusPill></Td>
                <Td>{t.under_warranty === null ? "—" : t.under_warranty ? <StatusPill tone="green">In warranty</StatusPill> : <StatusPill tone="gray">Out of warranty</StatusPill>}</Td>
                <Td className="tabular">{formatDate(t.reported_on)}</Td>
                <Td>{t.technician?.full_name ?? "Unassigned"}</Td>
              </tr>
            ))}
          </Table>
        </>
      )}

      {tab === "amc" && (
        <div className="space-y-5">
          {canEdit && (
            <Section title="New AMC contract">
              <form action={createAmc} className="grid gap-3 md:grid-cols-6">
                <div className="md:col-span-2">
                  <label className="label">Project *</label>
                  <select name="project_id" className="input" required>
                    <option value="">Select</option>
                    {projOpts.map((p) => <option key={p.id} value={p.id}>{p.project_code} · {p.customer?.name}</option>)}
                  </select>
                </div>
                <div><label className="label">Start</label><input type="date" name="start_date" defaultValue={today} className="input" required /></div>
                <div><label className="label">End</label><input type="date" name="end_date" defaultValue={`${Number(today.slice(0, 4)) + 1}${today.slice(4)}`} className="input" required /></div>
                <div><label className="label">Visits / year</label><input name="visits_per_year" defaultValue={2} className="input" /></div>
                <div><label className="label">Amount (₹)</label><input name="amount" className="input" /></div>
                <div className="md:col-span-5"><label className="label">Notes / scope</label><input name="notes" placeholder="Panel cleaning, inverter check, earthing test…" className="input" /></div>
                <div className="flex items-end"><SubmitButton>Create AMC</SubmitButton></div>
              </form>
            </Section>
          )}
          <Section title="Upcoming visits">
            <ul className="divide-y divide-line text-[13px]">
              {nextVisits.slice(0, 30).map((v) => (
                <li key={v.id} className="flex flex-wrap items-center gap-3 py-2">
                  <span className={`tabular ${v.planned_date < today ? "font-semibold text-danger" : ""}`}>{formatDate(v.planned_date)}</span>
                  <Mono>{v.a.contract_no}</Mono>
                  <span>{v.a.project?.project_code} · {v.a.project?.customer?.name}</span>
                  {canEdit && (
                    <form action={markVisit} className="ml-auto flex gap-1">
                      <input type="hidden" name="visit_id" value={v.id} />
                      <input name="notes" placeholder="Visit notes" className="input h-8 w-48 py-0" />
                      <SubmitButton variant="secondary">Mark done</SubmitButton>
                    </form>
                  )}
                </li>
              ))}
              {!nextVisits.length && <li className="py-2 text-subtle">No visits pending.</li>}
            </ul>
          </Section>
          <Table head={["AMC", "Project", "Period", "Visits", "Done", "Amount", "Status"]} minWidth={820}>
            {A.length === 0 && <EmptyRow cols={7} />}
            {A.map((a) => {
              const expired = a.end_date < today;
              return (
                <tr key={a.id}>
                  <Td><Mono>{a.contract_no}</Mono></Td>
                  <Td>{a.project?.project_code} · {a.project?.customer?.name}</Td>
                  <Td className="tabular">{formatDate(a.start_date)} – {formatDate(a.end_date)}</Td>
                  <Td right>{a.amc_visits.length}</Td>
                  <Td right>{a.amc_visits.filter((v) => v.done_date).length}</Td>
                  <Td right>{formatINR(a.amount)}</Td>
                  <Td><StatusPill tone={expired ? "red" : a.status === "active" ? "green" : "gray"}>{expired ? "Expired · renew" : a.status}</StatusPill></Td>
                </tr>
              );
            })}
          </Table>
        </div>
      )}

      {tab === "claims" && (
        <Table head={["Claim", "Date", "Project", "Item", "Serial", "Brand ref.", "Status", ""]} minWidth={1000}>
          {C.length === 0 && <EmptyRow cols={8} text="Warranty claims are raised from a service ticket." />}
          {C.map((c) => (
            <tr key={c.id}>
              <Td><Mono>{c.claim_no}</Mono></Td>
              <Td className="tabular">{formatDate(c.claim_date)}</Td>
              <Td><Mono>{c.project?.project_code}</Mono></Td>
              <Td>{c.item?.name}{c.item?.make ? ` · ${c.item.make}` : ""}</Td>
              <Td className="font-mono text-[12px]">{c.serial ?? "—"}</Td>
              <Td>{c.brand_ref ?? "—"}</Td>
              <Td><StatusPill tone={pill(CLAIM_STATUS, c.status).tone}>{pill(CLAIM_STATUS, c.status).label}</StatusPill></Td>
              <Td>
                {canEdit && (
                  <form action={updateClaim} className="flex gap-1">
                    <input type="hidden" name="id" value={c.id} />
                    <select name="status" defaultValue={c.status} className="input h-8 w-28 py-0">
                      {Object.entries(CLAIM_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                    </select>
                    <input name="brand_ref" defaultValue={c.brand_ref ?? ""} placeholder="RMA no." className="input h-8 w-24 py-0" />
                    <input type="hidden" name="notes" value={c.notes ?? ""} />
                    <SubmitButton variant="ghost">Save</SubmitButton>
                  </form>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}

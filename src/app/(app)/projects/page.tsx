import type { Metadata } from "next";
import Link from "next/link";
import clsx from "clsx";
import { LayoutGrid, List } from "lucide-react";
import { Mono, PageHeader, StatTile, StatusPill } from "@/components/ui";
import { EmptyRow, Table, Td } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR, formatNumber, todayIST } from "@/lib/format";
import { PAYMENT_MODE, pill, PROJECT_STATUS, SUBSIDY_STAGE } from "@/lib/status";

export const metadata: Metadata = { title: "Projects" };

type Row = {
  id: string;
  project_code: string;
  kwp: number;
  status: string;
  payment_mode: string;
  district: string | null;
  target_install_date: string | null;
  contract_value: number;
  customer: { name: string; city: string | null } | null;
  manager: { id: string; full_name: string } | null;
  project_milestones: { sequence: number; name: string; status: string; planned_date: string | null }[];
  subsidies: { stage: string } | { stage: string }[] | null;
};

export default async function ProjectsPage({ searchParams }: PageProps<"/projects">) {
  await requirePermission("projects");
  const sp = await searchParams;
  const s = (k: string) => (typeof sp[k] === "string" && sp[k] ? (sp[k] as string) : undefined);
  const view = s("view") === "table" ? "table" : "cards";
  const supabase = await createClient();
  let q = supabase
    .from("projects")
    .select("id, project_code, kwp, status, payment_mode, district, target_install_date, contract_value, customer:customers(name, city), manager:profiles!projects_manager_id_fkey(id, full_name), project_milestones(sequence, name, status, planned_date), subsidies(stage)")
    .eq("is_deleted", false)
    .order("created_at", { ascending: false })
    .limit(500);
  if (s("status")) q = q.eq("status", s("status")!);
  if (s("manager")) q = q.eq("manager_id", s("manager")!);
  if (s("q")) q = q.ilike("project_code", `%${s("q")}%`);
  const { data } = await q;
  const today = todayIST();
  let rows = ((data ?? []) as unknown as Row[]).map((r) => {
    const ms = [...r.project_milestones].sort((a, b) => a.sequence - b.sequence);
    const delayed = ms.some((m) => m.status !== "done" && m.planned_date && m.planned_date < today);
    const current = ms.find((m) => m.status !== "done");
    const sub = Array.isArray(r.subsidies) ? r.subsidies[0] : r.subsidies;
    return { ...r, delayed, current, done: ms.filter((m) => m.status === "done").length, total: ms.length, stage: sub?.stage };
  });
  if (s("delayed") === "1") rows = rows.filter((r) => r.delayed);
  if (s("stage")) rows = rows.filter((r) => r.current?.name === s("stage") || r.stage === s("stage"));
  const all = rows;
  const { data: managers } = await supabase.from("profiles").select("id, full_name").eq("is_active", true).order("full_name");

  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    Object.entries({ status: s("status"), manager: s("manager"), delayed: s("delayed"), view, ...patch }).forEach(([k, v]) => v && p.set(k, v));
    return `/projects?${p}`;
  };

  return (
    <>
      <PageHeader title="Projects" subtitle="Created automatically when a quotation is accepted." />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Active" value={all.filter((r) => ["not_started", "in_progress"].includes(r.status)).length} href="/projects?status=in_progress" />
        <StatTile label="Delayed" value={all.filter((r) => r.delayed && !["closed", "cancelled"].includes(r.status)).length} tone="red" hint="Past a planned date" href="/projects?delayed=1" />
        <StatTile label="Commissioned" value={all.filter((r) => r.status === "commissioned").length} tone="blue" hint="Waiting for DISCOM / dues" href="/projects?status=commissioned" />
        <StatTile label="Closed" value={all.filter((r) => r.status === "closed").length} tone="green" hint="Fully done" href="/projects?status=closed" />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <form action="/projects" className="flex flex-wrap gap-2">
          <input type="hidden" name="view" value={view} />
          <input name="q" defaultValue={s("q")} placeholder="Project ID" className="input h-8 w-36" />
          <select name="status" defaultValue={s("status") ?? ""} className="input h-8 w-auto py-0">
            <option value="">All statuses</option>
            {Object.entries(PROJECT_STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
          <select name="manager" defaultValue={s("manager") ?? ""} className="input h-8 w-auto py-0">
            <option value="">Any manager</option>
            {(managers ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.full_name}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1 text-[12px]">
            <input type="checkbox" name="delayed" value="1" defaultChecked={s("delayed") === "1"} /> Delayed only
          </label>
          <button className="h-8 rounded-md bg-primary px-3 text-[12px] font-medium text-white">Apply</button>
        </form>
        <div className="ml-auto flex rounded-md border border-line bg-surface p-0.5">
          <Link href={qs({ view: "cards" })} className={clsx("flex items-center gap-1 rounded px-2.5 py-1 text-[12px]", view === "cards" ? "bg-primary text-white" : "text-subtle")}>
            <LayoutGrid size={14} /> Cards
          </Link>
          <Link href={qs({ view: "table" })} className={clsx("flex items-center gap-1 rounded px-2.5 py-1 text-[12px]", view === "table" ? "bg-primary text-white" : "text-subtle")}>
            <List size={14} /> Table
          </Link>
        </div>
      </div>

      {view === "cards" ? (
        rows.length === 0 ? (
          <p className="card p-8 text-center text-subtle">No projects yet. Accept a quotation to create one.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((r) => {
              const p = pill(PROJECT_STATUS, r.status);
              const st = pill(SUBSIDY_STAGE, r.stage);
              return (
                <Link key={r.id} href={`/projects/${r.id}`} className={clsx("card block p-4 hover:shadow-md", r.delayed && !["closed", "cancelled"].includes(r.status) && "border-danger/50")}>
                  <div className="flex items-center justify-between gap-2">
                    <Mono className="text-primary">{r.project_code}</Mono>
                    <StatusPill tone={p.tone}>{p.label}</StatusPill>
                  </div>
                  <div className="mt-1 text-[14px] font-semibold text-ink">{r.customer?.name}</div>
                  <div className="text-[12px] text-subtle">
                    {formatNumber(r.kwp)} kWp · {PAYMENT_MODE[r.payment_mode]} · {r.customer?.city}
                  </div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full bg-solar" style={{ width: `${r.total ? (r.done / r.total) * 100 : 0}%` }} />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px]">
                    <span className={r.delayed ? "font-semibold text-danger" : "text-subtle"}>
                      {r.current ? `${r.delayed ? "Delayed · " : ""}${r.current.name}` : "All milestones done"}
                    </span>
                    <StatusPill tone={st.tone}>{st.label}</StatusPill>
                  </div>
                </Link>
              );
            })}
          </div>
        )
      ) : (
        <Table head={["Project ID", "Customer", "System", "Manager", "Stage", "DISCOM stage", "Target", "Value", "Status"]} minWidth={1000}>
          {rows.length === 0 && <EmptyRow cols={9} />}
          {rows.map((r) => {
            const p = pill(PROJECT_STATUS, r.status);
            const st = pill(SUBSIDY_STAGE, r.stage);
            return (
              <tr key={r.id} className={clsx("hover:bg-muted/40", r.delayed && !["closed", "cancelled"].includes(r.status) && "bg-danger/5")}>
                <Td>
                  <Link href={`/projects/${r.id}`} className="text-primary hover:underline">
                    <Mono>{r.project_code}</Mono>
                  </Link>
                </Td>
                <Td>{r.customer?.name}</Td>
                <Td>{formatNumber(r.kwp)} kWp</Td>
                <Td>{r.manager?.full_name ?? "—"}</Td>
                <Td className={r.delayed ? "font-semibold text-danger" : ""}>{r.current?.name ?? "Done"}</Td>
                <Td>
                  <StatusPill tone={st.tone}>{st.label}</StatusPill>
                </Td>
                <Td className="tabular">{formatDate(r.target_install_date)}</Td>
                <Td right>{formatINR(r.contract_value)}</Td>
                <Td>
                  <StatusPill tone={p.tone}>{p.label}</StatusPill>
                </Td>
              </tr>
            );
          })}
        </Table>
      )}
    </>
  );
}

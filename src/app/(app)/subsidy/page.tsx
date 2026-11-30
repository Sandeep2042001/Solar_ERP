import type { Metadata } from "next";
import Link from "next/link";
import { Mono, PageHeader, StatTile, StatusPill } from "@/components/ui";
import { EmptyRow, Table, Td } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getSetting } from "@/lib/masters";
import { formatDate, formatINR } from "@/lib/format";
import { nowMs } from "@/lib/format";
import { pill, SUBSIDY_STAGE } from "@/lib/status";

export const metadata: Metadata = { title: "Subsidy & DISCOM" };

type Row = {
  id: string; project_id: string; stage: string; stage_changed_at: string; expected_amount: number; credited_amount: number | null;
  application_no: string | null; wcr_date: string | null; so_date: string | null; net_meter_install_date: string | null;
  project: { project_code: string; status: string; commissioning_date: string | null; customer: { name: string; mobile: string } | null } | null;
};

export default async function SubsidyListPage({ searchParams }: PageProps<"/subsidy">) {
  await requirePermission("subsidy");
  const sp = await searchParams;
  const view = typeof sp.view === "string" ? sp.view : "all";
  const stuckOnly = sp.stuck === "1";
  const supabase = await createClient();
  const stuckDays = await getSetting("subsidy_stuck_days", 45);
  const { data } = await supabase
    .from("subsidies")
    .select("id, project_id, stage, stage_changed_at, expected_amount, credited_amount, application_no, wcr_date, so_date, net_meter_install_date, project:projects(project_code, status, commissioning_date, customer:customers(name, mobile))")
    .order("stage_changed_at");
  const now = nowMs();
  let rows = ((data ?? []) as unknown as Row[]).map((r) => {
    const days = Math.floor((now - new Date(r.stage_changed_at).getTime()) / 86400000);
    const stuck = !["credited", "not_applicable", "rejected", "net_metering_done"].includes(r.stage) && days > stuckDays;
    return { ...r, days, stuck };
  });
  const all = rows;
  if (stuckOnly) rows = rows.filter((r) => r.stuck);
  if (view === "pending_credit") rows = rows.filter((r) => r.stage === "net_metering_done");
  if (view === "wcr") rows = rows.filter((r) => r.project?.commissioning_date && ["registered", "feasibility_approved", "installation_uploaded"].includes(r.stage));
  if (view === "so") rows = rows.filter((r) => r.stage === "wcr_submitted");
  if (view === "nm") rows = rows.filter((r) => r.stage === "so_issued");

  const tab = (k: string, label: string, n: number) => (
    <Link key={k} href={`/subsidy?view=${k}${stuckOnly ? "&stuck=1" : ""}`} className={`rounded-full px-3 py-1 text-[12px] ${view === k ? "bg-primary text-white" : "bg-surface text-subtle ring-1 ring-line"}`}>
      {label} ({n})
    </Link>
  );

  return (
    <>
      <PageHeader title="Subsidy & DISCOM" subtitle="WCR → Service Order → net metering → credit to customer. All stages entered by the liaison team." />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Waiting for WCR" value={all.filter((r) => r.project?.commissioning_date && ["registered", "feasibility_approved", "installation_uploaded"].includes(r.stage)).length} tone="amber" hint="Commissioned" href="/subsidy?view=wcr" />
        <StatTile label="Waiting for SO / net metering" value={all.filter((r) => ["wcr_submitted", "so_issued"].includes(r.stage)).length} href="/subsidy?view=so" />
        <StatTile label="Stuck" value={all.filter((r) => r.stuck).length} tone="red" hint={`Over ${stuckDays} days in a stage`} href="/subsidy?stuck=1" />
        <StatTile label="Pending subsidy credit" value={all.filter((r) => r.stage === "net_metering_done").length} tone="amber" hint="Follow up with customer" href="/subsidy?view=pending_credit" />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {tab("all", "All", all.length)}
        {tab("wcr", "Waiting for WCR", all.filter((r) => r.project?.commissioning_date && ["registered", "feasibility_approved", "installation_uploaded"].includes(r.stage)).length)}
        {tab("so", "Waiting for SO", all.filter((r) => r.stage === "wcr_submitted").length)}
        {tab("nm", "Waiting for net metering", all.filter((r) => r.stage === "so_issued").length)}
        {tab("pending_credit", "Pending subsidy credit", all.filter((r) => r.stage === "net_metering_done").length)}
        <Link href={`/subsidy?view=${view}${stuckOnly ? "" : "&stuck=1"}`} className={`ml-auto rounded-full px-3 py-1 text-[12px] ${stuckOnly ? "bg-danger text-white" : "bg-surface text-danger ring-1 ring-danger/30"}`}>
          Show stuck only
        </Link>
      </div>
      <Table head={["Project", "Customer", "Stage", "Days in stage", "Application no.", "WCR", "SO", "Net metering", "Expected", "Credited"]} minWidth={1100}>
        {rows.length === 0 && <EmptyRow cols={10} />}
        {rows.map((r) => {
          const p = pill(SUBSIDY_STAGE, r.stage);
          return (
            <tr key={r.id} className={r.stuck ? "bg-danger/5" : "hover:bg-muted/40"}>
              <Td>
                <Link href={`/subsidy/${r.project_id}`} className="text-primary hover:underline">
                  <Mono>{r.project?.project_code}</Mono>
                </Link>
              </Td>
              <Td>{r.project?.customer?.name}</Td>
              <Td>
                <StatusPill tone={r.stuck ? "red" : p.tone}>{r.stuck ? `Stuck · ${p.label}` : p.label}</StatusPill>
              </Td>
              <Td right>{r.days}</Td>
              <Td>{r.application_no ?? "—"}</Td>
              <Td className="tabular">{formatDate(r.wcr_date)}</Td>
              <Td className="tabular">{formatDate(r.so_date)}</Td>
              <Td className="tabular">{formatDate(r.net_meter_install_date)}</Td>
              <Td right>{formatINR(r.expected_amount)}</Td>
              <Td right>{r.credited_amount ? formatINR(r.credited_amount) : "—"}</Td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}

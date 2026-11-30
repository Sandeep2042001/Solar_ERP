import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, StatTile, StatusPill } from "@/components/ui";
import { EmptyRow, Table, Td } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatNumber, todayIST } from "@/lib/format";
import { pill, SURVEY_STATUS } from "@/lib/status";

export const metadata: Metadata = { title: "Surveys" };

type Row = {
  id: string;
  scheduled_at: string;
  status: string;
  recommended_kwp: number | null;
  lead: { id: string; customer_name: string; address: string | null; city: string | null; mobile: string } | null;
  engineer: { full_name: string } | null;
};

export default async function SurveysPage({ searchParams }: PageProps<"/surveys">) {
  const user = await requirePermission("survey");
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : "open";
  const supabase = await createClient();

  let q = supabase
    .from("surveys")
    .select("id, scheduled_at, status, recommended_kwp, lead:leads(id, customer_name, address, city, mobile), engineer:profiles!surveys_engineer_id_fkey(full_name)")
    .eq("is_deleted", false)
    .order("scheduled_at", { ascending: status === "open" })
    .limit(300);
  if (status === "open") q = q.in("status", ["scheduled", "in_progress"]);
  else if (status !== "all") q = q.eq("status", status);
  const { data } = await q;
  const rows = (data ?? []) as unknown as Row[];

  const today = todayIST();
  const mine = user.permissions.survey?.scope === "assigned" && !user.isAdmin;
  const { data: counts } = await supabase.from("surveys").select("status, scheduled_at").eq("is_deleted", false);
  const c = counts ?? [];
  const todayCount = c.filter((s) => s.scheduled_at.slice(0, 10) === today && s.status !== "cancelled").length;

  const filters = [
    ["open", "Open"],
    ["completed", "Completed"],
    ["cancelled", "Cancelled"],
    ["all", "All"],
  ];

  return (
    <>
      <PageHeader title={mine ? "My surveys" : "Surveys"} subtitle="Schedule a survey from the lead page. Engineers fill it on the phone at site." />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Today" value={todayCount} />
        <StatTile label="Scheduled" value={c.filter((s) => s.status === "scheduled").length} />
        <StatTile label="In progress" value={c.filter((s) => s.status === "in_progress").length} tone="amber" hint="Being filled" />
        <StatTile label="Completed" value={c.filter((s) => s.status === "completed").length} tone="green" hint="Ready for BOM / quote" />
      </div>
      <div className="mb-3 flex gap-2">
        {filters.map(([k, label]) => (
          <Link
            key={k}
            href={`/surveys?status=${k}`}
            className={`rounded-full px-3 py-1 text-[12px] ${status === k ? "bg-primary text-white" : "bg-surface text-subtle ring-1 ring-line"}`}
          >
            {label}
          </Link>
        ))}
      </div>
      <Table head={["When", "Customer", "Site", "Engineer", "System", "Status"]} minWidth={760}>
        {rows.length === 0 && <EmptyRow cols={6} />}
        {rows.map((r) => {
          const p = pill(SURVEY_STATUS, r.status);
          const late = r.status === "scheduled" && r.scheduled_at.slice(0, 10) < today;
          return (
            <tr key={r.id} className="hover:bg-muted/40">
              <Td className={late ? "font-semibold text-danger" : ""}>{formatDateTime(r.scheduled_at)}</Td>
              <Td>
                <Link href={`/surveys/${r.id}`} className="font-semibold text-primary hover:underline">
                  {r.lead?.customer_name}
                </Link>
              </Td>
              <Td className="text-subtle">{[r.lead?.address, r.lead?.city].filter(Boolean).join(", ")}</Td>
              <Td>{r.engineer?.full_name}</Td>
              <Td>{r.recommended_kwp ? `${formatNumber(r.recommended_kwp)} kWp` : "—"}</Td>
              <Td>
                <StatusPill tone={p.tone}>{p.label}</StatusPill>
              </Td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}

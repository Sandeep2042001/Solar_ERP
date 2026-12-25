import type { Metadata } from "next";
import Link from "next/link";
import { Mono, PageHeader, StatTile, StatusPill } from "@/components/ui";
import { EmptyRow, Table, Td } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR, formatINRShort, formatNumber } from "@/lib/format";
import { pill, QUOTE_STATUS } from "@/lib/status";

export const metadata: Metadata = { title: "Quotations" };

const BANDS: Record<string, [number, number]> = { "up-3": [0, 3], "3-5": [3.01, 5], "5-10": [5.01, 10], "10-plus": [10.01, 100000] };

export default async function QuotationsPage({ searchParams }: PageProps<"/quotations">) {
  await requirePermission("quotation");
  const sp = await searchParams;
  const s = (k: string) => (typeof sp[k] === "string" && sp[k] ? (sp[k] as string) : undefined);
  const supabase = await createClient();
  await supabase.rpc("expire_quotations");

  let q = supabase
    .from("quotations")
    .select("id, quote_no, version, quote_date, valid_until, kwp, grand_total, net_customer_cost, status, lead:leads(id, customer_name, city), salesperson:profiles!quotations_salesperson_id_fkey(id, full_name)")
    .eq("is_deleted", false)
    .order("created_at", { ascending: false })
    .limit(300);
  if (s("status")) q = q.eq("status", s("status")!);
  else q = q.neq("status", "revised");
  if (s("lead")) q = q.eq("lead_id", s("lead")!);
  if (s("sales")) q = q.eq("salesperson_id", s("sales")!);
  if (s("band") && BANDS[s("band")!]) q = q.gte("kwp", BANDS[s("band")!][0]).lte("kwp", BANDS[s("band")!][1]);
  if (s("from")) q = q.gte("quote_date", s("from")!);
  if (s("to")) q = q.lte("quote_date", s("to")!);
  const { data } = await q;
  type Row = {
    id: string; quote_no: string; version: number; quote_date: string; valid_until: string; kwp: number; grand_total: number;
    net_customer_cost: number; status: string; lead: { id: string; customer_name: string; city: string | null } | null;
    salesperson: { id: string; full_name: string } | null;
  };
  const rows = (data ?? []) as unknown as Row[];
  const { data: sales } = await supabase.from("profiles").select("id, full_name").eq("is_active", true).order("full_name");
  const open = rows.filter((r) => ["sent", "negotiation", "pending_approval"].includes(r.status));

  return (
    <>
      <PageHeader title="Quotations" subtitle="Create a quotation from a lead with an approved BOM." />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Open (sent)" value={open.length} hint={formatINRShort(open.reduce((a, r) => a + Number(r.grand_total), 0))} />
        <StatTile label="Pending approval" value={rows.filter((r) => r.status === "pending_approval").length} tone="amber" hint="Discount over limit" href="/quotations?status=pending_approval" />
        <StatTile label="Accepted" value={rows.filter((r) => r.status === "accepted").length} tone="green" hint="Converted to projects" href="/quotations?status=accepted" />
        <StatTile label="Drafts" value={rows.filter((r) => r.status === "draft").length} href="/quotations?status=draft" />
      </div>
      <form action="/quotations" className="mb-4 flex flex-wrap gap-2">
        <select name="status" defaultValue={s("status") ?? ""} className="input h-8 w-auto py-0">
          <option value="">All statuses</option>
          {Object.entries(QUOTE_STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
        <select name="band" defaultValue={s("band") ?? ""} className="input h-8 w-auto py-0">
          <option value="">Any size</option>
          <option value="up-3">Up to 3 kW</option>
          <option value="3-5">3–5 kW</option>
          <option value="5-10">5–10 kW</option>
          <option value="10-plus">Above 10 kW</option>
        </select>
        <select name="sales" defaultValue={s("sales") ?? ""} className="input h-8 w-auto py-0">
          <option value="">Any salesperson</option>
          {(sales ?? []).map((u) => (
            <option key={u.id} value={u.id}>
              {u.full_name}
            </option>
          ))}
        </select>
        <input type="date" name="from" defaultValue={s("from")} className="input h-8 w-auto py-0" />
        <input type="date" name="to" defaultValue={s("to")} className="input h-8 w-auto py-0" />
        <button className="h-8 rounded-md bg-primary px-3 text-[12px] font-medium text-white">Apply</button>
      </form>
      <Table head={["Quote", "Customer", "Date", "Size", "Grand total", "Net cost", "Salesperson", "Valid till", "Status"]} minWidth={980}>
        {rows.length === 0 && <EmptyRow cols={9} />}
        {rows.map((r) => {
          const p = pill(QUOTE_STATUS, r.status);
          return (
            <tr key={r.id} className="hover:bg-muted/40">
              <Td>
                <Link href={`/quotations/${r.id}`} className="text-primary hover:underline">
                  <Mono>
                    {r.quote_no}-R{r.version}
                  </Mono>
                </Link>
              </Td>
              <Td>{r.lead?.customer_name}</Td>
              <Td className="tabular">{formatDate(r.quote_date)}</Td>
              <Td right>{formatNumber(r.kwp)} kW</Td>
              <Td right>{formatINR(r.grand_total)}</Td>
              <Td right>{formatINR(r.net_customer_cost)}</Td>
              <Td>{r.salesperson?.full_name}</Td>
              <Td className="tabular">{formatDate(r.valid_until)}</Td>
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

import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink, Mono, PageHeader, StatTile, StatusPill } from "@/components/ui";
import { Tabs } from "@/components/ui/extra";
import { EmptyRow, Table, Td } from "@/components/ui/table";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR, formatINRShort } from "@/lib/format";
import { nowMs } from "@/lib/format";
import { BILL_STATUS, pill } from "@/lib/status";

export const metadata: Metadata = { title: "Vendor bills" };

const BUCKETS = [
  ["0–30", 0, 30],
  ["31–60", 31, 60],
  ["61–90", 61, 90],
  ["90+", 91, 100000],
] as const;

export default async function VendorBillsPage({ searchParams }: PageProps<"/vendor-bills">) {
  const user = await requirePermission("vendor_bills");
  const sp = await searchParams;
  const tab = typeof sp.tab === "string" ? sp.tab : "bills";
  const supabase = await createClient();
  const { data } = await supabase
    .from("vendor_bills")
    .select("id, bill_no, bill_date, total_amount, tds_amount, paid_amount, status, vendor:vendors(id, name, payment_terms_days), po:purchase_orders(po_no)")
    .eq("is_deleted", false)
    .order("bill_date", { ascending: false });
  type B = { id: string; bill_no: string; bill_date: string; total_amount: number; tds_amount: number; paid_amount: number; status: string; vendor: { id: string; name: string; payment_terms_days: number }; po: { po_no: string } };
  const bills = (data ?? []) as unknown as B[];
  const now = nowMs();
  const open = bills.filter((b) => b.status !== "paid").map((b) => ({ ...b, bal: Number(b.total_amount) - Number(b.tds_amount) - Number(b.paid_amount), age: Math.floor((now - new Date(b.bill_date).getTime()) / 86400000) }));
  const dueWeek = open.filter((b) => b.age + 7 >= (b.vendor?.payment_terms_days ?? 0)).reduce((s, b) => s + b.bal, 0);
  const byVendor = new Map<string, { name: string; buckets: number[] }>();
  for (const b of open) {
    const v = byVendor.get(b.vendor.id) ?? { name: b.vendor.name, buckets: [0, 0, 0, 0] };
    const i = BUCKETS.findIndex(([, lo, hi]) => b.age >= lo && b.age <= hi);
    v.buckets[i] += b.bal;
    byVendor.set(b.vendor.id, v);
  }

  return (
    <>
      <PageHeader title="Vendor bills" subtitle="Bill → 3-way match with PO and GRN → approval → payment." actions={can(user, "vendor_bills", "create") && <ButtonLink href="/vendor-bills/new" size="sm">Enter bill</ButtonLink>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Payables outstanding" value={formatINRShort(open.reduce((s, b) => s + b.bal, 0))} />
        <StatTile label="Due this week" value={formatINRShort(dueWeek)} tone="amber" hint="By vendor terms" />
        <StatTile label="Mismatch (Owner)" value={bills.filter((b) => b.status === "mismatch").length} tone="red" hint="Needs approval" />
        <StatTile label="Ready to pay" value={bills.filter((b) => ["approved", "partially_paid"].includes(b.status)).length} tone="green" />
      </div>
      <Tabs tabs={[{ key: "bills", label: "Bills" }, { key: "ageing", label: "Vendor ageing" }]} />
      {tab === "bills" ? (
        <Table head={["Bill", "Vendor", "PO", "Date", "Total", "Paid", "Balance", "Status"]} minWidth={900}>
          {bills.length === 0 && <EmptyRow cols={8} />}
          {bills.map((b) => (
            <tr key={b.id} className="hover:bg-muted/40">
              <Td><Link href={`/vendor-bills/${b.id}`} className="text-primary hover:underline">{b.bill_no}</Link></Td>
              <Td>{b.vendor?.name}</Td>
              <Td><Mono>{b.po?.po_no}</Mono></Td>
              <Td className="tabular">{formatDate(b.bill_date)}</Td>
              <Td right>{formatINR(b.total_amount)}</Td>
              <Td right>{formatINR(b.paid_amount)}</Td>
              <Td right>{formatINR(Number(b.total_amount) - Number(b.tds_amount) - Number(b.paid_amount))}</Td>
              <Td><StatusPill tone={pill(BILL_STATUS, b.status).tone}>{pill(BILL_STATUS, b.status).label}</StatusPill></Td>
            </tr>
          ))}
        </Table>
      ) : (
        <Table head={["Vendor", ...BUCKETS.map(([l]) => `${l} days`), "Total"]} minWidth={700}>
          {byVendor.size === 0 && <EmptyRow cols={6} text="Nothing payable." />}
          {[...byVendor.values()].map((v) => (
            <tr key={v.name}>
              <Td>{v.name}</Td>
              {v.buckets.map((x, i) => <Td key={i} right className={i >= 2 && x > 0 ? "text-danger" : ""}>{formatINR(x)}</Td>)}
              <Td right><b>{formatINR(v.buckets.reduce((a, c) => a + c, 0))}</b></Td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}

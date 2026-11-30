import type { Metadata } from "next";
import Link from "next/link";
import { Mono, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/ui/extra";
import { Alert, Table, Td } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatINR, formatNumber, todayIST } from "@/lib/format";
import { createBill } from "../actions";

export const metadata: Metadata = { title: "Enter vendor bill" };

export default async function NewBillPage({ searchParams }: PageProps<"/vendor-bills/new">) {
  await requirePermission("vendor_bills", "create");
  const sp = await searchParams;
  const poId = typeof sp.po === "string" ? sp.po : null;
  const supabase = await createClient();

  if (!poId) {
    const { data } = await supabase
      .from("purchase_orders")
      .select("id, po_no, grand_total, vendor:vendors(name), project:projects(project_code)")
      .in("status", ["partially_received", "received", "sent", "approved", "closed"])
      .order("created_at", { ascending: false });
    type R = { id: string; po_no: string; grand_total: number; vendor: { name: string }; project: { project_code: string } };
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title="Enter vendor bill" subtitle="Choose the purchase order the bill is for." />
        <ul className="card divide-y divide-line">
          {((data ?? []) as unknown as R[]).map((r) => (
            <li key={r.id}>
              <Link href={`/vendor-bills/new?po=${r.id}`} className="flex justify-between px-5 py-3 hover:bg-muted/50">
                <span><Mono className="text-primary">{r.po_no}</Mono> · {r.vendor?.name} · {r.project?.project_code}</span>
                <span className="tabular">{formatINR(r.grand_total)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const [{ data: po }, { data: grns }] = await Promise.all([
    supabase.from("purchase_orders").select("id, po_no, vendor:vendors(name), po_lines(id, quantity, rate, gst_rate, item:items(name, unit), grn_lines(quantity))").eq("id", poId).single(),
    supabase.from("grns").select("id, grn_no").eq("po_id", poId).eq("is_reversal", false),
  ]);
  type L = { id: string; quantity: number; rate: number; gst_rate: number; item: { name: string; unit: string }; grn_lines: { quantity: number }[] };
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={`Vendor bill · ${po?.po_no}`} subtitle={(po?.vendor as unknown as { name: string })?.name} />
      {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}
      <form action={createBill} className="space-y-4">
        <input type="hidden" name="po_id" value={poId} />
        <div className="card grid gap-3 p-5 md:grid-cols-4">
          <div><label className="label">Bill no. *</label><input name="bill_no" className="input" required /></div>
          <div><label className="label">Bill date *</label><input type="date" name="bill_date" defaultValue={todayIST()} className="input" required /></div>
          <div>
            <label className="label">Against GRN</label>
            <select name="grn_id" className="input">
              <option value="">—</option>
              {(grns ?? []).map((g) => <option key={g.id} value={g.id}>{g.grn_no}</option>)}
            </select>
          </div>
          <div><label className="label">TDS deducted (₹)</label><input name="tds_amount" inputMode="decimal" className="input" /></div>
        </div>
        <Table head={["Item", "PO qty", "Received", "PO rate", "Billed qty", "Billed rate ₹", "GST %"]} minWidth={800}>
          {((po?.po_lines ?? []) as unknown as L[]).map((l) => {
            const rec = l.grn_lines.reduce((s, g) => s + Number(g.quantity), 0);
            return (
              <tr key={l.id}>
                <Td>{l.item.name}</Td>
                <Td right>{formatNumber(l.quantity)}</Td>
                <Td right>{formatNumber(rec)}</Td>
                <Td right>{formatINR(l.rate)}</Td>
                <Td><input name={`qty_${l.id}`} defaultValue={rec || ""} className="input h-8 w-24 py-0 text-right tabular" /></Td>
                <Td><input name={`rate_${l.id}`} defaultValue={l.rate} className="input h-8 w-28 py-0 text-right tabular" /></Td>
                <Td><input name={`gst_${l.id}`} defaultValue={l.gst_rate} className="input h-8 w-20 py-0 text-right tabular" /></Td>
              </tr>
            );
          })}
        </Table>
        <p className="text-[12px] text-subtle">After saving, the bill is matched: billed qty must be within GRN qty and rate must equal the PO rate (tolerance in Settings). Mismatches go to the Owner.</p>
        <SubmitButton size="md">Save & match</SubmitButton>
      </form>
    </div>
  );
}

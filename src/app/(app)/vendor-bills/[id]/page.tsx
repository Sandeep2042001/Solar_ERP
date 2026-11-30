import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Mono, StatusPill } from "@/components/ui";
import { ConfirmSubmit, SubmitButton } from "@/components/ui/extra";
import { Alert, KV, Section, Table, Td } from "@/components/ui/table";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR, formatNumber, todayIST } from "@/lib/format";
import { BILL_STATUS, pill } from "@/lib/status";
import { billAction, payBill } from "../actions";

export const metadata: Metadata = { title: "Vendor bill" };

export default async function BillPage({ params, searchParams }: PageProps<"/vendor-bills/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requirePermission("vendor_bills");
  const supabase = await createClient();
  const { data: b } = await supabase
    .from("vendor_bills")
    .select("*, vendor:vendors(name), po:purchase_orders(id, po_no), grn:grns(id, grn_no), vendor_bill_lines(id, quantity, rate, po_line:po_lines(rate, item:items(name, unit))), vendor_payment_allocations(amount, payment:vendor_payments(payment_date, mode, reference))")
    .eq("id", id)
    .maybeSingle();
  if (!b) notFound();
  const st = pill(BILL_STATUS, b.status);
  const payable = Number(b.total_amount) - Number(b.tds_amount);
  const balance = payable - Number(b.paid_amount);
  type L = { id: string; quantity: number; rate: number; po_line: { rate: number; item: { name: string; unit: string } } };
  type A = { amount: number; payment: { payment_date: string; mode: string; reference: string | null } };
  const canEdit = can(user, "vendor_bills", "edit");

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/vendor-bills" className="mb-3 inline-flex items-center gap-1 text-[12px] text-subtle hover:text-primary">
        <ArrowLeft size={14} /> Vendor bills
      </Link>
      {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}
      {b.status === "mismatch" && <Alert tone="amber">Mismatch: {b.mismatch_note}. Owner approval is needed before payment.</Alert>}
      <div className="card mb-5 flex flex-wrap items-center gap-3 p-5">
        <span className="text-[18px] font-semibold">Bill {b.bill_no}</span>
        <StatusPill tone={st.tone}>{st.label}</StatusPill>
        <span className="text-[13px] text-subtle">{(b.vendor as { name: string }).name}</span>
        <div className="ml-auto flex gap-2">
          {canEdit && ["draft", "matched", "mismatch"].includes(b.status) && (
            <form action={billAction}><input type="hidden" name="bill_id" value={id} /><input type="hidden" name="action" value="match" /><SubmitButton variant="secondary">Re-run match</SubmitButton></form>
          )}
          {((b.status === "matched" && canEdit) || (b.status === "mismatch" && user.isAdmin)) && (
            <form action={billAction}><input type="hidden" name="bill_id" value={id} /><input type="hidden" name="action" value="approve" />
              <ConfirmSubmit message={b.status === "mismatch" ? "Approve this bill despite the mismatch?" : "Approve this bill for payment?"}>{b.status === "mismatch" ? "Approve mismatch (Owner)" : "Approve for payment"}</ConfirmSubmit>
            </form>
          )}
        </div>
      </div>
      <div className="grid gap-5 md:grid-cols-3">
        <Section title="Bill" className="md:col-span-2">
          <KV items={[
            ["PO", <Link key="p" href={`/purchase/po/${(b.po as { id: string }).id}`} className="text-primary hover:underline"><Mono>{(b.po as { po_no: string }).po_no}</Mono></Link>],
            ["GRN", (b.grn as { grn_no: string } | null)?.grn_no ?? "—"],
            ["Bill date", formatDate(b.bill_date)],
            ["Taxable", formatINR(b.taxable_amount)],
            ["GST", formatINR(b.gst_amount)],
            ["Total", formatINR(b.total_amount)],
            ["TDS", formatINR(b.tds_amount)],
            ["Payable", <b key="pa">{formatINR(payable)}</b>],
            ["Paid", formatINR(b.paid_amount)],
            ["Balance", <b key="ba">{formatINR(balance)}</b>],
          ]} />
        </Section>
        <Section title="Pay">
          {["approved", "partially_paid"].includes(b.status) && canEdit ? (
            <form action={payBill} className="space-y-2">
              <input type="hidden" name="bill_id" value={id} />
              <label className="label">Amount (₹)</label>
              <input name="amount" defaultValue={balance} className="input tabular" />
              <label className="label">Date</label>
              <input type="date" name="payment_date" defaultValue={todayIST()} className="input" />
              <label className="label">Mode</label>
              <select name="mode" className="input"><option value="neft_rtgs">NEFT / RTGS</option><option value="upi">UPI</option><option value="cheque">Cheque</option><option value="cash">Cash</option></select>
              <label className="label">Reference / UTR</label>
              <input name="reference" className="input" />
              <ConfirmSubmit message="Record this vendor payment?">Record payment</ConfirmSubmit>
            </form>
          ) : (
            <p className="text-[13px] text-subtle">{b.status === "paid" ? "Fully paid." : "Approve the bill first."}</p>
          )}
        </Section>
      </div>
      <div className="mt-5 space-y-5">
        <Table head={["Item", "Billed qty", "Billed rate", "PO rate"]} minWidth={560}>
          {((b.vendor_bill_lines ?? []) as unknown as L[]).map((l) => (
            <tr key={l.id}>
              <Td>{l.po_line.item.name}</Td>
              <Td right>{formatNumber(l.quantity)} {l.po_line.item.unit}</Td>
              <Td right className={Number(l.rate) !== Number(l.po_line.rate) ? "font-semibold text-danger" : ""}>{formatINR(l.rate)}</Td>
              <Td right>{formatINR(l.po_line.rate)}</Td>
            </tr>
          ))}
        </Table>
        <Section title="Payments">
          <ul className="text-[13px]">
            {((b.vendor_payment_allocations ?? []) as unknown as A[]).map((a, i) => (
              <li key={i} className="flex justify-between border-b border-line py-1.5">
                <span>{formatDate(a.payment.payment_date)} · {a.payment.mode} {a.payment.reference ?? ""}</span>
                <span className="tabular">{formatINR(a.amount)}</span>
              </li>
            ))}
            {!(b.vendor_payment_allocations ?? []).length && <li className="text-subtle">No payments yet.</li>}
          </ul>
        </Section>
      </div>
    </div>
  );
}

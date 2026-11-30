import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR } from "@/lib/format";
import { RECEIPT_MODE } from "@/lib/status";
import { DocHeader } from "../../doc-header";

export const metadata: Metadata = { title: "Receipt" };

export default async function ReceiptPrint({ params }: PageProps<"/print/receipt/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: r } = await supabase
    .from("receipts")
    .select("*, project:projects(id, project_code, kwp, customer:customers(name, mobile, address, city)), receipt_allocations(amount, instalment:instalments(description))")
    .eq("id", id)
    .maybeSingle();
  if (!r) notFound();
  const p = r.project as { id: string; project_code: string; kwp: number; customer: { name: string; mobile: string; address: string | null; city: string | null } };
  const { data: inst } = await supabase.from("instalments_v").select("amount_due, amount_received").eq("project_id", p.id);
  const due = (inst ?? []).reduce((s, i) => s + Number(i.amount_due), 0);
  const recd = (inst ?? []).reduce((s, i) => s + Number(i.amount_received), 0);
  type A = { amount: number; instalment: { description: string } };
  return (
    <>
      <DocHeader title="Payment receipt" number={r.receipt_no} date={`Date: ${formatDate(r.receipt_date)}`} />
      <p className="mb-4 text-[13px]">
        Received with thanks from <b>{p.customer?.name}</b> ({p.customer?.mobile}), {[p.customer?.address, p.customer?.city].filter(Boolean).join(", ")}, the sum of{" "}
        <b>{formatINR(r.amount, { paise: true })}</b> by {RECEIPT_MODE[r.mode]}
        {r.reference ? ` (ref. ${r.reference})` : ""} towards project {p.project_code} ({p.kwp} kWp rooftop solar system).
      </p>
      <table className="mb-4 w-full border-collapse">
        <thead><tr className="bg-navy text-white"><th className="p-2 text-left">Against</th><th className="p-2 text-right">Amount</th></tr></thead>
        <tbody>
          {((r.receipt_allocations ?? []) as unknown as A[]).map((a, i) => (
            <tr key={i} className="border-b border-line"><td className="p-2">{a.instalment?.description}</td><td className="p-2 text-right">{formatINR(a.amount)}</td></tr>
          ))}
        </tbody>
      </table>
      <div className="flex justify-end">
        <table className="w-[280px]"><tbody>
          <tr><td>Total contract value</td><td className="text-right">{formatINR(due)}</td></tr>
          <tr><td>Total received to date</td><td className="text-right">{formatINR(recd)}</td></tr>
          <tr className="border-t-2 border-navy font-bold"><td className="py-1">Balance due</td><td className="text-right">{formatINR(due - recd)}</td></tr>
        </tbody></table>
      </div>
      <div className="mt-12 text-right text-[11px]">Authorised signatory · Padmanaabh Solar Solutions</div>
    </>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR, formatNumber } from "@/lib/format";
import { DocHeader } from "../../doc-header";

export const metadata: Metadata = { title: "Tax invoice" };

type Item = { item: string; make: string | null; unit: string; quantity: number; serials: string[] };

export default async function InvoicePrint({ params }: PageProps<"/print/invoice/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: inv } = await supabase
    .from("invoices")
    .select("*, project:projects(id, project_code, site_address, customer:customers(name, mobile, address, city, pin, state_code))")
    .eq("id", id)
    .maybeSingle();
  if (!inv) notFound();
  const p = inv.project as { id: string; project_code: string; site_address: string | null; customer: { name: string; mobile: string; address: string | null; city: string | null; pin: string | null } };
  const { data: inst } = await supabase.from("instalments_v").select("amount_received").eq("project_id", p.id);
  const received = (inst ?? []).reduce((s, i) => s + Number(i.amount_received), 0);
  const items = (inv.item_snapshot ?? []) as Item[];
  return (
    <>
      <DocHeader title="Tax invoice" number={inv.invoice_no} date={`Date: ${formatDate(inv.invoice_date)}`} />
      <div className="mb-5 grid grid-cols-2 gap-6">
        <div>
          <div className="text-[10px] font-semibold uppercase text-subtle">Bill to</div>
          <div className="font-semibold">{p.customer?.name}</div>
          <div>{[p.customer?.address, p.customer?.city, p.customer?.pin].filter(Boolean).join(", ")}</div>
          <div>{p.customer?.mobile}</div>
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase text-subtle">Installed at</div>
          <div>{p.site_address}</div>
          <div>Project: {p.project_code}</div>
        </div>
      </div>
      <table className="mb-4 w-full border-collapse">
        <thead><tr className="bg-navy text-white"><th className="p-2 text-left">Description</th><th className="p-2 text-right">Value</th></tr></thead>
        <tbody>
          <tr className="border-b border-line"><td className="p-2 font-semibold">Supply and installation of {inv.system_description}</td><td className="p-2 text-right">{formatINR(inv.taxable_value)}</td></tr>
          {Number(inv.igst) > 0 ? (
            <tr><td className="p-2 text-right">IGST</td><td className="p-2 text-right">{formatINR(inv.igst)}</td></tr>
          ) : (
            <>
              <tr><td className="p-2 text-right">CGST</td><td className="p-2 text-right">{formatINR(inv.cgst)}</td></tr>
              <tr><td className="p-2 text-right">SGST</td><td className="p-2 text-right">{formatINR(inv.sgst)}</td></tr>
            </>
          )}
          <tr className="border-t-2 border-navy font-bold"><td className="p-2 text-right">Invoice total</td><td className="p-2 text-right">{formatINR(inv.total_value)}</td></tr>
          <tr><td className="p-2 text-right">Payments received</td><td className="p-2 text-right">{formatINR(received)}</td></tr>
          <tr className="font-semibold"><td className="p-2 text-right">Balance due</td><td className="p-2 text-right">{formatINR(Number(inv.total_value) - received)}</td></tr>
        </tbody>
      </table>
      <div className="mb-1 text-[10px] font-semibold uppercase text-subtle">Items supplied</div>
      <table className="mb-4 w-full border-collapse text-[11px]">
        <thead><tr className="border-b-2 border-navy"><th className="p-1 text-left">Item</th><th className="p-1 text-left">Make</th><th className="p-1 text-right">Qty</th><th className="p-1 text-left">Serial numbers</th></tr></thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.item} className="border-b border-line align-top">
              <td className="p-1">{i.item}</td>
              <td className="p-1">{i.make ?? ""}</td>
              <td className="p-1 text-right">{formatNumber(i.quantity)} {i.unit}</td>
              <td className="p-1 font-mono">{i.serials.join(", ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[10px] text-subtle">E-invoice IRN: {inv.einvoice_irn ?? "—"} · E-way bill: {inv.eway_bill_no ?? "—"}</p>
      <div className="mt-12 text-right text-[11px]">Authorised signatory · Padmanaabh Solar Solutions</div>
    </>
  );
}

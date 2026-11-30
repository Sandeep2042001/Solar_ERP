import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR, formatNumber } from "@/lib/format";
import { DocHeader } from "../../doc-header";

export const metadata: Metadata = { title: "Purchase order PDF" };

export default async function PoPrint({ params }: PageProps<"/print/po/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: po } = await supabase
    .from("purchase_orders")
    .select("*, vendor:vendors(name, gstin, billing_address, contact_person, mobile), project:projects(project_code, customer:customers(name, mobile)), po_lines(id, quantity, rate, gst_rate, amount, item:items(name, make, unit, hsn))")
    .eq("id", id)
    .maybeSingle();
  if (!po) notFound();
  const v = po.vendor as { name: string; gstin: string | null; billing_address: string | null; contact_person: string | null; mobile: string | null };
  const p = po.project as { project_code: string; customer: { name: string; mobile: string } };
  type L = { id: string; quantity: number; rate: number; gst_rate: number; amount: number; item: { name: string; make: string | null; unit: string; hsn: string | null } };
  return (
    <>
      <DocHeader title="Purchase order" number={po.po_no} date={`Date: ${formatDate(po.po_date)}`} />
      <div className="mb-5 grid grid-cols-2 gap-6">
        <div>
          <div className="text-[10px] font-semibold uppercase text-subtle">Vendor</div>
          <div className="font-semibold">{v.name}</div>
          <div>{v.billing_address}</div>
          {v.gstin && <div>GSTIN: {v.gstin}</div>}
          <div>{[v.contact_person, v.mobile].filter(Boolean).join(" · ")}</div>
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase text-subtle">Ship to (customer site)</div>
          <div className="font-semibold">{p.customer?.name} · {p.customer?.mobile}</div>
          <div>{po.ship_to}</div>
          <div>Project: {p.project_code}</div>
          {po.delivery_date && <div>Deliver by: {formatDate(po.delivery_date)}</div>}
        </div>
      </div>
      <table className="mb-4 w-full border-collapse">
        <thead><tr className="bg-navy text-white"><th className="p-2 text-left">Item</th><th className="p-2 text-left">HSN</th><th className="p-2 text-right">Qty</th><th className="p-2 text-right">Rate</th><th className="p-2 text-right">GST</th><th className="p-2 text-right">Amount</th></tr></thead>
        <tbody>
          {(po.po_lines as L[]).map((l) => (
            <tr key={l.id} className="border-b border-line">
              <td className="p-2">{l.item.name}{l.item.make && l.item.make !== "-" ? ` (${l.item.make})` : ""}</td>
              <td className="p-2">{l.item.hsn}</td>
              <td className="p-2 text-right">{formatNumber(l.quantity)} {l.item.unit}</td>
              <td className="p-2 text-right">{formatINR(l.rate)}</td>
              <td className="p-2 text-right">{formatNumber(l.gst_rate)}%</td>
              <td className="p-2 text-right">{formatINR(l.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mb-5 flex justify-end">
        <table className="w-[260px]"><tbody>
          <tr><td>Subtotal (incl. freight)</td><td className="text-right">{formatINR(po.subtotal)}</td></tr>
          <tr><td>GST</td><td className="text-right">{formatINR(po.tax_total)}</td></tr>
          <tr className="border-t-2 border-navy font-bold"><td className="py-1">Grand total</td><td className="text-right">{formatINR(po.grand_total)}</td></tr>
        </tbody></table>
      </div>
      {po.terms && <p className="text-[11px]">{po.terms}</p>}
      <p className="mt-2 text-[11px]">Serial numbers of panels, inverters and batteries must be shared with the delivery challan.</p>
      <div className="mt-12 text-right text-[11px]">Authorised signatory · Padmanaabh Solar Solutions</div>
    </>
  );
}

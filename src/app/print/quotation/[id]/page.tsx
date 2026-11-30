import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR, formatNumber } from "@/lib/format";
import { SYSTEM_TYPE, TRIGGER_LABEL } from "@/lib/status";
import { DocHeader } from "../../doc-header";

export const metadata: Metadata = { title: "Quotation PDF" };

export default async function QuotationPrint({ params }: PageProps<"/print/quotation/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: q } = await supabase
    .from("quotations")
    .select("*, quote_lines(*), quote_instalments(*), lead:leads(customer_name, mobile, email, address, city, pin), salesperson:profiles!quotations_salesperson_id_fkey(full_name, mobile)")
    .eq("id", id)
    .maybeSingle();
  if (!q) notFound();
  type L = { id: string; description: string; make: string | null; quantity: number; unit: string; rate: number; gst_rate: number; amount: number; sort_order: number };
  type I = { id: string; name: string; payer: string; amount: number; trigger: string; milestone_code: string | null; sort_order: number };
  const lines = (q.quote_lines as L[]).sort((a, b) => a.sort_order - b.sort_order);
  const inst = (q.quote_instalments as I[]).sort((a, b) => a.sort_order - b.sort_order);
  const gst = Number(q.cgst) + Number(q.sgst) + Number(q.igst);

  return (
    <>
      <DocHeader title="Quotation" number={`${q.quote_no}-R${q.version}`} date={`Date: ${formatDate(q.quote_date)} · Valid till ${formatDate(q.valid_until)}`} />
      <div className="mb-5 grid grid-cols-2 gap-6">
        <div>
          <div className="text-[10px] font-semibold uppercase text-subtle">Customer</div>
          <div className="font-semibold">{q.lead.customer_name}</div>
          <div>{q.lead.mobile}</div>
          <div>{q.site_address ?? [q.lead.address, q.lead.city, q.lead.pin].filter(Boolean).join(", ")}</div>
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase text-subtle">System</div>
          <div className="font-semibold">
            {formatNumber(q.kwp)} kWp {SYSTEM_TYPE[q.system_type]} rooftop solar system
          </div>
          <div>Salesperson: {q.salesperson?.full_name}</div>
        </div>
      </div>

      {q.package_pricing ? (
        <table className="mb-4 w-full border-collapse">
          <thead>
            <tr className="bg-navy text-white">
              <th className="p-2 text-left">Item</th>
              <th className="p-2 text-left">Make</th>
              <th className="p-2 text-right">Qty</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id} className="border-b border-line">
                <td className="p-2">{l.description}</td>
                <td className="p-2">{l.make ?? ""}</td>
                <td className="p-2 text-right">
                  {formatNumber(l.quantity)} {l.unit}
                </td>
              </tr>
            ))}
            <tr className="font-semibold">
              <td className="p-2" colSpan={2}>
                Package price (before GST)
              </td>
              <td className="p-2 text-right">{formatINR(Number(q.subtotal) - Number(q.discount_amount))}</td>
            </tr>
          </tbody>
        </table>
      ) : (
        <table className="mb-4 w-full border-collapse">
          <thead>
            <tr className="bg-navy text-white">
              <th className="p-2 text-left">Item</th>
              <th className="p-2 text-left">Make</th>
              <th className="p-2 text-right">Qty</th>
              <th className="p-2 text-right">Rate</th>
              <th className="p-2 text-right">GST</th>
              <th className="p-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id} className="border-b border-line">
                <td className="p-2">{l.description}</td>
                <td className="p-2">{l.make ?? ""}</td>
                <td className="p-2 text-right">
                  {formatNumber(l.quantity)} {l.unit}
                </td>
                <td className="p-2 text-right">{formatINR(l.rate)}</td>
                <td className="p-2 text-right">{formatNumber(l.gst_rate)}%</td>
                <td className="p-2 text-right">{formatINR(l.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="mb-5 flex justify-end">
        <table className="w-[300px]">
          <tbody>
            <tr><td className="py-0.5">Subtotal</td><td className="text-right">{formatINR(q.subtotal)}</td></tr>
            {Number(q.discount_amount) > 0 && <tr><td className="py-0.5">Discount</td><td className="text-right">− {formatINR(q.discount_amount)}</td></tr>}
            {Number(q.igst) > 0 ? (
              <tr><td className="py-0.5">IGST</td><td className="text-right">{formatINR(q.igst)}</td></tr>
            ) : (
              <>
                <tr><td className="py-0.5">CGST</td><td className="text-right">{formatINR(q.cgst)}</td></tr>
                <tr><td className="py-0.5">SGST</td><td className="text-right">{formatINR(q.sgst)}</td></tr>
              </>
            )}
            <tr className="border-t-2 border-navy text-[14px] font-bold"><td className="py-1">Grand total</td><td className="text-right">{formatINR(q.grand_total)}</td></tr>
            <tr><td className="py-0.5">Central subsidy (PM Surya Ghar)</td><td className="text-right">− {formatINR(q.central_subsidy)}</td></tr>
            {Number(q.state_subsidy) > 0 && <tr><td className="py-0.5">State subsidy</td><td className="text-right">− {formatINR(q.state_subsidy)}</td></tr>}
            <tr className="bg-solar/10 font-semibold text-cta"><td className="p-1">Your effective cost</td><td className="p-1 text-right">{formatINR(q.net_customer_cost)}</td></tr>
          </tbody>
        </table>
      </div>
      <p className="mb-5 text-[11px] text-subtle">
        GST included: {formatINR(gst)}. You pay the company the full grand total. The subsidy is credited by the government directly to your bank
        account after net metering; it is shown here only to explain your effective cost.
      </p>

      <div className="mb-5 grid grid-cols-2 gap-6">
        <div>
          <div className="mb-1 text-[10px] font-semibold uppercase text-subtle">Payment terms</div>
          <table className="w-full">
            <tbody>
              {inst.map((r) => (
                <tr key={r.id} className="border-b border-line">
                  <td className="py-1">
                    {r.name}
                    <div className="text-[10px] text-subtle">
                      {r.payer === "bank" ? "Bank" : "Customer"} · {TRIGGER_LABEL[r.trigger]}
                      {r.milestone_code ? `: ${r.milestone_code.replace(/_/g, " ")}` : ""}
                    </div>
                  </td>
                  <td className="py-1 text-right">{formatINR(r.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <div className="mb-1 text-[10px] font-semibold uppercase text-subtle">Savings estimate</div>
          <div>Annual generation: {formatNumber(q.annual_generation_kwh)} kWh</div>
          <div>Annual savings: {formatINR(q.annual_savings)}</div>
          <div>Payback: {q.payback_years ?? "—"} years</div>
          {q.warranty_summary && (
            <>
              <div className="mb-1 mt-3 text-[10px] font-semibold uppercase text-subtle">Warranty</div>
              <div className="whitespace-pre-wrap">{q.warranty_summary}</div>
            </>
          )}
        </div>
      </div>
      {q.terms && (
        <>
          <div className="mb-1 text-[10px] font-semibold uppercase text-subtle">Terms and conditions</div>
          <div className="whitespace-pre-wrap text-[11px]">{q.terms}</div>
        </>
      )}
      <div className="mt-10 flex justify-between text-[11px]">
        <div>Customer signature</div>
        <div>For Padmanaabh Solar Solutions</div>
      </div>
    </>
  );
}

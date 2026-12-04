import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signedUrls } from "@/lib/files";
import { formatDate, formatINR, formatNumber } from "@/lib/format";
import { SYSTEM_TYPE, TRIGGER_LABEL } from "@/lib/status";
import { DocHeader } from "../../doc-header";

export const metadata: Metadata = { title: "Quotation PDF" };

const EN = {
  title: "Quotation", proforma: "Proforma invoice", customer: "Customer", system: "System", item: "Item", make: "Make", hsn: "HSN",
  qty: "Qty", rate: "Rate", gst: "GST", amount: "Amount", subtotal: "Subtotal", discount: "Discount", grand: "Grand total",
  central: "Central subsidy (PM Surya Ghar)", state: "State subsidy", effective: "Your effective cost", terms: "Payment terms",
  savings: "Savings estimate", gen: "Annual generation", save: "Annual savings", payback: "Payback", years: "years",
  warranty: "Warranty", tc: "Terms and conditions", sign: "Customer signature", package: "Package price (before GST)",
  note: "You pay the company the full grand total. The subsidy is credited by the government directly to your bank account after net metering; it is shown only to explain your effective cost.",
  valid: "Valid till", date: "Date", salesperson: "Salesperson", scope: "Scope of work", photos: "Our installations",
  bank: "Bank details for payment", perkw: "per kW",
};
const HI: typeof EN = {
  title: "कोटेशन", proforma: "प्रोफ़ॉर्मा इनवॉइस", customer: "ग्राहक", system: "सिस्टम", item: "सामान", make: "कंपनी", hsn: "HSN",
  qty: "मात्रा", rate: "दर", gst: "GST", amount: "राशि", subtotal: "कुल", discount: "छूट", grand: "कुल देय राशि",
  central: "केंद्रीय सब्सिडी (पीएम सूर्य घर)", state: "राज्य सब्सिडी", effective: "आपकी असली लागत", terms: "भुगतान की शर्तें",
  savings: "बचत का अनुमान", gen: "सालाना बिजली उत्पादन", save: "सालाना बचत", payback: "लागत वापसी", years: "साल",
  warranty: "वारंटी", tc: "नियम और शर्तें", sign: "ग्राहक के हस्ताक्षर", package: "पैकेज कीमत (GST से पहले)",
  note: "आप कंपनी को पूरी राशि देंगे। सब्सिडी नेट मीटरिंग के बाद सरकार सीधे आपके बैंक खाते में भेजती है; यह केवल आपकी असली लागत समझाने के लिए दिखाई गई है।",
  valid: "मान्य तिथि", date: "तारीख", salesperson: "सेल्स प्रतिनिधि", scope: "काम का दायरा", photos: "हमारे इंस्टॉलेशन",
  bank: "भुगतान के लिए बैंक विवरण", perkw: "प्रति kW",
};

const EPC_SCOPE = [
  "Site survey, design and shadow analysis",
  "Supply of panels, inverter, structure, cables, ACDB/DCDB, earthing and lightning arrester",
  "Installation, testing and commissioning",
  "DISCOM paperwork: feasibility, WCR, net metering liaison",
  "Subsidy application support on the national portal",
  "Handover with warranty documents and training",
];

export default async function QuotationPrint({ params }: PageProps<"/print/quotation/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: q } = await supabase
    .from("quotations")
    .select("*, quote_lines(*), quote_instalments(*), lead:leads(customer_name, mobile, email, address, city, pin, roof_type), salesperson:profiles!quotations_salesperson_id_fkey(full_name, mobile)")
    .eq("id", id)
    .maybeSingle();
  if (!q) notFound();
  const [{ data: assets }, { data: company }] = await Promise.all([
    supabase.from("quotation_assets").select("kind, roof_type, file_path, caption").order("created_at", { ascending: false }),
    supabase.from("company_profile").select("bank_name, bank_account, bank_ifsc, bank_branch").eq("id", 1).single(),
  ]);
  type A = { kind: string; roof_type: string | null; file_path: string; caption: string | null };
  const A = (assets ?? []) as A[];
  const stamp = A.find((a) => a.kind === "stamp");
  const sign = A.find((a) => a.kind === "signature");
  const roof = q.lead?.roof_type;
  const photos = [...A.filter((a) => a.kind === "structure" && (!a.roof_type || a.roof_type === roof)), ...A.filter((a) => a.kind === "photo")].slice(0, 4);
  const urls = await signedUrls([stamp?.file_path, sign?.file_path, ...photos.map((p) => p.file_path)]);

  const f = q.format as string;
  const t = f === "hindi" ? HI : EN;
  const withSubsidy = ["pm_surya_ghar", "hindi"].includes(f) && Number(q.total_subsidy) > 0;
  const showHsn = f === "ci_boq" || f === "proforma" || f === "epc_turnkey";
  const hidePrices = q.package_pricing || f === "per_kw";
  type L = { id: string; item_id: string | null; description: string; make: string | null; quantity: number; unit: string; rate: number; gst_rate: number; amount: number; sort_order: number };
  type I = { id: string; name: string; payer: string; amount: number; trigger: string; milestone_code: string | null; sort_order: number };
  const lines = (q.quote_lines as L[]).sort((a, b) => a.sort_order - b.sort_order);
  const { data: hsn } = showHsn ? await supabase.from("items").select("id, hsn").in("id", lines.map((l) => l.item_id).filter(Boolean) as string[]) : { data: [] };
  const hsnOf = (iid: string | null) => (hsn ?? []).find((h) => h.id === iid)?.hsn ?? "";
  const inst = (q.quote_instalments as I[]).sort((a, b) => a.sort_order - b.sort_order);
  const taxable = Number(q.subtotal) - Number(q.discount_amount);

  return (
    <>
      <DocHeader
        title={f === "proforma" ? t.proforma : t.title}
        number={`${q.quote_no}-R${q.version}`}
        date={`${t.date}: ${formatDate(q.quote_date)} · ${t.valid} ${formatDate(q.valid_until)}`}
      />
      <div className="mb-5 grid grid-cols-2 gap-6">
        <div>
          <div className="text-[10px] font-semibold uppercase text-subtle">{t.customer}</div>
          <div className="font-semibold">{q.lead.customer_name}</div>
          <div>{q.lead.mobile}</div>
          <div>{q.site_address ?? [q.lead.address, q.lead.city, q.lead.pin].filter(Boolean).join(", ")}</div>
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase text-subtle">{t.system}</div>
          <div className="font-semibold">
            {formatNumber(q.kwp)} kWp {SYSTEM_TYPE[q.system_type]} {f === "off_grid" ? "with battery backup" : f === "hybrid" ? "hybrid (grid + battery)" : "rooftop solar system"}
          </div>
          <div>{t.salesperson}: {q.salesperson?.full_name}</div>
        </div>
      </div>

      {f === "per_kw" ? (
        <table className="mb-4 w-full border-collapse">
          <thead><tr className="bg-navy text-white"><th className="p-2 text-left">{t.item}</th><th className="p-2 text-right">{t.amount}</th></tr></thead>
          <tbody>
            <tr className="border-b border-line">
              <td className="p-2">
                <b>{formatNumber(q.kwp)} kW</b> × {formatINR(taxable / Number(q.kwp))} {t.perkw}
                <div className="text-[11px] text-subtle">{lines.map((l) => l.description).join(" · ")}</div>
              </td>
              <td className="p-2 text-right">{formatINR(taxable)}</td>
            </tr>
          </tbody>
        </table>
      ) : (
        <table className="mb-4 w-full border-collapse">
          <thead>
            <tr className="bg-navy text-white">
              <th className="p-2 text-left">{t.item}</th>
              <th className="p-2 text-left">{t.make}</th>
              {showHsn && <th className="p-2 text-left">{t.hsn}</th>}
              <th className="p-2 text-right">{t.qty}</th>
              {!hidePrices && <><th className="p-2 text-right">{t.rate}</th><th className="p-2 text-right">{t.gst}</th><th className="p-2 text-right">{t.amount}</th></>}
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id} className="border-b border-line">
                <td className="p-2">{l.description}</td>
                <td className="p-2">{l.make ?? ""}</td>
                {showHsn && <td className="p-2">{hsnOf(l.item_id)}</td>}
                <td className="p-2 text-right">{formatNumber(l.quantity)} {l.unit}</td>
                {!hidePrices && <><td className="p-2 text-right">{formatINR(l.rate)}</td><td className="p-2 text-right">{formatNumber(l.gst_rate)}%</td><td className="p-2 text-right">{formatINR(l.amount)}</td></>}
              </tr>
            ))}
            {hidePrices && <tr className="font-semibold"><td className="p-2" colSpan={showHsn ? 3 : 2}>{t.package}</td><td className="p-2 text-right">{formatINR(taxable)}</td></tr>}
          </tbody>
        </table>
      )}

      <div className="mb-4 flex justify-end">
        <table className="w-[320px]"><tbody>
          <tr><td className="py-0.5">{t.subtotal}</td><td className="text-right">{formatINR(q.subtotal)}</td></tr>
          {Number(q.discount_amount) > 0 && <tr><td className="py-0.5">{t.discount}</td><td className="text-right">− {formatINR(q.discount_amount)}</td></tr>}
          {Number(q.igst) > 0 ? <tr><td className="py-0.5">IGST</td><td className="text-right">{formatINR(q.igst)}</td></tr> : (
            <><tr><td className="py-0.5">CGST</td><td className="text-right">{formatINR(q.cgst)}</td></tr><tr><td className="py-0.5">SGST</td><td className="text-right">{formatINR(q.sgst)}</td></tr></>
          )}
          <tr className="border-t-2 border-navy text-[14px] font-bold"><td className="py-1">{t.grand}</td><td className="text-right">{formatINR(q.grand_total)}</td></tr>
          {withSubsidy && (
            <>
              <tr><td className="py-0.5">{t.central}</td><td className="text-right">− {formatINR(q.central_subsidy)}</td></tr>
              {Number(q.state_subsidy) > 0 && <tr><td className="py-0.5">{t.state}</td><td className="text-right">− {formatINR(q.state_subsidy)}</td></tr>}
              <tr className="bg-solar/10 font-semibold text-cta"><td className="p-1">{t.effective}</td><td className="p-1 text-right">{formatINR(q.net_customer_cost)}</td></tr>
            </>
          )}
        </tbody></table>
      </div>
      {withSubsidy && <p className="mb-4 text-[11px] text-subtle">{t.note}</p>}

      {f === "epc_turnkey" && (
        <div className="mb-4">
          <div className="mb-1 text-[10px] font-semibold uppercase text-subtle">{t.scope}</div>
          <ul className="list-disc pl-5 text-[11px]">{EPC_SCOPE.map((s) => <li key={s}>{s}</li>)}</ul>
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-6">
        <div>
          <div className="mb-1 text-[10px] font-semibold uppercase text-subtle">{t.terms}</div>
          <table className="w-full"><tbody>
            {inst.map((r) => (
              <tr key={r.id} className="border-b border-line">
                <td className="py-1">{r.name}<div className="text-[10px] text-subtle">{r.payer === "bank" ? "Bank" : "Customer"} · {TRIGGER_LABEL[r.trigger]}{r.milestone_code ? `: ${r.milestone_code.replace(/_/g, " ")}` : ""}</div></td>
                <td className="py-1 text-right">{formatINR(r.amount)}</td>
              </tr>
            ))}
          </tbody></table>
        </div>
        <div>
          <div className="mb-1 text-[10px] font-semibold uppercase text-subtle">{t.savings}</div>
          <div>{t.gen}: {formatNumber(q.annual_generation_kwh)} kWh</div>
          <div>{t.save}: {formatINR(q.annual_savings)}</div>
          <div>{t.payback}: {q.payback_years ?? "—"} {t.years}</div>
          {q.warranty_summary && <><div className="mb-1 mt-3 text-[10px] font-semibold uppercase text-subtle">{t.warranty}</div><div className="whitespace-pre-wrap">{q.warranty_summary}</div></>}
        </div>
      </div>

      {f === "proforma" && company?.bank_account && (
        <div className="mb-4 rounded border border-line p-2 text-[11px]">
          <b>{t.bank}:</b> {company.bank_name} · A/c {company.bank_account} · IFSC {company.bank_ifsc} {company.bank_branch ? `· ${company.bank_branch}` : ""}
        </div>
      )}
      {q.terms && <><div className="mb-1 text-[10px] font-semibold uppercase text-subtle">{t.tc}</div><div className="whitespace-pre-wrap text-[11px]">{q.terms}</div></>}

      <div className="mt-10 flex items-end justify-between text-[11px]">
        <div className="border-t border-ink pt-1">{t.sign}</div>
        <div className="text-right">
          <div className="flex items-end justify-end gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {stamp && urls[stamp.file_path] && <img src={urls[stamp.file_path]} alt="Stamp" className="h-20 w-20 object-contain" />}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {sign && urls[sign.file_path] && <img src={urls[sign.file_path]} alt="Signature" className="h-12 object-contain" />}
          </div>
          <div className="border-t border-ink pt-1">For Padmanaabh Solar Solutions</div>
        </div>
      </div>

      {photos.length > 0 && (
        <div className="mt-8 break-before-page">
          <div className="mb-2 text-[10px] font-semibold uppercase text-subtle">{t.photos}</div>
          <div className="grid grid-cols-2 gap-3">
            {photos.map((p) =>
              urls[p.file_path] ? (
                <figure key={p.file_path}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={urls[p.file_path]} alt={p.caption ?? "Installation"} className="h-48 w-full rounded object-cover" />
                  {p.caption && <figcaption className="mt-1 text-[10px] text-subtle">{p.caption}</figcaption>}
                </figure>
              ) : null,
            )}
          </div>
        </div>
      )}
    </>
  );
}

"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Button, Field } from "@/components/ui";
import { calcQuote, instalmentAmounts, QUOTE_FORMATS, type InstalmentInput } from "@/lib/quote-calc";
import { formatINR } from "@/lib/format";
import { TRIGGER_LABEL } from "@/lib/status";
import type { QuoteContext } from "./data";
import { saveQuotation, type QuotePayload } from "./actions";

type Line = QuotePayload["lines"][number];

const MILESTONES = [
  ["kickoff", "Project kickoff"],
  ["material_received", "Material received at site"],
  ["structure", "Structure installed"],
  ["panels", "Panels mounted"],
  ["inverter_wiring", "Inverter and wiring"],
  ["commissioning", "Testing and commissioning"],
  ["handover", "Handover"],
];

const PRESETS: Record<string, InstalmentInput[]> = {
  "Self-funded (advance / material / commissioning)": [
    { name: "Advance", payer: "customer", mode: "percent", value: 30, trigger: "on_order" },
    { name: "On material received at site", payer: "customer", mode: "percent", value: 50, trigger: "on_milestone", milestone_code: "material_received" },
    { name: "Balance on commissioning", payer: "customer", mode: "percent", value: 20, trigger: "on_milestone", milestone_code: "commissioning" },
  ],
  "Bank loan (margin + 2 tranches)": [
    { name: "Margin money", payer: "customer", mode: "percent", value: 20, trigger: "on_order" },
    { name: "Bank tranche 1", payer: "bank", mode: "percent", value: 60, trigger: "on_loan_sanction" },
    { name: "Bank tranche 2", payer: "bank", mode: "percent", value: 20, trigger: "after_wcr_so" },
  ],
};

export function QuoteBuilder({
  ctx,
  initial,
}: {
  ctx: QuoteContext;
  initial?: Partial<QuotePayload> & { id?: string; quoteLabel?: string };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const validity = ctx.settings.quote_validity_days ?? 15;

  const [kwp, setKwp] = useState(initial?.kwp ?? ctx.bom?.kwp ?? ctx.fallbackKwp ?? 3);
  const [systemType, setSystemType] = useState(initial?.systemType ?? ctx.bom?.system_type ?? "on_grid");
  const [validUntil, setValidUntil] = useState(() => initial?.validUntil ?? new Date(Date.now() + validity * 86400000 + 5.5 * 3600000).toISOString().slice(0, 10));
  const [siteAddress, setSiteAddress] = useState(
    initial?.siteAddress ?? [ctx.lead.address, ctx.lead.city, ctx.lead.pin].filter(Boolean).join(", "),
  );
  const [packagePricing, setPackagePricing] = useState(initial?.packagePricing ?? true);
  const [format, setFormat] = useState(
    initial?.format ?? (ctx.lead.segment !== "residential" ? "ci_boq" : (ctx.bom?.is_dcr ?? true) ? "pm_surya_ghar" : "residential_no_subsidy"),
  );
  const [lines, setLines] = useState<Line[]>(initial?.lines ?? ctx.bomLines);
  const [discountType, setDiscountType] = useState<"amount" | "percent">(initial?.discountType ?? "amount");
  const [discountValue, setDiscountValue] = useState(initial?.discountValue ?? 0);
  const [instalments, setInstalments] = useState<InstalmentInput[]>(
    initial?.instalments ?? PRESETS["Self-funded (advance / material / commissioning)"],
  );
  const [terms, setTerms] = useState(initial?.terms ?? ctx.terms);
  const [warranty, setWarranty] = useState(
    initial?.warranty ?? "Panels: 25 years performance, 12 years product. Inverter: 5–8 years. Workmanship: 5 years.",
  );

  const eligible = ctx.lead.segment === "residential" && (ctx.bom?.is_dcr ?? true);
  const c = useMemo(
    () =>
      calcQuote({
        lines,
        discountType: discountValue > 0 ? discountType : null,
        discountValue,
        intraState: ctx.lead.state_code === ctx.companyState,
        kwp,
        subsidyEligible: eligible,
        slabs: ctx.slabs,
        stateRule: ctx.stateRule,
        kwhPerKwYear: ctx.settings.kwh_per_kw_year ?? 1500,
        tariff: ctx.settings.tariff_per_kwh ?? 7,
      }),
    [lines, discountType, discountValue, kwp, eligible, ctx],
  );
  const amounts = instalmentAmounts(instalments, c.grandTotal);
  const instTotal = Math.round(amounts.reduce((s, a) => s + a, 0) * 100) / 100;
  const diff = Math.round((c.grandTotal - instTotal) * 100) / 100;
  const overLimit = c.discountPct > (ctx.settings.discount_approval_pct ?? 5);

  const setLine = (i: number, patch: Partial<Line>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const setInst = (i: number, patch: Partial<InstalmentInput>) => setInstalments(instalments.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  function save() {
    setError(null);
    start(async () => {
      const res = await saveQuotation({
        id: initial?.id,
        leadId: ctx.lead.id,
        kwp,
        systemType,
        validUntil,
        siteAddress,
        packagePricing,
        format,
        discountType,
        discountValue,
        lines,
        instalments,
        terms,
        warranty,
      });
      if (res.error) setError(res.error);
      else router.push(`/quotations/${res.id}`);
    });
  }

  return (
    <div className="grid gap-5 xl:grid-cols-3">
      <div className="space-y-5 xl:col-span-2">
        <section className="card grid gap-4 p-5 md:grid-cols-4">
          <Field label="System size (kWp)" required>
            <input value={kwp} onChange={(e) => setKwp(Number(e.target.value))} inputMode="decimal" className="input tabular" />
          </Field>
          <Field label="System type">
            <select value={systemType} onChange={(e) => setSystemType(e.target.value)} className="input">
              <option value="on_grid">On-grid</option>
              <option value="hybrid">Hybrid</option>
              <option value="off_grid">Off-grid</option>
            </select>
          </Field>
          <Field label="Valid until" hint={`Default ${validity} days`}>
            <input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className="input" />
          </Field>
          <Field label="Quotation format">
            <select value={format} onChange={(e) => setFormat(e.target.value)} className="input">
              {Object.entries(QUOTE_FORMATS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <label className="mt-1 flex items-center gap-2 text-[12px] text-subtle">
              <input type="checkbox" checked={!packagePricing} onChange={(e) => setPackagePricing(!e.target.checked)} /> Show item prices in the PDF (rate, GST, amount)
            </label>
          </Field>
          <Field label="Site address" className="md:col-span-4">
            <input value={siteAddress} onChange={(e) => setSiteAddress(e.target.value)} className="input" />
          </Field>
          {ctx.bomSource?.kind === "bom" && !initial && (
            <p className="text-[13px] text-success md:col-span-4">Items, makes and quantities are filled from the saved BOM ({ctx.bom?.kwp} kWp). Only check the rates.</p>
          )}
          {ctx.bomSource?.kind === "template" && !initial && (
            <p className="text-[13px] text-warning md:col-span-4">
              No BOM saved for this lead yet, so items are filled from the BOM template &quot;{ctx.bomSource.name}&quot; for {ctx.bomSource.kwp} kWp. Save the BOM from the survey to use the exact items.
            </p>
          )}
          {!ctx.bomSource && <p className="text-[13px] text-warning md:col-span-4">No BOM for this lead yet. Add lines by hand, use the per-kW price, or build the BOM from the survey first.</p>}
          {initial && ctx.bomSource?.kind === "bom" && (
            <div className="md:col-span-4">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  if (window.confirm("Replace the item lines with the latest saved BOM?")) {
                    setLines(ctx.bomLines);
                    if (ctx.bom) setKwp(ctx.bom.kwp);
                  }
                }}
              >
                Load items from BOM ({ctx.bom?.kwp} kWp)
              </Button>
            </div>
          )}
          <div className="md:col-span-4">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                const perKw = ctx.settings.default_price_per_kw ?? 55000;
                setFormat("per_kw");
                setLines([{ item_id: null, description: `Supply, installation and commissioning of ${kwp} kW ${systemType.replace("_", "-")} rooftop solar system`, make: null, quantity: kwp, unit: "kW", rate: perKw, gst_rate: 8.9 }]);
              }}
            >
              Quick quote: {kwp} kW × ₹{(ctx.settings.default_price_per_kw ?? 55000).toLocaleString("en-IN")}/kW
            </Button>
            <span className="ml-2 text-[11px] text-subtle">GST 8.9% = 70% supply at 5% + 30% service at 18% (edit if your CA advises otherwise)</span>
          </div>
        </section>

        <section className="card overflow-x-auto">
          <table className="w-full min-w-[820px] text-[13px]">
            <thead className="border-b border-line bg-muted/60 text-[11px] uppercase text-subtle">
              <tr>
                <th className="px-3 py-2 text-left">Item</th>
                <th className="w-28 px-3 py-2 text-left">Make</th>
                <th className="w-24 px-3 py-2 text-right">Qty</th>
                <th className="w-16 px-3 py-2 text-left">Unit</th>
                <th className="w-28 px-3 py-2 text-right">Rate ₹</th>
                <th className="w-20 px-3 py-2 text-right">GST %</th>
                <th className="w-28 px-3 py-2 text-right">Amount</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {lines.map((l, i) => (
                <tr key={i}>
                  <td className="px-3 py-1.5">
                    <select
                      value={l.item_id ?? ""}
                      onChange={(e) => {
                        const it = ctx.items.find((x) => x.id === e.target.value);
                        setLine(i, it ? { item_id: it.id, description: it.name, make: it.make, unit: it.unit, rate: it.standard_rate, gst_rate: it.gst_rate } : { item_id: null });
                      }}
                      className="input py-1"
                    >
                      <option value="">{l.description || "Select item"}</option>
                      {ctx.items.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-1.5">
                    <input value={l.make ?? ""} onChange={(e) => setLine(i, { make: e.target.value })} className="input py-1" />
                  </td>
                  <td className="px-3 py-1.5">
                    <input value={l.quantity} onChange={(e) => setLine(i, { quantity: Number(e.target.value) })} className="input py-1 text-right tabular" />
                  </td>
                  <td className="px-3 py-1.5 text-subtle">{l.unit}</td>
                  <td className="px-3 py-1.5">
                    <input value={l.rate} onChange={(e) => setLine(i, { rate: Number(e.target.value) })} className="input py-1 text-right tabular" />
                  </td>
                  <td className="px-3 py-1.5">
                    <input value={l.gst_rate} onChange={(e) => setLine(i, { gst_rate: Number(e.target.value) })} className="input py-1 text-right tabular" />
                  </td>
                  <td className="tabular px-3 py-1.5 text-right">{formatINR(l.quantity * l.rate)}</td>
                  <td>
                    <button type="button" onClick={() => setLines(lines.filter((_, j) => j !== i))} className="text-subtle hover:text-danger" aria-label="Remove">
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="border-t border-line p-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setLines([...lines, { item_id: null, description: "", make: null, quantity: 1, unit: "Nos", rate: 0, gst_rate: 18 }])}>
              <Plus size={14} /> Add line
            </Button>
          </div>
        </section>

        <section className="card p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[14px] font-semibold text-ink">Payment terms</h2>
            <select
              className="input h-8 w-auto py-0"
              value=""
              onChange={(e) => e.target.value && setInstalments(PRESETS[e.target.value])}
            >
              <option value="">Use a preset…</option>
              {Object.keys(PRESETS).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            {instalments.map((r, i) => (
              <div key={i} className="grid grid-cols-2 gap-2 rounded-md bg-muted/50 p-2 md:grid-cols-12">
                <input value={r.name} onChange={(e) => setInst(i, { name: e.target.value })} className="input col-span-2 md:col-span-3" placeholder="Name" />
                <select value={r.payer} onChange={(e) => setInst(i, { payer: e.target.value as "customer" | "bank" })} className="input md:col-span-2">
                  <option value="customer">Customer</option>
                  <option value="bank">Bank</option>
                </select>
                <div className="flex md:col-span-2">
                  <input value={r.value} onChange={(e) => setInst(i, { value: Number(e.target.value) })} className="input rounded-r-none text-right tabular" />
                  <select value={r.mode} onChange={(e) => setInst(i, { mode: e.target.value as "amount" | "percent" })} className="input w-16 rounded-l-none px-1">
                    <option value="percent">%</option>
                    <option value="amount">₹</option>
                  </select>
                </div>
                <select value={r.trigger} onChange={(e) => setInst(i, { trigger: e.target.value })} className="input md:col-span-2">
                  {Object.entries(TRIGGER_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                {r.trigger === "on_milestone" ? (
                  <select value={r.milestone_code ?? ""} onChange={(e) => setInst(i, { milestone_code: e.target.value })} className="input md:col-span-2">
                    {MILESTONES.map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                ) : r.trigger === "fixed_date" ? (
                  <input type="date" value={r.fixed_date ?? ""} onChange={(e) => setInst(i, { fixed_date: e.target.value })} className="input md:col-span-2" />
                ) : (
                  <span className="md:col-span-2" />
                )}
                <div className="flex items-center justify-end gap-2 md:col-span-1">
                  <span className="tabular text-[12px] text-subtle">{formatINR(amounts[i])}</span>
                  <button type="button" onClick={() => setInstalments(instalments.filter((_, j) => j !== i))} className="text-subtle hover:text-danger" aria-label="Remove">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-[13px]">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setInstalments([...instalments, { name: "Instalment", payer: "customer", mode: "amount", value: Math.max(diff, 0), trigger: "on_milestone", milestone_code: "commissioning" }])}
            >
              <Plus size={14} /> Add instalment
            </Button>
            {diff !== 0 ? (
              <>
                <span className="font-semibold text-danger">Instalments are {diff > 0 ? "short by" : "over by"} {formatINR(Math.abs(diff))}</span>
                {instalments.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      const last = instalments.length - 1;
                      setInst(last, { mode: "amount", value: Math.round((amounts[last] + diff) * 100) / 100 });
                    }}
                  >
                    Put the difference in the last instalment
                  </Button>
                )}
              </>
            ) : (
              <span className="text-cta">Instalments match the grand total.</span>
            )}
          </div>
        </section>

        <section className="card grid gap-4 p-5 md:grid-cols-2">
          <Field label="Terms and conditions">
            <textarea rows={5} value={terms} onChange={(e) => setTerms(e.target.value)} className="input" />
          </Field>
          <Field label="Warranty summary">
            <textarea rows={5} value={warranty} onChange={(e) => setWarranty(e.target.value)} className="input" />
          </Field>
        </section>
      </div>

      {/* Totals */}
      <aside className="space-y-5">
        <section className="card sticky top-20 p-5">
          <h2 className="mb-3 text-[14px] font-semibold text-ink">{initial?.quoteLabel ?? "New quotation"}</h2>
          <dl className="space-y-1.5 text-[13px]">
            <Row k="Subtotal" v={formatINR(c.subtotal)} />
            <div className="flex items-center justify-between gap-2">
              <dt className="text-subtle">Discount</dt>
              <dd className="flex items-center gap-1">
                <input value={discountValue} onChange={(e) => setDiscountValue(Number(e.target.value))} className="input h-7 w-24 py-0 text-right tabular" />
                <select value={discountType} onChange={(e) => setDiscountType(e.target.value as "amount" | "percent")} className="input h-7 w-14 px-1 py-0">
                  <option value="amount">₹</option>
                  <option value="percent">%</option>
                </select>
              </dd>
            </div>
            {c.discountAmount > 0 && <Row k={`Discount (${c.discountPct}%)`} v={`− ${formatINR(c.discountAmount)}`} />}
            {c.igst > 0 ? <Row k="IGST" v={formatINR(c.igst)} /> : (
              <>
                <Row k="CGST" v={formatINR(c.cgst)} />
                <Row k="SGST" v={formatINR(c.sgst)} />
              </>
            )}
            <div className="my-2 border-t border-line" />
            <Row k="Grand total" v={formatINR(c.grandTotal)} strong />
            <Row k="Central subsidy" v={`− ${formatINR(c.central)}`} />
            <Row k="State subsidy" v={`− ${formatINR(c.state)}`} />
            <Row k="Net cost to customer" v={formatINR(c.netCost)} strong />
            <p className="pt-1 text-[11px] text-subtle">
              Customer pays the full grand total. Subsidy comes from the government straight to the customer&apos;s bank account.
            </p>
            {!eligible && <p className="text-[12px] text-warning">Not eligible for subsidy ({ctx.lead.segment !== "residential" ? ctx.lead.segment : "non-DCR panels"}).</p>}
            <div className="my-2 border-t border-line" />
            <Row k="Annual generation" v={`${c.annualGeneration.toLocaleString("en-IN")} kWh`} />
            <Row k="Annual savings" v={formatINR(c.annualSavings)} />
            <Row k="Payback" v={c.payback ? `${c.payback} years` : "—"} />
          </dl>
          {overLimit && (
            <p className="mt-3 rounded bg-warning/10 px-2 py-1.5 text-[12px] text-warning">
              Discount is above {ctx.settings.discount_approval_pct ?? 5}%. Owner approval is needed before sending.
            </p>
          )}
          {c.netCost < 0 && <p className="mt-3 text-[12px] text-danger">Net cost cannot be below zero.</p>}
          {error && <p className="mt-3 text-[12px] text-danger">{error}</p>}
          <Button className="mt-4 w-full" disabled={pending || diff !== 0 || c.netCost < 0} onClick={save}>
            {pending ? "Saving…" : "Save draft"}
          </Button>
        </section>
      </aside>
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-2 ${strong ? "text-[15px] font-semibold text-ink" : ""}`}>
      <dt className={strong ? "" : "text-subtle"}>{k}</dt>
      <dd className="tabular">{v}</dd>
    </div>
  );
}

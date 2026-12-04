// Quotation maths, shared by the builder (live preview) and the server (source of truth).
// Money is rounded to paise at each step so totals always add up.

export type CalcLine = { quantity: number; rate: number; gst_rate: number };
export type Slab = { from_kw: number; to_kw: number; rate_per_kw: number; max_amount: number | null };
export type StateRule = { rate_per_kw: number; max_amount: number | null } | null;
export type InstalmentInput = {
  name: string;
  payer: "customer" | "bank";
  mode: "amount" | "percent";
  value: number;
  trigger: string;
  milestone_code?: string | null;
  fixed_date?: string | null;
};

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function centralSubsidy(kwp: number, slabs: Slab[]): number {
  let total = 0;
  let cap = 0;
  for (const s of [...slabs].sort((a, b) => a.from_kw - b.from_kw)) {
    const portion = Math.max(0, Math.min(kwp, Number(s.to_kw)) - Number(s.from_kw));
    total += portion * Number(s.rate_per_kw);
    if (s.max_amount) cap = Math.max(cap, Number(s.max_amount));
  }
  return r2(cap ? Math.min(total, cap) : total);
}

export function stateSubsidy(kwp: number, rule: StateRule): number {
  if (!rule) return 0;
  const v = kwp * Number(rule.rate_per_kw);
  return r2(rule.max_amount && Number(rule.max_amount) > 0 ? Math.min(v, Number(rule.max_amount)) : v);
}

export function calcQuote(input: {
  lines: CalcLine[];
  discountType: "amount" | "percent" | null;
  discountValue: number;
  intraState: boolean;
  kwp: number;
  subsidyEligible: boolean;
  slabs: Slab[];
  stateRule: StateRule;
  kwhPerKwYear: number;
  tariff: number;
}) {
  const subtotal = r2(input.lines.reduce((s, l) => s + l.quantity * l.rate, 0));
  const discountAmount = r2(
    input.discountType === "percent" ? (subtotal * input.discountValue) / 100 : input.discountType === "amount" ? input.discountValue : 0,
  );
  const ratio = subtotal > 0 ? discountAmount / subtotal : 0;
  const gst = r2(input.lines.reduce((s, l) => s + r2(l.quantity * l.rate * (1 - ratio) * (l.gst_rate / 100)), 0));
  const cgst = input.intraState ? r2(gst / 2) : 0;
  const sgst = input.intraState ? r2(gst - cgst) : 0;
  const igst = input.intraState ? 0 : gst;
  const grandTotal = r2(subtotal - discountAmount + gst);
  const central = input.subsidyEligible ? centralSubsidy(input.kwp, input.slabs) : 0;
  const state = input.subsidyEligible ? stateSubsidy(input.kwp, input.stateRule) : 0;
  const totalSubsidy = r2(central + state);
  const netCost = r2(grandTotal - totalSubsidy);
  const annualGeneration = Math.round(input.kwp * input.kwhPerKwYear);
  const annualSavings = r2(annualGeneration * input.tariff);
  const payback = annualSavings > 0 ? Math.round((Math.max(netCost, 0) / annualSavings) * 10) / 10 : null;
  const discountPct = subtotal > 0 ? r2((discountAmount / subtotal) * 100) : 0;
  return { subtotal, discountAmount, discountPct, gst, cgst, sgst, igst, grandTotal, central, state, totalSubsidy, netCost, annualGeneration, annualSavings, payback };
}

export function instalmentAmounts(rows: InstalmentInput[], grandTotal: number): number[] {
  return rows.map((r) => r2(r.mode === "percent" ? (grandTotal * r.value) / 100 : r.value));
}

export const QUOTE_FORMATS: Record<string, string> = {
  pm_surya_ghar: "PM Surya Ghar (residential, with subsidy)",
  residential_no_subsidy: "Residential (no subsidy)",
  ci_boq: "Commercial & industrial, itemised BOQ",
  per_kw: "Per-kW lump sum",
  proforma: "Proforma invoice style",
  hindi: "Residential rooftop (Hindi)",
  off_grid: "Off-grid with battery",
  hybrid: "Hybrid system",
  epc_turnkey: "EPC turnkey with scope of work",
  two_option: "Two-option comparison",
};

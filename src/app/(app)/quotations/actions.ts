"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can, getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { calcQuote, instalmentAmounts, type InstalmentInput } from "@/lib/quote-calc";
import { loadQuoteContext } from "./data";

type Res = { error?: string; ok?: string };
const dbError = (m: string) => (m.includes("row-level security") ? "You do not have permission to do this." : m);

export type QuotePayload = {
  id?: string;
  leadId: string;
  kwp: number;
  systemType: string;
  validUntil: string;
  siteAddress: string;
  packagePricing: boolean;
  format: string;
  discountType: "amount" | "percent" | null;
  discountValue: number;
  lines: { item_id: string | null; description: string; make: string | null; quantity: number; unit: string; rate: number; gst_rate: number }[];
  instalments: InstalmentInput[];
  terms: string;
  warranty: string;
};

/** Saves a draft quotation. Totals are recalculated here, never trusted from the browser. */
export async function saveQuotation(p: QuotePayload): Promise<Res & { id?: string }> {
  const user = await getCurrentUser();
  if (!can(user, "quotation", p.id ? "edit" : "create")) return { error: "You do not have permission to do this." };
  const ctx = await loadQuoteContext(p.leadId);
  if (!ctx) return { error: "Lead not found." };
  const lines = p.lines.filter((l) => l.description && l.quantity > 0);
  if (!lines.length) return { error: "Add at least one line." };
  if (!(p.kwp > 0)) return { error: "Enter the system size." };

  const c = calcQuote({
    lines,
    discountType: p.discountValue > 0 ? p.discountType : null,
    discountValue: p.discountValue,
    intraState: ctx.lead.state_code === ctx.companyState,
    kwp: p.kwp,
    subsidyEligible: ctx.lead.segment === "residential" && (ctx.bom?.is_dcr ?? true),
    slabs: ctx.slabs,
    stateRule: ctx.stateRule,
    kwhPerKwYear: ctx.settings.kwh_per_kw_year ?? 1500,
    tariff: ctx.settings.tariff_per_kwh ?? 7,
  });
  if (c.netCost < 0) return { error: "Net customer cost cannot be below zero. Reduce the discount." };
  const amounts = instalmentAmounts(p.instalments, c.grandTotal);
  const instTotal = Math.round(amounts.reduce((s, a) => s + a, 0) * 100) / 100;
  if (Math.abs(instTotal - c.grandTotal) > 0.009) {
    return { error: `Instalments add up to ₹${instTotal.toLocaleString("en-IN")} but the grand total is ₹${c.grandTotal.toLocaleString("en-IN")}. They must match.` };
  }

  const supabase = await createClient();
  const head = {
    lead_id: p.leadId,
    bom_id: ctx.bom?.id ?? null,
    salesperson_id: ctx.lead.assigned_to,
    valid_until: p.validUntil,
    site_address: p.siteAddress || null,
    kwp: p.kwp,
    system_type: p.systemType,
    package_pricing: p.packagePricing,
    format: p.format || "pm_surya_ghar",
    place_of_supply: ctx.lead.state_code,
    subtotal: c.subtotal,
    discount_type: p.discountValue > 0 ? p.discountType : null,
    discount_value: p.discountValue > 0 ? p.discountValue : 0,
    discount_amount: c.discountAmount,
    cgst: c.cgst,
    sgst: c.sgst,
    igst: c.igst,
    grand_total: c.grandTotal,
    central_subsidy: c.central,
    state_subsidy: c.state,
    annual_generation_kwh: c.annualGeneration,
    annual_savings: c.annualSavings,
    payback_years: c.payback,
    terms: p.terms || null,
    warranty_summary: p.warranty || null,
    approved_by: null,
    approved_at: null,
  };

  let id = p.id;
  if (id) {
    const { data: cur } = await supabase.from("quotations").select("status").eq("id", id).single();
    if (cur?.status !== "draft") return { error: "Only a draft can be edited. Revise a sent quotation instead." };
    const { error } = await supabase.from("quotations").update(head).eq("id", id);
    if (error) return { error: dbError(error.message) };
    const d1 = await supabase.from("quote_lines").delete().eq("quotation_id", id);
    const d2 = await supabase.from("quote_instalments").delete().eq("quotation_id", id);
    if (d1.error || d2.error) return { error: dbError((d1.error ?? d2.error)!.message) };
  } else {
    const { data: no, error: nErr } = await supabase.rpc("next_doc_number", { p_doc_type: "QT" });
    if (nErr) return { error: dbError(nErr.message) };
    const { data, error } = await supabase.from("quotations").insert({ ...head, quote_no: no, status: "draft" }).select("id").single();
    if (error || !data) return { error: dbError(error?.message ?? "Could not save") };
    id = data.id;
  }
  const { error: lErr } = await supabase.from("quote_lines").insert(lines.map((l, i) => ({ ...l, quotation_id: id, sort_order: i })));
  if (lErr) return { error: dbError(lErr.message) };
  const { error: iErr } = await supabase.from("quote_instalments").insert(
    p.instalments.map((r, i) => ({
      quotation_id: id,
      name: r.name,
      payer: r.payer,
      mode: r.mode,
      value: r.value,
      amount: amounts[i],
      trigger: r.trigger,
      milestone_code: r.trigger === "on_milestone" ? r.milestone_code : null,
      fixed_date: r.trigger === "fixed_date" ? r.fixed_date : null,
      sort_order: i,
    })),
  );
  if (iErr) return { error: dbError(iErr.message) };
  revalidatePath("/quotations");
  revalidatePath(`/leads/${p.leadId}`);
  return { ok: "Saved", id };
}

async function setStatus(id: string, patch: Record<string, unknown>) {
  const supabase = await createClient();
  const { error } = await supabase.from("quotations").update(patch).eq("id", id);
  revalidatePath(`/quotations/${id}`);
  revalidatePath("/quotations");
  return error ? dbError(error.message) : null;
}

/** Send: goes to Owner approval first when the discount is above the limit. */
export async function sendQuotation(formData: FormData) {
  const user = await getCurrentUser();
  const id = String(formData.get("id"));
  const supabase = await createClient();
  const { data: q } = await supabase.from("quotations").select("subtotal, discount_amount, approved_by, status").eq("id", id).single();
  const { data: lim } = await supabase.from("app_settings").select("value").eq("key", "discount_approval_pct").single();
  if (!q) return;
  const pct = q.subtotal > 0 ? (q.discount_amount / q.subtotal) * 100 : 0;
  let err: string | null;
  if (pct > Number(lim?.value ?? 5) && !q.approved_by) {
    err = await setStatus(id, user.isAdmin ? { status: "sent", approved_by: user.id, approved_at: new Date().toISOString() } : { status: "pending_approval" });
  } else {
    err = await setStatus(id, { status: "sent" });
  }
  if (err) redirect(`/quotations/${id}?error=${encodeURIComponent(err)}`);
}

export async function approveQuotation(formData: FormData) {
  const user = await getCurrentUser();
  if (!user.isAdmin) return;
  const id = String(formData.get("id"));
  const err = await setStatus(id, { approved_by: user.id, approved_at: new Date().toISOString(), status: "sent" });
  if (err) redirect(`/quotations/${id}?error=${encodeURIComponent(err)}`);
}

export async function markNegotiation(formData: FormData) {
  await getCurrentUser();
  const id = String(formData.get("id"));
  const err = await setStatus(id, { status: "negotiation" });
  if (err) redirect(`/quotations/${id}?error=${encodeURIComponent(err)}`);
}

/** Close a sent / negotiation quotation as Lost or Junk (the lead follows). */
export async function closeQuotation(formData: FormData) {
  await getCurrentUser();
  const id = String(formData.get("id"));
  const outcome = String(formData.get("outcome") ?? "lost");
  const reason = String(formData.get("reason") ?? "").trim() || null;
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_quotation", { p_quote: id, p_outcome: outcome, p_reason: reason });
  revalidatePath(`/quotations/${id}`);
  revalidatePath("/quotations");
  revalidatePath("/leads");
  if (error) redirect(`/quotations/${id}?error=${encodeURIComponent(dbError(error.message))}`);
}

export async function reviseQuotation(formData: FormData) {
  await getCurrentUser();
  const id = String(formData.get("id"));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("revise_quotation", { p_quote: id });
  if (error) redirect(`/quotations/${id}?error=${encodeURIComponent(dbError(error.message))}`);
  revalidatePath("/quotations");
  redirect(`/quotations/${data}/edit`);
}

export async function acceptQuotation(_prev: Res, formData: FormData): Promise<Res> {
  await getCurrentUser();
  const id = String(formData.get("id"));
  const mode = String(formData.get("payment_mode"));
  const num = (k: string) => (formData.get(k) ? Number(formData.get(k)) : null);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_quotation", {
    p_quote: id,
    p_payment_mode: mode,
    p_financier: (formData.get("financier_id") as string) || null,
    p_loan_amount: num("loan_amount"),
    p_advance: num("advance") ?? 0,
    p_advance_mode: String(formData.get("advance_mode") ?? "upi"),
    p_advance_ref: (formData.get("advance_ref") as string) || null,
    p_target: (formData.get("target_date") as string) || null,
    p_manager: (formData.get("manager_id") as string) || null,
  });
  if (error) return { error: dbError(error.message) };
  revalidatePath("/quotations");
  revalidatePath("/projects");
  redirect(`/projects/${data}`);
}

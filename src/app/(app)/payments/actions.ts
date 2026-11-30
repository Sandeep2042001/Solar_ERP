"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const dbError = (m: string) => (m.includes("row-level security") ? "You do not have permission to do this." : m);
const go = (back: string, error?: string | null) => redirect(error ? `${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent(error)}` : back);

/** Record a receipt and allocate it to one instalment, or to open instalments oldest first. */
export async function recordReceipt(formData: FormData) {
  await getCurrentUser();
  const projectId = String(formData.get("project_id"));
  const back = String(formData.get("back"));
  const amount = Math.round(Number(formData.get("amount")) * 100) / 100;
  const target = String(formData.get("instalment_id") ?? "auto");
  if (!(amount > 0)) go(back, "Enter the amount received.");
  const supabase = await createClient();

  const { data: inst } = await supabase
    .from("instalments_v")
    .select("id, balance, status, payer, sort_order")
    .eq("project_id", projectId)
    .gt("balance", 0)
    .order("sort_order");
  const open = (inst ?? []).filter((i) => target === "auto" || i.id === target);
  const capacity = open.reduce((s, i) => s + Number(i.balance), 0);
  if (amount > capacity + 0.001) go(back, `Amount is more than the balance due (₹${capacity.toLocaleString("en-IN")}).`);

  const { data: no, error: nErr } = await supabase.rpc("next_doc_number", { p_doc_type: "RCT" });
  if (nErr) go(back, dbError(nErr.message));
  const { data: rc, error } = await supabase
    .from("receipts")
    .insert({
      receipt_no: no,
      project_id: projectId,
      receipt_date: String(formData.get("receipt_date") ?? "") || undefined,
      mode: String(formData.get("mode")),
      reference: String(formData.get("reference") ?? "") || null,
      amount,
    })
    .select("id")
    .single();
  if (error || !rc) go(back, dbError(error?.message ?? "Could not save"));

  // Due / overdue first, then the rest in schedule order.
  const rank = (s: string) => (s === "overdue" ? 0 : s === "due" || s === "partially_paid" ? 1 : 2);
  let left = amount;
  for (const i of [...open].sort((a, b) => rank(a.status) - rank(b.status) || a.sort_order - b.sort_order)) {
    if (left <= 0) break;
    const take = Math.min(left, Number(i.balance));
    const { error: aErr } = await supabase.from("receipt_allocations").insert({ receipt_id: rc!.id, instalment_id: i.id, amount: take });
    if (aErr) go(back, dbError(aErr.message));
    left = Math.round((left - take) * 100) / 100;
  }
  revalidatePath(`/projects/${projectId}`);
  revalidatePath(`/payments/${projectId}`);
  revalidatePath("/payments");
  go(back);
}

const LOAN_FIELDS = [
  "financier_id", "loan_type", "status", "applied_date", "requested_amount", "documents_pending", "sanction_date", "sanction_amount",
  "tranche1_date", "tranche1_amount", "tranche1_utr", "tranche2_date", "tranche2_amount", "tranche2_utr", "rejection_reason",
];

export async function saveLoan(formData: FormData) {
  await getCurrentUser();
  const projectId = String(formData.get("project_id"));
  const back = String(formData.get("back"));
  const patch: Record<string, unknown> = {};
  for (const k of LOAN_FIELDS) if (formData.has(k)) patch[k] = String(formData.get(k) ?? "").trim() || null;
  for (const k of ["requested_amount", "sanction_amount", "tranche1_amount", "tranche2_amount"]) if (patch[k] != null) patch[k] = Number(patch[k]);
  // Status follows the data where it can.
  if (patch.tranche2_date) patch.status = "fully_disbursed";
  else if (patch.tranche1_date && !["rejected"].includes(String(patch.status))) patch.status = "tranche1_received";
  else if (patch.sanction_date && ["to_apply", "applied", "documents_pending"].includes(String(patch.status))) patch.status = "sanctioned";
  const supabase = await createClient();
  const { error } = await supabase.from("loans").update(patch).eq("project_id", projectId);
  revalidatePath(`/payments/${projectId}`);
  revalidatePath(`/projects/${projectId}`);
  go(back, error && dbError(error.message));
}

export async function createInvoice(formData: FormData) {
  await getCurrentUser();
  const projectId = String(formData.get("project_id"));
  const back = String(formData.get("back"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_invoice", { p_project: projectId });
  revalidatePath(`/payments/${projectId}`);
  go(back, error && dbError(error.message));
}

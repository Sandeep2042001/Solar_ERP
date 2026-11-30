"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const dbError = (m: string) => (m.includes("row-level security") ? "You do not have permission to do this." : m);
const go = (back: string, error?: string | null): never =>
  redirect(error ? `${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent(error)}` : back);
const r2 = (n: number) => Math.round(n * 100) / 100;

export async function createBill(formData: FormData) {
  await getCurrentUser();
  const poId = String(formData.get("po_id"));
  const back = `/vendor-bills/new?po=${poId}`;
  const supabase = await createClient();
  const { data: po } = await supabase.from("purchase_orders").select("vendor_id").eq("id", poId).single();
  const lines: { po_line_id: string; quantity: number; rate: number; gst: number }[] = [];
  for (const [k, v] of formData.entries()) {
    if (!k.startsWith("qty_") || !Number(v)) continue;
    const id = k.slice(4);
    lines.push({ po_line_id: id, quantity: Number(v), rate: Number(formData.get(`rate_${id}`)), gst: Number(formData.get(`gst_${id}`) ?? 0) });
  }
  if (!lines.length) go(back, "Enter the billed quantity on at least one line.");
  const taxable = r2(lines.reduce((s, l) => s + l.quantity * l.rate, 0));
  const gst = r2(lines.reduce((s, l) => s + (l.quantity * l.rate * l.gst) / 100, 0));
  const tds = r2(Number(formData.get("tds_amount") ?? 0) || 0);
  const { data: bill, error } = await supabase
    .from("vendor_bills")
    .insert({
      vendor_id: po!.vendor_id,
      po_id: poId,
      grn_id: String(formData.get("grn_id") ?? "") || null,
      bill_no: String(formData.get("bill_no") ?? "").trim(),
      bill_date: String(formData.get("bill_date")),
      taxable_amount: taxable,
      gst_amount: gst,
      tds_amount: tds,
      total_amount: r2(taxable + gst),
    })
    .select("id")
    .single();
  if (error || !bill) go(back, dbError(error?.message ?? "Could not save"));
  const { error: lErr } = await supabase.from("vendor_bill_lines").insert(lines.map((l) => ({ bill_id: bill!.id, po_line_id: l.po_line_id, quantity: l.quantity, rate: l.rate })));
  if (lErr) go(back, dbError(lErr.message));
  await supabase.rpc("match_vendor_bill", { p_bill: bill!.id });
  revalidatePath("/vendor-bills");
  go(`/vendor-bills/${bill!.id}`);
}

export async function billAction(formData: FormData) {
  await getCurrentUser();
  const id = String(formData.get("bill_id"));
  const action = String(formData.get("action"));
  const back = `/vendor-bills/${id}`;
  const supabase = await createClient();
  const { error } =
    action === "match"
      ? await supabase.rpc("match_vendor_bill", { p_bill: id })
      : await supabase.rpc("approve_vendor_bill", { p_bill: id });
  revalidatePath(back);
  revalidatePath("/vendor-bills");
  go(back, error && dbError(error.message));
}

export async function payBill(formData: FormData) {
  await getCurrentUser();
  const id = String(formData.get("bill_id"));
  const back = `/vendor-bills/${id}`;
  const amount = r2(Number(formData.get("amount")));
  if (!(amount > 0)) go(back, "Enter the amount paid.");
  const supabase = await createClient();
  const { data: bill } = await supabase.from("vendor_bills").select("vendor_id, status, total_amount, tds_amount, paid_amount").eq("id", id).single();
  if (!bill || !["approved", "partially_paid"].includes(bill.status)) go(back, "Only approved bills can be paid.");
  const balance = r2(Number(bill!.total_amount) - Number(bill!.tds_amount) - Number(bill!.paid_amount));
  if (amount > balance) go(back, `Amount is more than the balance payable (₹${balance.toLocaleString("en-IN")}).`);
  const { data: pay, error } = await supabase
    .from("vendor_payments")
    .insert({
      vendor_id: bill!.vendor_id,
      payment_date: String(formData.get("payment_date") ?? "") || undefined,
      mode: String(formData.get("mode")),
      reference: String(formData.get("reference") ?? "") || null,
      amount,
    })
    .select("id")
    .single();
  if (error || !pay) go(back, dbError(error?.message ?? "Could not save"));
  const { error: aErr } = await supabase.from("vendor_payment_allocations").insert({ payment_id: pay!.id, bill_id: id, amount });
  if (aErr) {
    await supabase.from("vendor_payments").delete().eq("id", pay!.id);
    go(back, dbError(aErr.message));
  }
  revalidatePath(back);
  revalidatePath("/vendor-bills");
  go(back);
}

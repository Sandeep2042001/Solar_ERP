"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can, getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isValidGstin } from "@/lib/gstin";

const dbError = (m: string) => (m.includes("row-level security") ? "You do not have permission to do this." : m);
const go = (back: string, error?: string | null): never =>
  redirect(error ? `${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent(error)}` : back);
const r2 = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------------
// Purchase requisition
// ---------------------------------------------------------------------------
export async function savePrLines(formData: FormData) {
  const user = await getCurrentUser();
  const prId = String(formData.get("pr_id"));
  const back = `/purchase/pr/${prId}`;
  const approveOver = formData.get("approve_over") === "on" && (user.isAdmin || can(user, "projects", "edit"));
  const supabase = await createClient();
  for (const [k, v] of formData.entries()) {
    if (!k.startsWith("qty_")) continue;
    const id = k.slice(4);
    const patch: Record<string, unknown> = { quantity: Number(v) };
    if (approveOver) patch.over_bom_approved_by = user.id;
    const { error } = await supabase.from("pr_lines").update(patch).eq("id", id).eq("pr_id", prId);
    if (error) go(back, dbError(error.message));
  }
  if (formData.get("intent") === "submit") {
    const { error } = await supabase.from("purchase_requisitions").update({ status: "submitted", submitted_at: new Date().toISOString() }).eq("id", prId);
    if (error) go(back, dbError(error.message));
  }
  revalidatePath(back);
  go(back);
}

export async function addPrLine(formData: FormData) {
  await getCurrentUser();
  const prId = String(formData.get("pr_id"));
  const supabase = await createClient();
  const { error } = await supabase.from("pr_lines").insert({
    pr_id: prId,
    item_id: String(formData.get("item_id")),
    bom_qty: Number(formData.get("quantity")),
    quantity: Number(formData.get("quantity")),
  });
  revalidatePath(`/purchase/pr/${prId}`);
  go(`/purchase/pr/${prId}`, error && dbError(error.message));
}

// ---------------------------------------------------------------------------
// RFQ: one vendor's rates for the PR lines
// ---------------------------------------------------------------------------
export async function saveVendorQuote(formData: FormData) {
  await getCurrentUser();
  const prId = String(formData.get("pr_id"));
  const vendorId = String(formData.get("vendor_id"));
  const back = `/purchase/pr/${prId}?tab=rfq`;
  if (!vendorId) go(back, "Choose a vendor.");
  const supabase = await createClient();
  let { data: rfq } = await supabase.from("rfqs").select("id").eq("pr_id", prId).maybeSingle();
  if (!rfq) {
    const res = await supabase.from("rfqs").insert({ pr_id: prId }).select("id").single();
    if (res.error) go(back, dbError(res.error.message));
    rfq = res.data;
  }
  const delivery = Number(formData.get("delivery_days")) || null;
  for (const [k, v] of formData.entries()) {
    if (!k.startsWith("rate_") || String(v).trim() === "") continue;
    const lineId = k.slice(5);
    const { error } = await supabase.from("rfq_quotes").upsert(
      {
        rfq_id: rfq!.id,
        vendor_id: vendorId,
        pr_line_id: lineId,
        rate: Number(v),
        gst_rate: Number(formData.get(`gst_${lineId}`) ?? 0),
        freight: Number(formData.get(`freight_${lineId}`) ?? 0) || 0,
        delivery_days: delivery,
      },
      { onConflict: "rfq_id,vendor_id,pr_line_id" },
    );
    if (error) go(back, dbError(error.message));
  }
  await supabase.from("purchase_requisitions").update({ status: "rfq_sent" }).eq("id", prId).in("status", ["draft", "submitted"]);
  revalidatePath(`/purchase/pr/${prId}`);
  go(back);
}

/** Create one PO per chosen vendor from the selected RFQ rates. */
export async function createPurchaseOrders(formData: FormData) {
  await getCurrentUser();
  const prId = String(formData.get("pr_id"));
  const back = `/purchase/pr/${prId}?tab=rfq`;
  const supabase = await createClient();
  const { data: pr } = await supabase.from("purchase_requisitions").select("id, project_id, project:projects(site_address)").eq("id", prId).single();
  if (!pr) go(back, "Requisition not found.");
  const picks: string[] = [];
  for (const [k, v] of formData.entries()) if (k.startsWith("pick_") && v) picks.push(String(v));
  if (!picks.length) go(back, "Select a vendor rate for at least one line.");

  const { data: quotes } = await supabase
    .from("rfq_quotes")
    .select("id, vendor_id, pr_line_id, rate, gst_rate, freight, delivery_days, pr_line:pr_lines(item_id, quantity)")
    .in("id", picks);
  const { data: already } = await supabase.from("po_lines").select("pr_line_id").in("pr_line_id", (quotes ?? []).map((q) => q.pr_line_id));
  const done = new Set((already ?? []).map((a) => a.pr_line_id));

  const byVendor = new Map<string, typeof quotes>();
  for (const q of quotes ?? []) {
    if (done.has(q.pr_line_id)) continue;
    byVendor.set(q.vendor_id, [...(byVendor.get(q.vendor_id) ?? []), q]);
  }
  if (!byVendor.size) go(back, "PO already created for the selected lines.");

  const shipTo = (pr!.project as unknown as { site_address: string | null })?.site_address ?? "Customer site";
  let lastPo = "";
  for (const [vendorId, lines] of byVendor) {
    const rows = lines!.map((q) => {
      const pl = q.pr_line as unknown as { item_id: string; quantity: number };
      return { item_id: pl.item_id, pr_line_id: q.pr_line_id, quantity: Number(pl.quantity), rate: Number(q.rate), gst_rate: Number(q.gst_rate), freight: Number(q.freight) * Number(pl.quantity), days: q.delivery_days };
    });
    const subtotal = r2(rows.reduce((s, l) => s + l.quantity * l.rate, 0));
    const tax = r2(rows.reduce((s, l) => s + (l.quantity * l.rate * l.gst_rate) / 100, 0));
    const freight = r2(rows.reduce((s, l) => s + l.freight, 0));
    const days = Math.max(0, ...rows.map((l) => l.days ?? 0));
    const { data: no } = await supabase.rpc("next_doc_number", { p_doc_type: "PO" });
    const { data: po, error } = await supabase
      .from("purchase_orders")
      .insert({
        po_no: no,
        vendor_id: vendorId,
        project_id: pr!.project_id,
        pr_id: prId,
        ship_to: shipTo,
        delivery_date: days ? new Date(Date.now() + days * 86400000).toISOString().slice(0, 10) : null,
        subtotal: r2(subtotal + freight),
        tax_total: tax,
        grand_total: r2(subtotal + freight + tax),
        terms: freight ? `Includes freight ₹${freight.toLocaleString("en-IN")}. Deliver to the customer's site.` : "Deliver to the customer's site.",
        status: "draft",
      })
      .select("id")
      .single();
    if (error || !po) go(back, dbError(error?.message ?? "Could not create PO"));
    const { error: lErr } = await supabase.from("po_lines").insert(
      rows.map((l) => ({ po_id: po!.id, item_id: l.item_id, pr_line_id: l.pr_line_id, quantity: l.quantity, rate: l.rate, gst_rate: l.gst_rate })),
    );
    if (lErr) go(back, dbError(lErr.message));
    await supabase.from("rfq_quotes").update({ is_selected: true }).in("id", lines!.map((q) => q.id));
    lastPo = po!.id;
  }

  const { count: total } = await supabase.from("pr_lines").select("id", { count: "exact", head: true }).eq("pr_id", prId);
  const { data: pl } = await supabase.from("po_lines").select("pr_line_id, po:purchase_orders!inner(pr_id, status)").eq("po.pr_id", prId);
  const covered = new Set((pl ?? []).map((x) => x.pr_line_id)).size;
  await supabase.from("purchase_requisitions").update({ status: covered >= (total ?? 0) ? "po_created" : "po_partial" }).eq("id", prId);
  revalidatePath("/purchase");
  go(byVendor.size === 1 ? `/purchase/po/${lastPo}` : `/purchase/pr/${prId}?tab=rfq`);
}

// ---------------------------------------------------------------------------
// Purchase order actions
// ---------------------------------------------------------------------------
export async function poAction(formData: FormData) {
  const user = await getCurrentUser();
  const id = String(formData.get("po_id"));
  const action = String(formData.get("action"));
  const back = `/purchase/po/${id}`;
  const supabase = await createClient();
  const { data: po } = await supabase.from("purchase_orders").select("grand_total, status, approved_by").eq("id", id).single();
  const { data: lim } = await supabase.from("app_settings").select("value").eq("key", "po_approval_limit").single();
  const limit = Number(lim?.value ?? 200000);
  let patch: Record<string, unknown> = {};
  if (action === "submit") {
    patch = Number(po?.grand_total) > limit && !po?.approved_by
      ? user.isAdmin
        ? { status: "approved", approved_by: user.id, approved_at: new Date().toISOString() }
        : { status: "pending_approval" }
      : { status: "approved" };
  } else if (action === "approve") {
    if (!user.isAdmin) go(back, "Only the Owner can approve.");
    patch = { status: "approved", approved_by: user.id, approved_at: new Date().toISOString() };
  } else if (action === "send") {
    patch = { status: "sent" };
  } else if (action === "cancel") {
    patch = { status: "cancelled", cancel_reason: String(formData.get("reason") ?? "") || "Cancelled" };
  } else if (action === "close") {
    patch = { status: "closed" };
  } else if (action === "dates") {
    patch = { delivery_date: String(formData.get("delivery_date") ?? "") || null, ship_to: String(formData.get("ship_to") ?? "") };
  }
  const { error } = await supabase.from("purchase_orders").update(patch).eq("id", id);
  revalidatePath(back);
  revalidatePath("/purchase");
  go(back, error && dbError(error.message));
}

// ---------------------------------------------------------------------------
// Vendors
// ---------------------------------------------------------------------------
export async function saveVendor(formData: FormData) {
  await getCurrentUser();
  const id = String(formData.get("id") ?? "");
  const s = (k: string) => String(formData.get(k) ?? "").trim() || null;
  const row = {
    name: s("name"),
    gstin: s("gstin")?.toUpperCase() ?? null,
    pan: s("pan")?.toUpperCase() ?? null,
    contact_person: s("contact_person"),
    mobile: s("mobile"),
    email: s("email"),
    billing_address: s("billing_address"),
    state_code: s("state_code"),
    bank_name: s("bank_name"),
    bank_account: s("bank_account"),
    bank_ifsc: s("bank_ifsc"),
    payment_terms_days: Number(formData.get("payment_terms_days") ?? 0) || 0,
    categories: formData.getAll("categories").map(String),
    is_almm_dcr: formData.get("is_almm_dcr") === "on",
    rating: Number(formData.get("rating")) || null,
    is_active: formData.get("is_active") === "on",
  };
  if (!row.name) go("/vendors?new=1", "Vendor name is required.");
  if (row.gstin && !isValidGstin(row.gstin)) go(id ? `/vendors?edit=${id}` : "/vendors?new=1", "GSTIN is not valid (format or check digit is wrong).");
  const supabase = await createClient();
  const { error } = id ? await supabase.from("vendors").update(row).eq("id", id) : await supabase.from("vendors").insert(row);
  revalidatePath("/vendors");
  go("/vendors", error && dbError(error.message));
}

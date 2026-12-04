"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const dbError = (m: string) => (m.includes("row-level security") ? "You do not have permission to do this." : m);
const go = (back: string, error?: string | null): never =>
  redirect(error ? `${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent(error)}` : back);
const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim() || null;

export async function createTicket(formData: FormData) {
  await getCurrentUser();
  const supabase = await createClient();
  const projectId = s(formData, "project_id");
  if (!projectId || !s(formData, "description")) go("/after-sales/new", "Choose the project and describe the issue.");
  const { data: w } = await supabase.from("warranty_v").select("product_warranty_until").eq("project_id", projectId!).order("product_warranty_until", { ascending: false }).limit(1).maybeSingle();
  const today = new Date().toISOString().slice(0, 10);
  const { data: no } = await supabase.rpc("next_doc_number", { p_doc_type: "TCK" });
  const { data, error } = await supabase
    .from("service_tickets")
    .insert({
      ticket_no: no,
      project_id: projectId,
      issue_type: s(formData, "issue_type") ?? "other",
      description: s(formData, "description"),
      priority: s(formData, "priority") ?? "normal",
      technician_id: s(formData, "technician_id"),
      visit_date: s(formData, "visit_date"),
      reported_on: s(formData, "reported_on") ?? today,
      under_warranty: w?.product_warranty_until ? w.product_warranty_until >= today : null,
    })
    .select("id")
    .single();
  if (error || !data) go("/after-sales/new", dbError(error?.message ?? "Could not save"));
  revalidatePath("/after-sales");
  go(`/after-sales/${data!.id}`);
}

export async function updateTicket(formData: FormData) {
  await getCurrentUser();
  const id = String(formData.get("id"));
  const supabase = await createClient();
  const patch: Record<string, unknown> = {};
  for (const k of ["status", "technician_id", "visit_date", "resolution", "priority"]) if (formData.has(k)) patch[k] = s(formData, k);
  const { error } = await supabase.from("service_tickets").update(patch).eq("id", id);
  revalidatePath("/after-sales");
  go(`/after-sales/${id}`, error && dbError(error.message));
}

export async function saveTicketPhoto(id: string, path: string) {
  await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase.from("service_tickets").update({ photo_path: path }).eq("id", id);
  revalidatePath(`/after-sales/${id}`);
  if (error) return { error: dbError(error.message) };
}

export async function createAmc(formData: FormData) {
  await getCurrentUser();
  const supabase = await createClient();
  const { data: no } = await supabase.rpc("next_doc_number", { p_doc_type: "AMC" });
  const { error } = await supabase.from("amc_contracts").insert({
    contract_no: no,
    project_id: s(formData, "project_id"),
    start_date: s(formData, "start_date"),
    end_date: s(formData, "end_date"),
    visits_per_year: Number(formData.get("visits_per_year") ?? 2),
    amount: Number(formData.get("amount") ?? 0) || 0,
    notes: s(formData, "notes"),
  });
  revalidatePath("/after-sales");
  go("/after-sales?tab=amc", error && dbError(error.message));
}

export async function markVisit(formData: FormData) {
  const user = await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase
    .from("amc_visits")
    .update({ done_date: s(formData, "done_date") ?? new Date().toISOString().slice(0, 10), notes: s(formData, "notes"), technician_id: user.id })
    .eq("id", String(formData.get("visit_id")));
  revalidatePath("/after-sales");
  go("/after-sales?tab=amc", error && dbError(error.message));
}

export async function createClaim(formData: FormData) {
  await getCurrentUser();
  const supabase = await createClient();
  const { data: no } = await supabase.rpc("next_doc_number", { p_doc_type: "WCL" });
  const ticketId = s(formData, "ticket_id");
  const serial = s(formData, "serial");
  const { data: sn } = serial ? await supabase.from("serial_numbers").select("item_id").eq("serial", serial).maybeSingle() : { data: null };
  const { error } = await supabase.from("warranty_claims").insert({
    claim_no: no,
    project_id: s(formData, "project_id"),
    ticket_id: ticketId,
    item_id: sn?.item_id ?? s(formData, "item_id"),
    serial,
    brand_ref: s(formData, "brand_ref"),
    notes: s(formData, "notes"),
  });
  revalidatePath("/after-sales");
  go(ticketId ? `/after-sales/${ticketId}` : "/after-sales?tab=claims", error && dbError(error.message));
}

export async function updateClaim(formData: FormData) {
  await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase
    .from("warranty_claims")
    .update({ status: s(formData, "status"), brand_ref: s(formData, "brand_ref"), notes: s(formData, "notes") })
    .eq("id", String(formData.get("id")));
  revalidatePath("/after-sales");
  go("/after-sales?tab=claims", error && dbError(error.message));
}

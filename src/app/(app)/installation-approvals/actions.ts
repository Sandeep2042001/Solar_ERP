"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const dbError = (m: string) => (m.includes("row-level security") ? "You do not have permission to do this." : m);
const go = (back: string, error?: string | null): never =>
  redirect(error ? `${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent(dbError(error))}` : back);

function refresh(projectId?: string) {
  revalidatePath("/installation-approvals");
  if (projectId) revalidatePath(`/projects/${projectId}`);
  revalidatePath("/", "layout");
}

/** Opens a report for the project (or the one already open). */
export async function startReport(formData: FormData) {
  await getCurrentUser();
  const projectId = String(formData.get("project_id"));
  const supabase = await createClient();
  const { data: open } = await supabase
    .from("installation_reports")
    .select("id")
    .eq("project_id", projectId)
    .in("status", ["draft", "submitted", "changes_requested"])
    .maybeSingle();
  if (open) go(`/installation-approvals/${open.id}`);
  const { data, error } = await supabase.from("installation_reports").insert({ project_id: projectId }).select("id").single();
  if (error || !data) go(`/projects/${projectId}?tab=installation`, error?.message ?? "Could not start the report");
  refresh(projectId);
  go(`/installation-approvals/${data!.id}`);
}

export async function addProofPhoto(reportId: string, kind: string, path: string) {
  await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase.from("installation_photos").insert({ report_id: reportId, kind, file_path: path });
  revalidatePath(`/installation-approvals/${reportId}`);
  if (error) return { error: dbError(error.message) };
}

export async function removeProofPhoto(formData: FormData) {
  await getCurrentUser();
  const reportId = String(formData.get("report_id"));
  const supabase = await createClient();
  const { error } = await supabase.from("installation_photos").delete().eq("id", String(formData.get("photo_id")));
  revalidatePath(`/installation-approvals/${reportId}`);
  go(`/installation-approvals/${reportId}`, error?.message);
}

/** Save the note, and submit for approval when asked. */
export async function saveReport(formData: FormData) {
  await getCurrentUser();
  const id = String(formData.get("id"));
  const supabase = await createClient();
  const patch: Record<string, unknown> = { installer_note: String(formData.get("installer_note") ?? "").trim() || null };
  if (formData.get("intent") === "submit") patch.status = "submitted";
  const { data, error } = await supabase.from("installation_reports").update(patch).eq("id", id).select("project_id").single();
  refresh(data?.project_id);
  go(`/installation-approvals/${id}`, error?.message);
}

/** Owner: approve, or send back with feedback. */
export async function reviewReport(formData: FormData) {
  const user = await getCurrentUser();
  const id = String(formData.get("id"));
  if (!user.isAdmin) go(`/installation-approvals/${id}`, "Only the Owner can review installation reports.");
  const decision = String(formData.get("decision")) === "approve" ? "approved" : "changes_requested";
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("installation_reports")
    .update({ status: decision, admin_feedback: String(formData.get("admin_feedback") ?? "").trim() || null })
    .eq("id", id)
    .select("project_id")
    .single();
  refresh(data?.project_id);
  go(`/installation-approvals/${id}`, error?.message);
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const dbError = (m: string) => (m.includes("row-level security") ? "You do not have permission to do this." : m);

function back(projectId: string, tab: string, error?: string | null) {
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/projects");
  const q = new URLSearchParams({ tab });
  if (error) q.set("error", error);
  redirect(`/projects/${projectId}?${q}`);
}

export async function updateProject(formData: FormData) {
  await getCurrentUser();
  const id = String(formData.get("project_id"));
  const supabase = await createClient();
  const patch: Record<string, unknown> = {};
  for (const k of ["manager_id", "target_install_date", "site_address"]) {
    if (formData.has(k)) patch[k] = String(formData.get(k) ?? "") || null;
  }
  const { error } = await supabase.from("projects").update(patch).eq("id", id);
  back(id, "overview", error && dbError(error.message));
}

export async function setProjectStatus(formData: FormData) {
  await getCurrentUser();
  const id = String(formData.get("project_id"));
  const status = String(formData.get("status"));
  const reason = String(formData.get("reason") ?? "").trim();
  const supabase = await createClient();
  const patch: Record<string, unknown> = { status };
  if (status === "on_hold") patch.hold_reason = reason;
  if (status === "cancelled") patch.cancel_reason = reason;
  if (status === "in_progress") {
    // Resume from hold: back to the stage the milestones say.
    const { data: ms } = await supabase.from("project_milestones").select("code, status").eq("project_id", id);
    const commissioned = (ms ?? []).some((m) => m.code === "commissioning" && m.status === "done");
    const started = (ms ?? []).some((m) => m.status !== "pending");
    patch.status = commissioned ? "commissioned" : started ? "in_progress" : "not_started";
    patch.hold_reason = null;
  }
  const { error } = await supabase.from("projects").update(patch).eq("id", id);
  back(id, "overview", error && dbError(error.message));
}

export async function updateMilestone(formData: FormData) {
  await getCurrentUser();
  const projectId = String(formData.get("project_id"));
  const id = String(formData.get("milestone_id"));
  const supabase = await createClient();
  const patch: Record<string, unknown> = {};
  const status = formData.get("status");
  if (status) patch.status = String(status);
  if (formData.has("planned_date")) patch.planned_date = String(formData.get("planned_date") ?? "") || null;
  if (formData.has("remarks")) patch.remarks = String(formData.get("remarks") ?? "") || null;
  const override = String(formData.get("override_reason") ?? "").trim();
  if (override) patch.override_reason = override;
  if (status === "done" && formData.get("actual_date")) patch.actual_date = String(formData.get("actual_date"));
  const { error } = await supabase.from("project_milestones").update(patch).eq("id", id);
  back(projectId, "milestones", error && dbError(error.message));
}

export async function addMilestonePhoto(milestoneId: string, projectId: string, path: string) {
  await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase.from("milestone_photos").insert({ milestone_id: milestoneId, file_path: path });
  revalidatePath(`/projects/${projectId}`);
  if (error) return { error: dbError(error.message) };
}

export async function addProjectDocument(projectId: string, docType: string, path: string) {
  await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase.from("project_documents").insert({ project_id: projectId, doc_type: docType, file_path: path });
  revalidatePath(`/projects/${projectId}`);
  revalidatePath(`/subsidy/${projectId}`);
  if (error) return { error: dbError(error.message) };
}

export async function verifyDocument(formData: FormData) {
  const user = await getCurrentUser();
  const projectId = String(formData.get("project_id"));
  const id = String(formData.get("document_id"));
  const supabase = await createClient();
  const { error } = await supabase
    .from("project_documents")
    .update({ is_verified: true, verified_by: user.id, verified_at: new Date().toISOString() })
    .eq("id", id);
  revalidatePath(`/subsidy/${projectId}`);
  back(projectId, String(formData.get("tab") ?? "documents"), error && dbError(error.message));
}

export async function addCost(formData: FormData) {
  await getCurrentUser();
  const projectId = String(formData.get("project_id"));
  const amount = Number(formData.get("amount"));
  if (!(amount > 0)) back(projectId, "costs", "Enter an amount above zero.");
  const supabase = await createClient();
  const { error } = await supabase.from("project_costs").insert({
    project_id: projectId,
    category: String(formData.get("category")),
    amount,
    cost_date: String(formData.get("cost_date") ?? "") || undefined,
    note: String(formData.get("note") ?? "") || null,
  });
  back(projectId, "costs", error && dbError(error.message));
}

export async function addLeftover(formData: FormData) {
  await getCurrentUser();
  const projectId = String(formData.get("project_id"));
  const qty = Number(formData.get("quantity"));
  const supabase = await createClient();
  const { error } = await supabase.from("leftovers").insert({ project_id: projectId, item_id: String(formData.get("item_id")), quantity: qty });
  back(projectId, "materials", error && dbError(error.message));
}

/** Leftover: move to another project (PM approval) or return to vendor (debit note). */
export async function actOnLeftover(formData: FormData) {
  const user = await getCurrentUser();
  const projectId = String(formData.get("project_id"));
  const id = String(formData.get("leftover_id"));
  const action = String(formData.get("action"));
  const supabase = await createClient();
  const patch: Record<string, unknown> = { action, approved_by: user.id };
  if (action === "moved_to_project") {
    const target = String(formData.get("target_project_id") ?? "");
    if (!target) back(projectId, "materials", "Choose the project to move it to.");
    patch.target_project_id = target;
  } else {
    patch.debit_note_ref = String(formData.get("debit_note_ref") ?? "") || null;
  }
  const { error } = await supabase.from("leftovers").update(patch).eq("id", id);
  back(projectId, "materials", error && dbError(error.message));
}

export async function requestClosure(formData: FormData) {
  await getCurrentUser();
  const id = String(formData.get("project_id"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_closure", { p_project: id });
  back(id, "overview", error && dbError(error.message));
}

export async function closeProject(formData: FormData) {
  await getCurrentUser();
  const id = String(formData.get("project_id"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_project", { p_project: id });
  back(id, "overview", error && dbError(error.message));
}

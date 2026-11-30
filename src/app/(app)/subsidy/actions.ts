"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const dbError = (m: string) => (m.includes("row-level security") ? "You do not have permission to do this." : m);

const FIELDS = [
  "application_no", "registration_date", "consumer_number", "scheme", "feasibility_date", "installation_upload_date",
  "wcr_date", "so_number", "so_date", "net_meter_visit_date", "net_meter_number", "net_meter_install_date",
  "credited_amount", "credited_date",
];

export async function saveSubsidy(formData: FormData) {
  await getCurrentUser();
  const projectId = String(formData.get("project_id"));
  const back = String(formData.get("back") ?? `/subsidy/${projectId}`);
  const patch: Record<string, unknown> = {};
  for (const k of FIELDS) if (formData.has(k)) patch[k] = String(formData.get(k) ?? "").trim() || null;
  if (patch.credited_amount != null) patch.credited_amount = Number(patch.credited_amount);
  const na = formData.get("not_applicable");
  if (na === "on") {
    patch.stage = "not_applicable";
    patch.skip_reason = String(formData.get("skip_reason") ?? "").trim() || "Not eligible";
  } else if (formData.has("reopen")) {
    patch.stage = "registered";
    patch.skip_reason = null;
  }
  const supabase = await createClient();
  const { error } = await supabase.from("subsidies").update(patch).eq("project_id", projectId);
  revalidatePath(`/subsidy/${projectId}`);
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/subsidy");
  redirect(error ? `${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent(dbError(error.message))}` : back);
}

export async function saveCreditProof(projectId: string, path: string) {
  await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase.from("subsidies").update({ credit_proof_path: path }).eq("project_id", projectId);
  revalidatePath(`/subsidy/${projectId}`);
  if (error) return { error: dbError(error.message) };
}

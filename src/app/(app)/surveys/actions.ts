"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can, getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

type Res = { error?: string; ok?: string };

function dbError(m: string) {
  return m.includes("row-level security") ? "You do not have permission to do this." : m;
}

export async function scheduleSurvey(_prev: Res, formData: FormData): Promise<Res> {
  await getCurrentUser();
  const leadId = String(formData.get("lead_id"));
  const engineer = String(formData.get("engineer_id") ?? "");
  const date = String(formData.get("date") ?? "");
  const time = String(formData.get("time") ?? "10:00");
  if (!engineer || !date) return { error: "Choose the engineer and the date." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("schedule_survey", {
    p_lead: leadId,
    p_engineer: engineer,
    p_at: `${date}T${time}:00+05:30`,
  });
  if (error) return { error: dbError(error.message) };
  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/surveys");
  return { ok: "Survey scheduled. The engineer has been notified." };
}

const NUM = ["usable_area_sqft", "sanctioned_load_kw", "avg_monthly_units", "dc_cable_m", "ac_cable_m", "recommended_kwp", "gps_lat", "gps_lng"];
const TEXT = ["roof_type", "roof_height_floors", "shading", "orientation", "structure_type", "connection_type", "earthing_condition", "inverter_location", "notes"];

export async function saveSurvey(_prev: Res, formData: FormData): Promise<Res> {
  const user = await getCurrentUser();
  if (!can(user, "survey", "edit")) return { error: "You do not have permission to edit surveys." };
  const id = String(formData.get("id"));
  const complete = formData.get("intent") === "complete";
  const patch: Record<string, unknown> = {};
  for (const k of NUM) {
    const v = String(formData.get(k) ?? "").trim();
    if (v === "") patch[k] = null;
    else if (!Number.isFinite(Number(v)) || Number(v) < (k.startsWith("gps") ? -180 : 0)) return { error: `${k.replace(/_/g, " ")} must be a number.` };
    else patch[k] = Number(v);
  }
  for (const k of TEXT) patch[k] = String(formData.get(k) ?? "").trim() || null;

  const supabase = await createClient();
  const { data: cur } = await supabase.from("surveys").select("status").eq("id", id).single();
  if (!cur) return { error: "Survey not found." };
  if (cur.status === "cancelled") return { error: "This survey is cancelled." };
  if (cur.status === "scheduled") patch.status = "in_progress";
  if (!cur || cur.status === "scheduled") patch.surveyed_at = new Date().toISOString();

  let { error } = await supabase.from("surveys").update(patch).eq("id", id);
  if (error) return { error: dbError(error.message) };
  if (complete) {
    ({ error } = await supabase.from("surveys").update({ status: "completed" }).eq("id", id));
    if (error) return { error: dbError(error.message) };
  }
  revalidatePath(`/surveys/${id}`);
  revalidatePath("/surveys");
  if (complete) {
    // Next step after the survey is the BOM; it feeds the quotation automatically.
    const { data: sv } = await supabase.from("surveys").select("lead_id").eq("id", id).single();
    const { data: bom } = sv
      ? await supabase.from("boms").select("id").eq("lead_id", sv.lead_id).eq("is_deleted", false).limit(1).maybeSingle()
      : { data: null };
    if (!bom) redirect(`/surveys/${id}/bom?from=survey`);
  }
  return { ok: complete ? "Survey completed." : "Saved." };
}

export async function addSurveyPhoto(surveyId: string, kind: string, path: string) {
  await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase.from("survey_photos").insert({ survey_id: surveyId, kind, file_path: path });
  if (error) return { error: dbError(error.message) };
  revalidatePath(`/surveys/${surveyId}`);
}

export async function saveSignature(surveyId: string, path: string) {
  await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase.from("surveys").update({ customer_signature_path: path }).eq("id", surveyId);
  if (error) return { error: dbError(error.message) };
  revalidatePath(`/surveys/${surveyId}`);
}

export async function cancelSurvey(formData: FormData) {
  await getCurrentUser();
  const id = String(formData.get("id"));
  const reason = String(formData.get("reason") ?? "").trim() || "Cancelled";
  const supabase = await createClient();
  await supabase.from("surveys").update({ status: "cancelled", cancel_reason: reason }).eq("id", id);
  revalidatePath(`/surveys/${id}`);
}

// ---------------------------------------------------------------------------
// BOM
// ---------------------------------------------------------------------------
export async function saveBom(_prev: Res, formData: FormData): Promise<Res> {
  const user = await getCurrentUser();
  if (!can(user, "survey", "edit")) return { error: "You do not have permission to edit the BOM." };
  const leadId = String(formData.get("lead_id"));
  const surveyId = String(formData.get("survey_id") ?? "") || null;
  const bomId = String(formData.get("bom_id") ?? "") || null;
  const kwp = Number(formData.get("kwp"));
  const systemType = String(formData.get("system_type"));
  const isDcr = formData.get("is_dcr") === "on";
  const templateId = String(formData.get("template_id") ?? "") || null;
  if (!(kwp > 0)) return { error: "Enter the system size in kWp." };

  const itemIds = formData.getAll("item_id").map(String);
  const qtys = formData.getAll("quantity").map(Number);
  const units = formData.getAll("unit").map(String);
  const lines = itemIds
    .map((item_id, i) => ({ item_id, quantity: qtys[i], unit: units[i] || "Nos", sort_order: i }))
    .filter((l) => l.item_id && l.quantity > 0);
  if (!lines.length) return { error: "Add at least one BOM line." };

  const supabase = await createClient();
  let id = bomId;
  const head = { lead_id: leadId, survey_id: surveyId, template_id: templateId, system_type: systemType, kwp, is_dcr: isDcr, status: "approved", approved_by: user.id, approved_at: new Date().toISOString() };
  if (id) {
    const { error } = await supabase.from("boms").update(head).eq("id", id);
    if (error) return { error: dbError(error.message) };
    const { error: dErr } = await supabase.from("bom_lines").delete().eq("bom_id", id);
    if (dErr) return { error: dbError(dErr.message) };
  } else {
    const { data, error } = await supabase.from("boms").insert(head).select("id").single();
    if (error || !data) return { error: dbError(error?.message ?? "Could not save BOM") };
    id = data.id;
  }
  const { error: lErr } = await supabase.from("bom_lines").insert(lines.map((l) => ({ ...l, bom_id: id })));
  if (lErr) return { error: dbError(lErr.message) };

  // Spec: saving the BOM marks the survey Completed.
  let note = "";
  if (surveyId) {
    const { data: s } = await supabase.from("surveys").select("status").eq("id", surveyId).single();
    if (s && s.status !== "completed" && s.status !== "cancelled") {
      const { error } = await supabase.from("surveys").update({ status: "completed", recommended_kwp: kwp }).eq("id", surveyId);
      note = error ? ` Survey not completed yet: ${error.message}` : " Survey marked completed.";
    }
  }
  revalidatePath(`/leads/${leadId}`);
  if (surveyId) revalidatePath(`/surveys/${surveyId}`);
  if (formData.get("then") === "quote") redirect(`/quotations/new?lead=${leadId}`);
  return { ok: `BOM saved.${note}` };
}

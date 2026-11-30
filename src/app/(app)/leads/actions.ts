"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can, getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  allowedNextStatuses,
  fieldErrors,
  friendlyDbError,
  leadSchema,
  normalizeMobile,
  type LeadStatus,
} from "@/lib/leads";

export type LeadFormState = {
  errors?: Record<string, string>;
  error?: string;
  duplicates?: { id: string; customer_name: string; status: string; city: string | null }[];
  values?: Record<string, string>;
};

function formValues(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  formData.forEach((v, k) => {
    if (typeof v === "string") out[k] = v;
  });
  return out;
}

async function findDuplicates(mobile: string, excludeId?: string) {
  const supabase = await createClient();
  let q = supabase
    .from("leads")
    .select("id, customer_name, status, city")
    .or(`mobile.eq.${mobile},alt_mobile.eq.${mobile}`)
    .eq("is_deleted", false)
    .limit(5);
  if (excludeId) q = q.neq("id", excludeId);
  const { data } = await q;
  return data ?? [];
}

// ---------------------------------------------------------------------------
// Create / update
// ---------------------------------------------------------------------------
export async function saveLead(_prev: LeadFormState, formData: FormData): Promise<LeadFormState> {
  const user = await getCurrentUser();
  const id = String(formData.get("id") ?? "") || undefined;
  const values = formValues(formData);

  if (!can(user, "leads", id ? "edit" : "create")) return { error: "You do not have permission to do this.", values };

  // Users who only see their own leads cannot reassign: new leads go to them,
  // edited leads keep their current owner.
  if (user.permissions.leads?.scope !== "all" && !user.isAdmin) {
    let owner = user.id;
    if (id) {
      const supabase = await createClient();
      const { data } = await supabase.from("leads").select("assigned_to").eq("id", id).single();
      owner = data?.assigned_to ?? user.id;
    }
    formData.set("assigned_to", owner);
  }

  const parsed = leadSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const data = parsed.data;

  // Duplicate warning on the same mobile number (user can confirm and save anyway).
  if (formData.get("confirm_duplicate") !== "1") {
    const dups = await findDuplicates(data.mobile, id);
    if (dups.length) return { duplicates: dups, values };
  }

  const supabase = await createClient();
  if (id) {
    const { error } = await supabase.from("leads").update(data).eq("id", id);
    if (error) return { error: friendlyDbError(error.message), values };
    revalidatePath("/leads");
    redirect(`/leads/${id}`);
  }

  const { data: created, error } = await supabase.from("leads").insert(data).select("id").single();
  if (error || !created) return { error: friendlyDbError(error?.message ?? "Could not save the lead."), values };
  revalidatePath("/leads");
  redirect(`/leads/${created.id}`);
}

// ---------------------------------------------------------------------------
// Status change (Kanban drag, status menu, next-action button)
// ---------------------------------------------------------------------------
export async function changeLeadStatus(input: {
  id: string;
  status: LeadStatus;
  lostReason?: string;
  followUpDate?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!can(user, "leads", "edit")) return { ok: false, error: "You do not have permission to change lead status." };

  const supabase = await createClient();
  const { data: lead } = await supabase.from("leads").select("status, follow_up_date").eq("id", input.id).single();
  if (!lead) return { ok: false, error: "Lead not found." };

  if (input.status === "won") return { ok: false, error: "A lead becomes Won only when its quotation is accepted." };
  if (!allowedNextStatuses(lead.status as LeadStatus, user.isAdmin).includes(input.status)) {
    return { ok: false, error: "This status change is not allowed." };
  }
  if (input.status === "lost" && !input.lostReason?.trim()) {
    return { ok: false, error: "Enter a reason when marking a lead Lost." };
  }

  const patch: Record<string, unknown> = { status: input.status };
  if (input.status === "lost") patch.lost_reason = input.lostReason!.trim();
  if (input.followUpDate) patch.follow_up_date = input.followUpDate;
  // Reopening needs a fresh follow-up date.
  if (input.status === "contacted" && !input.followUpDate && !lead.follow_up_date) {
    return { ok: false, error: "Set a follow-up date to reopen this lead." };
  }

  const { error } = await supabase.from("leads").update(patch).eq("id", input.id);
  if (error) return { ok: false, error: friendlyDbError(error.message) };
  revalidatePath("/leads");
  revalidatePath(`/leads/${input.id}`);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Notes / follow-up
// ---------------------------------------------------------------------------
export async function addLeadNote(formData: FormData) {
  const user = await getCurrentUser();
  const id = String(formData.get("lead_id"));
  const body = String(formData.get("body") ?? "").trim();
  const kind = String(formData.get("kind") ?? "note");
  const followUp = String(formData.get("follow_up_date") ?? "");
  const supabase = await createClient();

  if (body) {
    await supabase.from("lead_activities").insert({
      lead_id: id,
      kind: ["note", "call", "whatsapp"].includes(kind) ? kind : "note",
      body,
      created_by: user.id,
    });
  }
  if (followUp) {
    await supabase.from("leads").update({ follow_up_date: followUp }).eq("id", id);
  }
  revalidatePath(`/leads/${id}`);
}

// ---------------------------------------------------------------------------
// Merge duplicate into this lead (Owner only)
// ---------------------------------------------------------------------------
export async function mergeLead(formData: FormData) {
  const user = await getCurrentUser();
  if (!user.isAdmin) return;
  const keepId = String(formData.get("keep_id"));
  const dropId = String(formData.get("drop_id"));
  const supabase = await createClient();

  const [{ count: quotes }, { count: projects }] = await Promise.all([
    supabase.from("quotations").select("id", { count: "exact", head: true }).eq("lead_id", dropId),
    supabase.from("projects").select("id", { count: "exact", head: true }).eq("lead_id", dropId),
  ]);
  if ((quotes ?? 0) > 0 || (projects ?? 0) > 0) {
    redirect(`/leads/${keepId}?error=merge_blocked`);
  }

  const { data: drop } = await supabase.from("leads").select("customer_name, mobile, notes").eq("id", dropId).single();
  await supabase.from("lead_activities").update({ lead_id: keepId }).eq("lead_id", dropId);
  await supabase.from("surveys").update({ lead_id: keepId }).eq("lead_id", dropId);
  await supabase.from("leads").update({ is_deleted: true }).eq("id", dropId);
  await supabase.from("lead_activities").insert({
    lead_id: keepId,
    kind: "note",
    body: `Merged duplicate lead (${drop?.customer_name ?? ""}, ${drop?.mobile ?? ""})${drop?.notes ? `. Notes: ${drop.notes}` : ""}`,
    created_by: user.id,
  });
  revalidatePath("/leads");
  redirect(`/leads/${keepId}`);
}

// ---------------------------------------------------------------------------
// CSV import
// ---------------------------------------------------------------------------
export type ImportResult = {
  created: number;
  skipped: { row: number; name: string; reason: string }[];
};

export async function importLeads(rows: Record<string, string>[]): Promise<ImportResult> {
  const user = await getCurrentUser();
  if (!can(user, "leads", "create")) return { created: 0, skipped: [{ row: 0, name: "", reason: "No permission" }] };
  if (rows.length > 2000) return { created: 0, skipped: [{ row: 0, name: "", reason: "Import at most 2,000 rows at a time" }] };

  const supabase = await createClient();
  const [{ data: sources }, { data: states }, { data: users }, { data: discoms }] = await Promise.all([
    supabase.from("lead_sources").select("id, name"),
    supabase.from("states").select("code, name"),
    supabase.from("profiles").select("id, email, full_name").eq("is_active", true),
    supabase.from("discoms").select("id, code"),
  ]);
  const lc = (s?: string) => (s ?? "").trim().toLowerCase();
  const sourceBy = new Map((sources ?? []).map((s) => [lc(s.name), s.id]));
  const otherSource = sourceBy.get("other");
  const stateBy = new Map((states ?? []).flatMap((s) => [[lc(s.name), s.code], [lc(s.code), s.code]]));
  const userBy = new Map((users ?? []).flatMap((u) => [[lc(u.email ?? ""), u.id], [lc(u.full_name), u.id]]));
  const discomBy = new Map((discoms ?? []).map((d) => [lc(d.code), d.id]));
  const canAssignOthers = user.isAdmin || user.permissions.leads?.scope === "all";

  const tomorrow = new Date(Date.now() + 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10);

  // Existing mobiles, to skip duplicates.
  const mobiles = rows.map((r) => normalizeMobile(r.mobile ?? "")).filter(Boolean);
  const existing = new Set<string>();
  for (let i = 0; i < mobiles.length; i += 200) {
    const { data } = await supabase.from("leads").select("mobile").in("mobile", mobiles.slice(i, i + 200)).eq("is_deleted", false);
    (data ?? []).forEach((d) => existing.add(d.mobile));
  }

  const skipped: ImportResult["skipped"] = [];
  const toInsert: Record<string, unknown>[] = [];
  const seen = new Set<string>();

  rows.forEach((r, i) => {
    const rowNo = i + 2; // header is row 1
    const parsed = leadSchema.safeParse({
      customer_name: r.customer_name ?? r.name,
      mobile: r.mobile,
      alt_mobile: r.alt_mobile,
      email: r.email,
      address: r.address,
      city: r.city,
      district: r.district,
      state_code: stateBy.get(lc(r.state)) ?? "08",
      pin: r.pin,
      source_id: sourceBy.get(lc(r.source)) ?? otherSource,
      segment: lc(r.segment) || "residential",
      monthly_bill: r.monthly_bill,
      sanctioned_load_kw: r.sanctioned_load_kw,
      discom_id: discomBy.get(lc(r.discom)) ?? "",
      assigned_to: canAssignOthers ? userBy.get(lc(r.assigned_to)) ?? user.id : user.id,
      follow_up_date: /^\d{4}-\d{2}-\d{2}$/.test(r.follow_up_date ?? "") ? r.follow_up_date : tomorrow,
      notes: r.notes,
    });
    const name = r.customer_name ?? r.name ?? "";
    if (!parsed.success) {
      skipped.push({ row: rowNo, name, reason: Object.values(fieldErrors(parsed.error)).join("; ") });
      return;
    }
    if (existing.has(parsed.data.mobile) || seen.has(parsed.data.mobile)) {
      skipped.push({ row: rowNo, name, reason: `Duplicate mobile ${parsed.data.mobile}` });
      return;
    }
    seen.add(parsed.data.mobile);
    toInsert.push(parsed.data);
  });

  let created = 0;
  for (let i = 0; i < toInsert.length; i += 200) {
    const chunk = toInsert.slice(i, i + 200);
    const { error } = await supabase.from("leads").insert(chunk);
    if (error) {
      skipped.push({ row: 0, name: `Rows batch ${i / 200 + 1}`, reason: friendlyDbError(error.message) });
    } else {
      created += chunk.length;
    }
  }
  revalidatePath("/leads");
  return { created, skipped };
}

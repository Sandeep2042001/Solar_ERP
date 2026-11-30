"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { MODULES, type Scope } from "@/lib/permissions";

export type ActionState = { error?: string; ok?: string };

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------
const newUserSchema = z.object({
  full_name: z.string().trim().min(2, "Name is required"),
  email: z.string().trim().toLowerCase().regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email"),
  mobile: z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, "").slice(-10))
    .refine((v) => v === "" || /^[6-9]\d{9}$/.test(v), "Enter a valid 10-digit mobile"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export async function createUser(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = newUserSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const roleIds = formData.getAll("role_ids").map(String);
  if (roleIds.length === 0) return { error: "Pick at least one role." };

  let admin;
  try {
    admin = createAdminClient();
  } catch (e) {
    return { error: (e as Error).message };
  }

  const { data, error } = await admin.auth.admin.createUser({
    email: parsed.data.email,
    password: parsed.data.password,
    email_confirm: true,
    user_metadata: { full_name: parsed.data.full_name, mobile: parsed.data.mobile || undefined },
  });
  if (error || !data.user) return { error: error?.message ?? "Could not create the user." };

  const supabase = await createClient();
  const { error: roleErr } = await supabase
    .from("user_roles")
    .insert(roleIds.map((role_id) => ({ user_id: data.user!.id, role_id })));
  if (roleErr) return { error: roleErr.message };

  revalidatePath("/settings/users");
  return { ok: `${parsed.data.full_name} can now sign in with ${parsed.data.email}.` };
}

export async function updateUserRoles(formData: FormData) {
  const me = await requireAdmin();
  const userId = String(formData.get("user_id"));
  const roleIds = formData.getAll("role_ids").map(String);
  const supabase = await createClient();

  // Never let the Owner remove their own admin role by accident.
  if (userId === me.id) {
    const { data: adminRole } = await supabase.from("roles").select("id").eq("code", "admin").single();
    if (adminRole && !roleIds.includes(adminRole.id)) roleIds.push(adminRole.id);
  }

  await supabase.from("user_roles").delete().eq("user_id", userId);
  if (roleIds.length) await supabase.from("user_roles").insert(roleIds.map((role_id) => ({ user_id: userId, role_id })));
  revalidatePath("/settings/users");
}

export async function setUserActive(formData: FormData) {
  const me = await requireAdmin();
  const userId = String(formData.get("user_id"));
  const active = formData.get("active") === "1";
  if (userId === me.id && !active) return;
  const supabase = await createClient();
  await supabase.from("profiles").update({ is_active: active }).eq("id", userId);
  revalidatePath("/settings/users");
}

// ---------------------------------------------------------------------------
// Roles
// ---------------------------------------------------------------------------
export async function saveRole(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const supabase = await createClient();
  const roleId = String(formData.get("role_id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2) return { error: "Role name is required." };

  let id = roleId;
  if (roleId) {
    const { data: role } = await supabase.from("roles").select("code").eq("id", roleId).single();
    if (role?.code === "admin") return { error: "Owner / Admin always has full access." };
    const { error } = await supabase.from("roles").update({ name, description: formData.get("description") || null }).eq("id", roleId);
    if (error) return { error: error.message };
  } else {
    const code = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") + "_" + Date.now().toString(36);
    const { data, error } = await supabase.from("roles").insert({ code, name }).select("id").single();
    if (error || !data) return { error: error?.message ?? "Could not create role." };
    id = data.id;
  }

  const rows = MODULES.map((m) => {
    const scope = (String(formData.get(`${m.key}.scope`) ?? "none") as Scope) || "none";
    const flags = {
      can_view: formData.get(`${m.key}.view`) === "on",
      can_create: formData.get(`${m.key}.create`) === "on",
      can_edit: formData.get(`${m.key}.edit`) === "on",
      can_approve: formData.get(`${m.key}.approve`) === "on",
    };
    const any = flags.can_view || flags.can_create || flags.can_edit || flags.can_approve;
    return {
      role_id: id,
      module: m.key,
      ...flags,
      // Doing anything in a module implies seeing it.
      can_view: any,
      scope: any ? (scope === "none" ? "all" : scope) : "none",
    };
  });

  await supabase.from("role_permissions").delete().eq("role_id", id);
  const { error } = await supabase.from("role_permissions").insert(rows.filter((r) => r.scope !== "none"));
  if (error) return { error: error.message };

  revalidatePath("/settings/roles");
  revalidatePath("/", "layout");
  return { ok: `Saved “${name}”.` };
}

export async function deleteRole(formData: FormData) {
  await requireAdmin();
  const supabase = await createClient();
  const id = String(formData.get("role_id"));
  const { data: role } = await supabase.from("roles").select("is_system").eq("id", id).single();
  if (role?.is_system) return;
  const { count } = await supabase.from("user_roles").select("user_id", { count: "exact", head: true }).eq("role_id", id);
  if ((count ?? 0) > 0) return;
  await supabase.from("roles").delete().eq("id", id);
  revalidatePath("/settings/roles");
}

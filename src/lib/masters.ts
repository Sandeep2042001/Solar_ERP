import "server-only";
import { createClient } from "@/lib/supabase/server";

export type Option = { value: string; label: string };

export type LeadMasters = {
  states: Option[];
  districts: (Option & { state: string })[];
  discoms: (Option & { state: string })[];
  sources: Option[];
  users: Option[];
};

export async function getLeadMasters(): Promise<LeadMasters> {
  const supabase = await createClient();
  const [states, districts, discoms, sources, users] = await Promise.all([
    supabase.from("states").select("code, name").eq("is_active", true).order("name"),
    supabase.from("districts").select("name, state_code").eq("is_active", true).order("name"),
    supabase.from("discoms").select("id, code, state_code").eq("is_active", true).order("code"),
    supabase.from("lead_sources").select("id, name").eq("is_active", true).order("sort_order"),
    supabase.from("profiles").select("id, full_name, email").eq("is_active", true).order("full_name"),
  ]);
  return {
    states: (states.data ?? []).map((s) => ({ value: s.code, label: s.name })),
    districts: (districts.data ?? []).map((d) => ({ value: d.name, label: d.name, state: d.state_code })),
    discoms: (discoms.data ?? []).map((d) => ({ value: d.id, label: d.code, state: d.state_code })),
    sources: (sources.data ?? []).map((s) => ({ value: s.id, label: s.name })),
    users: (users.data ?? []).map((u) => ({ value: u.id, label: u.full_name || u.email || "User" })),
  };
}

/** Active users holding a role (e.g. "survey" engineers, "pm" managers). Owner is always included. */
export async function usersWithRole(code: string): Promise<Option[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("user_roles")
    .select("profiles!inner(id, full_name, is_active), roles!inner(code)")
    .in("roles.code", [code, "admin"]);
  const seen = new Map<string, string>();
  (data ?? []).forEach((r) => {
    const p = r.profiles as unknown as { id: string; full_name: string; is_active: boolean };
    if (p?.is_active) seen.set(p.id, p.full_name);
  });
  return [...seen].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
}

export async function getSetting(key: string, fallback: number): Promise<number> {
  const supabase = await createClient();
  const { data } = await supabase.from("app_settings").select("value").eq("key", key).maybeSingle();
  const n = Number(data?.value);
  return Number.isFinite(n) ? n : fallback;
}

export async function getSettings(): Promise<Record<string, number>> {
  const supabase = await createClient();
  const { data } = await supabase.from("app_settings").select("key, value");
  const out: Record<string, number> = {};
  (data ?? []).forEach((s) => {
    const n = Number(s.value);
    if (Number.isFinite(n)) out[s.key] = n;
  });
  return out;
}

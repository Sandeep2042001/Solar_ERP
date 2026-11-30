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

import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { LEAD_STATUSES, OPEN_STATUSES, type LeadStatus } from "@/lib/leads";
import { todayIST } from "@/lib/format";

export type LeadFilters = {
  q?: string;
  status?: string;
  source?: string;
  assigned?: string;
  state?: string;
  from?: string;
  to?: string;
  overdue?: string;
};

export function readFilters(sp: Record<string, string | string[] | undefined>): LeadFilters {
  const pick = (k: string) => (typeof sp[k] === "string" && sp[k] ? (sp[k] as string) : undefined);
  return {
    q: pick("q"),
    status: pick("status"),
    source: pick("source"),
    assigned: pick("assigned"),
    state: pick("state"),
    from: pick("from"),
    to: pick("to"),
    overdue: pick("overdue"),
  };
}

export const LEAD_LIST_COLUMNS =
  "id, customer_name, mobile, city, district, state_code, segment, status, follow_up_date, monthly_bill, sanctioned_load_kw, created_at, assigned_to, source_id, lost_reason, email, address, pin, notes, assignee:profiles!leads_assigned_to_fkey(full_name), source:lead_sources(name)";

export type LeadListRow = {
  id: string;
  customer_name: string;
  mobile: string;
  city: string | null;
  district: string | null;
  state_code: string;
  segment: string;
  status: LeadStatus;
  follow_up_date: string | null;
  monthly_bill: number | null;
  sanctioned_load_kw: number | null;
  created_at: string;
  assigned_to: string;
  source_id: string;
  lost_reason: string | null;
  email: string | null;
  address: string | null;
  pin: string | null;
  notes: string | null;
  assignee: { full_name: string } | null;
  source: { name: string } | null;
};

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Builds the filtered leads query (not executed yet). RLS limits rows to what the user may see.
 * Kept synchronous on purpose: returning the builder from an async function would run it.
 */
export function leadsQuery(supabase: Supabase, f: LeadFilters, opts: { count?: boolean } = {}) {
  let q = supabase
    .from("leads")
    .select(LEAD_LIST_COLUMNS, opts.count ? { count: "exact" } : undefined)
    .eq("is_deleted", false);

  if (f.q) {
    const term = f.q.replace(/[%,()]/g, " ").trim();
    const digits = term.replace(/\D/g, "");
    q = digits.length >= 4
      ? q.or(`mobile.ilike.%${digits}%,alt_mobile.ilike.%${digits}%`)
      : q.or(`customer_name.ilike.%${term}%,city.ilike.%${term}%,email.ilike.%${term}%`);
  }
  if (f.status && (LEAD_STATUSES as readonly string[]).includes(f.status)) q = q.eq("status", f.status as LeadStatus);
  if (f.status === "open") q = q.in("status", OPEN_STATUSES);
  if (f.source) q = q.eq("source_id", f.source);
  if (f.assigned) q = q.eq("assigned_to", f.assigned);
  if (f.state) q = q.eq("state_code", f.state);
  if (f.from) q = q.gte("created_at", `${f.from}T00:00:00+05:30`);
  if (f.to) q = q.lte("created_at", `${f.to}T23:59:59+05:30`);
  if (f.overdue === "1") q = q.in("status", OPEN_STATUSES).lt("follow_up_date", todayIST());
  return q;
}

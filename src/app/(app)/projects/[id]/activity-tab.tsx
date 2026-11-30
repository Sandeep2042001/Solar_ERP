import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";

const LABEL: Record<string, string> = {
  projects: "Project",
  project_milestones: "Milestone",
  subsidies: "Subsidy",
  loans: "Loan",
  instalments: "Instalment",
  receipts: "Receipt",
  project_costs: "Cost",
  grns: "GRN",
  purchase_orders: "PO",
};

const HIDE = new Set(["id", "created_at", "created_by", "updated_at", "updated_by", "project_id", "stage_changed_at", "status_changed_at"]);

function fmt(v: unknown) {
  if (v === null || v === undefined || v === "") return "—";
  return String(v).replace(/_/g, " ");
}

/** Field-level history (old → new) for the project and its records. */
export async function ActivityTab({ projectId }: { projectId: string }) {
  const supabase = await createClient();
  const ids = [projectId];
  const [ms, sub, loan, inst, rc, costs, grns, pos] = await Promise.all([
    supabase.from("project_milestones").select("id").eq("project_id", projectId),
    supabase.from("subsidies").select("id").eq("project_id", projectId),
    supabase.from("loans").select("id").eq("project_id", projectId),
    supabase.from("instalments").select("id").eq("project_id", projectId),
    supabase.from("receipts").select("id").eq("project_id", projectId),
    supabase.from("project_costs").select("id").eq("project_id", projectId),
    supabase.from("grns").select("id").eq("project_id", projectId),
    supabase.from("purchase_orders").select("id").eq("project_id", projectId),
  ]);
  for (const r of [ms, sub, loan, inst, rc, costs, grns, pos]) (r.data ?? []).forEach((x) => ids.push(x.id));
  const { data } = await supabase
    .from("activity_log")
    .select("id, entity, action, old_values, new_values, reason, created_at, user:profiles!activity_log_user_id_fkey(full_name)")
    .in("entity_id", ids)
    .order("created_at", { ascending: false })
    .limit(200);
  const rows = data ?? [];
  if (!rows.length) return <p className="card p-6 text-[13px] text-subtle">No activity visible to you yet. (The Owner sees the full history.)</p>;

  return (
    <ol className="card divide-y divide-line">
      {rows.map((r) => {
        const n = (r.new_values ?? {}) as Record<string, unknown>;
        const o = (r.old_values ?? {}) as Record<string, unknown>;
        const keys = Object.keys(n).filter((k) => !HIDE.has(k));
        return (
          <li key={r.id} className="px-5 py-2.5 text-[13px]">
            <div className="flex flex-wrap justify-between gap-2">
              <span>
                <b>{LABEL[r.entity] ?? r.entity}</b> {r.action === "insert" ? "created" : r.action === "update" ? "changed" : r.action}
                {typeof n.name === "string" && r.entity === "project_milestones" ? `: ${n.name}` : ""}
              </span>
              <span className="text-[11px] text-subtle">
                {(r.user as unknown as { full_name: string } | null)?.full_name ?? "System"} · {formatDateTime(r.created_at)}
              </span>
            </div>
            {r.action === "update" && (
              <div className="mt-0.5 text-[12px] text-subtle">
                {keys.slice(0, 6).map((k) => (
                  <span key={k} className="mr-3">
                    {k.replace(/_/g, " ")}: {fmt(o[k])} → <span className="text-ink">{fmt(n[k])}</span>
                  </span>
                ))}
              </div>
            )}
            {r.reason && <div className="text-[12px] text-warning">Reason: {r.reason}</div>}
          </li>
        );
      })}
    </ol>
  );
}

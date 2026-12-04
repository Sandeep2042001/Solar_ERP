import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { LEAD_STATUSES, STATUS_TONE, statusLabel } from "@/lib/leads";
import { StatusPill } from "@/components/ui";

/** Sales pipeline: lead count per stage (only leads the user may see). */
export async function Pipeline() {
  const supabase = await createClient();
  const { data } = await supabase.from("leads").select("status").eq("is_deleted", false);
  const counts = Object.fromEntries(LEAD_STATUSES.map((s) => [s, (data ?? []).filter((l) => l.status === s).length]));
  const max = Math.max(1, ...Object.values(counts));
  return (
    <section className="card mt-5 p-5">
      <h2 className="mb-3 text-[14px] font-semibold text-ink">Sales pipeline</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
        {LEAD_STATUSES.map((s) => (
          <Link key={s} href={`/leads?view=list&status=${s}`} className="rounded-md border border-line p-3 hover:bg-muted/50">
            <StatusPill tone={STATUS_TONE[s]}>{statusLabel(s)}</StatusPill>
            <div className="tabular mt-2 text-[22px] font-semibold text-ink">{counts[s]}</div>
            <div className="mt-1 h-1 rounded bg-muted"><div className="h-1 rounded bg-primary" style={{ width: `${(counts[s] / max) * 100}%` }} /></div>
          </Link>
        ))}
      </div>
    </section>
  );
}

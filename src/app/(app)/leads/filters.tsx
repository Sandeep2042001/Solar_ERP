"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { LEAD_STATUSES, statusLabel } from "@/lib/leads";
import type { LeadMasters } from "@/lib/masters";

export function LeadFiltersBar({ masters }: { masters: LeadMasters }) {
  const sp = useSearchParams();
  const v = (k: string) => sp.get(k) ?? "";
  const hasFilters = ["q", "status", "source", "assigned", "state", "from", "to", "overdue"].some((k) => sp.get(k));

  return (
    <form action="/leads" className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="view" value={v("view") || "board"} />
      {v("overdue") && <input type="hidden" name="overdue" value={v("overdue")} />}
      <div className="relative">
        <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-subtle" />
        <input name="q" defaultValue={v("q")} placeholder="Name, mobile, city…" className="input h-8 w-52 pl-8" />
      </div>
      <select name="status" defaultValue={v("status")} className="input h-8 w-auto py-0">
        <option value="">All statuses</option>
        <option value="open">Open only</option>
        {LEAD_STATUSES.map((s) => (
          <option key={s} value={s}>
            {statusLabel(s)}
          </option>
        ))}
      </select>
      <select name="source" defaultValue={v("source")} className="input h-8 w-auto py-0">
        <option value="">All sources</option>
        {masters.sources.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <select name="assigned" defaultValue={v("assigned")} className="input h-8 w-auto py-0">
        <option value="">Anyone</option>
        {masters.users.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {masters.states.length > 1 && (
        <select name="state" defaultValue={v("state")} className="input h-8 w-auto py-0">
          <option value="">All states</option>
          {masters.states.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
      <input type="date" name="from" defaultValue={v("from")} className="input h-8 w-auto py-0" aria-label="Created from" />
      <input type="date" name="to" defaultValue={v("to")} className="input h-8 w-auto py-0" aria-label="Created to" />
      <button type="submit" className="h-8 rounded-md bg-primary px-3 text-[12px] font-medium text-white">
        Apply
      </button>
      {hasFilters && (
        <Link href={`/leads?view=${v("view") || "board"}`} className="text-[12px] text-primary hover:underline">
          Clear
        </Link>
      )}
    </form>
  );
}

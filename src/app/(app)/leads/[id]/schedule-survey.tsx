"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui";
import type { Option } from "@/lib/masters";
import { scheduleSurvey } from "../../surveys/actions";

export function ScheduleSurvey({ leadId, engineers }: { leadId: string; engineers: Option[] }) {
  const [state, action, pending] = useActionState(scheduleSurvey, {});
  return (
    <form action={action} className="space-y-2 rounded-md bg-muted/60 p-3">
      <input type="hidden" name="lead_id" value={leadId} />
      <div className="text-[12px] font-semibold text-ink">Schedule survey</div>
      <div className="flex flex-wrap gap-2">
        <input type="date" name="date" className="input h-8 w-auto py-0" required />
        <input type="time" name="time" defaultValue="10:00" className="input h-8 w-auto py-0" />
        <select name="engineer_id" className="input h-8 w-auto py-0" required defaultValue="">
          <option value="">Engineer</option>
          {engineers.map((e) => (
            <option key={e.value} value={e.value}>
              {e.label}
            </option>
          ))}
        </select>
        <Button size="sm" disabled={pending}>
          {pending ? "…" : "Schedule"}
        </Button>
      </div>
      {state.error && <p className="text-[12px] text-danger">{state.error}</p>}
      {state.ok && <p className="text-[12px] text-cta">{state.ok}</p>}
    </form>
  );
}

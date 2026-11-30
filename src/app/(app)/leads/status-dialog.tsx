"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { statusLabel, type LeadStatus } from "@/lib/leads";

const LOST_REASONS = [
  "Price too high",
  "Chose another company",
  "Not interested now",
  "Roof not suitable",
  "Loan not approved",
  "Not reachable",
  "Other",
];

/** Asks for the extra details a status change needs (Lost reason, follow-up date). */
export function StatusDialog({
  to,
  leadName,
  onCancel,
  onConfirm,
}: {
  to: LeadStatus;
  leadName: string;
  onCancel: () => void;
  onConfirm: (extra: { lostReason?: string; followUpDate?: string }) => void;
}) {
  const [reason, setReason] = useState("");
  const [other, setOther] = useState("");
  const [followUp, setFollowUp] = useState("");
  const needsReason = to === "lost";
  const finalReason = reason === "Other" ? other.trim() : reason;
  const valid = needsReason ? Boolean(finalReason) : Boolean(followUp);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="card w-full max-w-sm p-5 shadow-xl">
        <h3 className="text-[16px] font-semibold text-ink">
          {needsReason ? "Mark lead as Lost" : `Reopen as ${statusLabel(to)}`}
        </h3>
        <p className="mt-1 text-[13px] text-subtle">{leadName}</p>

        {needsReason ? (
          <div className="mt-4 space-y-2">
            <label className="label">Lost reason *</label>
            <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="">Select a reason</option>
              {LOST_REASONS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
            {reason === "Other" && (
              <input className="input" placeholder="Write the reason" value={other} onChange={(e) => setOther(e.target.value)} />
            )}
          </div>
        ) : (
          <div className="mt-4">
            <label className="label">Next follow-up date *</label>
            <input type="date" className="input" value={followUp} onChange={(e) => setFollowUp(e.target.value)} />
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant={needsReason ? "danger" : "primary"}
            disabled={!valid}
            onClick={() => onConfirm(needsReason ? { lostReason: finalReason } : { followUpDate: followUp })}
          >
            Confirm
          </Button>
        </div>
      </div>
    </div>
  );
}

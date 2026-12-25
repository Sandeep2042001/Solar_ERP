"use client";

import { useActionState, useState } from "react";
import { Button, Field } from "@/components/ui";
import type { Option } from "@/lib/masters";
import { formatINR } from "@/lib/format";
import { acceptQuotation } from "../actions";

export function AcceptDialog({
  quoteId,
  grandTotal,
  managers,
  financiers,
  firstInstalment,
  defaultOpen = false,
}: {
  quoteId: string;
  grandTotal: number;
  managers: Option[];
  financiers: Option[];
  firstInstalment: number;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [mode, setMode] = useState("self_funded");
  const [state, action, pending] = useActionState(acceptQuotation, {});
  if (!open)
    return (
      <Button size="sm" onClick={() => setOpen(true)}>
        Mark as Accepted
      </Button>
    );
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <form
        action={action}
        onSubmit={(e) => {
          if (!window.confirm("Accept this quotation? It will be locked and a project will be created.")) e.preventDefault();
        }}
        className="card w-full max-w-lg space-y-4 p-5 shadow-xl"
      >
        <input type="hidden" name="id" value={quoteId} />
        <div>
          <h3 className="text-[16px] font-semibold text-ink">Customer accepted: start the project</h3>
          <p className="text-[12px] text-subtle">
            Creates the project, payment schedule, subsidy record, loan record (if loan) and a purchase requisition. Grand total {formatINR(grandTotal)}.
          </p>
        </div>
        <Field label="Payment mode" required>
          <select name="payment_mode" value={mode} onChange={(e) => setMode(e.target.value)} className="input">
            <option value="self_funded">Self-funded</option>
            <option value="bank_loan">Bank loan</option>
            <option value="loan_margin">Loan + margin money</option>
          </select>
        </Field>
        {mode !== "self_funded" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Financier" required>
              <select name="financier_id" className="input" required>
                <option value="">Select bank</option>
                {financiers.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Expected loan amount (₹)" required>
              <input name="loan_amount" inputMode="decimal" className="input tabular" required />
            </Field>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Advance received now (₹)" hint={firstInstalment ? `First instalment ${formatINR(firstInstalment)}` : undefined}>
            <input name="advance" inputMode="decimal" className="input tabular" />
          </Field>
          <Field label="Mode">
            <select name="advance_mode" className="input">
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
              <option value="cheque">Cheque</option>
              <option value="neft_rtgs">NEFT / RTGS</option>
            </select>
          </Field>
          <Field label="Reference">
            <input name="advance_ref" className="input" />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Target installation date">
            <input name="target_date" type="date" className="input" />
          </Field>
          <Field label="Project manager">
            <select name="manager_id" className="input">
              <option value="">Assign later</option>
              {managers.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {state.error && <p className="text-[13px] text-danger">{state.error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? "Creating project…" : "Accept & create project"}
          </Button>
        </div>
      </form>
    </div>
  );
}

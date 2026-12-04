"use client";

import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Button, ButtonLink, Field } from "@/components/ui";
import { en } from "@/i18n/en";
import type { LeadMasters } from "@/lib/masters";
import { saveLead, type LeadFormState } from "./actions";

type Defaults = Partial<Record<string, string | number | null>>;

export function LeadForm({
  masters,
  defaults = {},
  leadId,
  canAssign,
  currentUserId,
}: {
  masters: LeadMasters;
  defaults?: Defaults;
  leadId?: string;
  canAssign: boolean;
  currentUserId: string;
}) {
  const [state, action, pending] = useActionState<LeadFormState, FormData>(saveLead, {});
  const formRef = useRef<HTMLFormElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  // Last submitted values win (so nothing is lost on a validation error).
  const val = (k: string) => state.values?.[k] ?? (defaults[k] == null ? "" : String(defaults[k]));
  const [stateCode, setStateCode] = useState(val("state_code") || "08");
  const err = state.errors ?? {};

  const districts = masters.districts.filter((d) => d.state === stateCode);
  const discoms = masters.discoms.filter((d) => d.state === stateCode);

  return (
    <form ref={formRef} action={action} className="space-y-5" noValidate>
      {leadId && <input type="hidden" name="id" value={leadId} />}
      <input ref={confirmRef} type="hidden" name="confirm_duplicate" defaultValue="" />

      {state.error && (
        <div className="rounded-md border border-danger/30 bg-danger/5 px-3 py-2 text-[13px] text-danger">{state.error}</div>
      )}

      {state.duplicates && state.duplicates.length > 0 && (
        <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-[13px]">
          <div className="flex items-center gap-2 font-semibold text-warning">
            <AlertTriangle size={16} /> This mobile number already exists
          </div>
          <ul className="mt-2 space-y-1">
            {state.duplicates.map((d) => (
              <li key={d.id}>
                <Link href={`/leads/${d.id}`} className="text-primary underline" target="_blank">
                  {d.customer_name}
                </Link>{" "}
                <span className="text-subtle">
                  · {en.lead.status[d.status as keyof typeof en.lead.status] ?? d.status}
                  {d.city ? ` · ${d.city}` : ""}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                if (confirmRef.current) confirmRef.current.value = "1";
                formRef.current?.requestSubmit();
              }}
            >
              Save anyway
            </Button>
            <span className="self-center text-[12px] text-subtle">The Owner can merge duplicates later.</span>
          </div>
        </div>
      )}

      <section className="card p-5">
        <h2 className="mb-4 text-[14px] font-semibold text-ink">Contact</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label={en.lead.customerName} required error={err.customer_name}>
            <input name="customer_name" defaultValue={val("customer_name")} className="input" />
          </Field>
          <Field label={en.lead.mobile} required error={err.mobile} hint="10-digit Indian mobile number">
            <input name="mobile" inputMode="numeric" maxLength={14} defaultValue={val("mobile")} className="input tabular" />
          </Field>
          <Field label={en.lead.altMobile} error={err.alt_mobile}>
            <input name="alt_mobile" inputMode="numeric" maxLength={14} defaultValue={val("alt_mobile")} className="input tabular" />
          </Field>
          <Field label={en.lead.email} error={err.email}>
            <input name="email" type="email" defaultValue={val("email")} className="input" />
          </Field>
          <Field label={en.lead.address} error={err.address} className="md:col-span-2">
            <input name="address" defaultValue={val("address")} className="input" />
          </Field>
          <Field label={en.lead.city} required error={err.city}>
            <input name="city" defaultValue={val("city")} className="input" />
          </Field>
          <Field label={en.lead.state} required error={err.state_code}>
            <select name="state_code" value={stateCode} onChange={(e) => setStateCode(e.target.value)} className="input">
              {masters.states.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label={en.lead.district} error={err.district}>
            <select name="district" defaultValue={val("district")} className="input">
              <option value="">Select</option>
              {districts.map((o) => (
                <option key={o.value}>{o.value}</option>
              ))}
            </select>
          </Field>
          <Field label={en.lead.pin} error={err.pin}>
            <input name="pin" inputMode="numeric" maxLength={6} defaultValue={val("pin")} className="input tabular" />
          </Field>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="mb-4 text-[14px] font-semibold text-ink">Requirement</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label={en.lead.source} required error={err.source_id}>
            <select name="source_id" defaultValue={val("source_id")} className="input">
              <option value="">Select</option>
              {masters.sources.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label={en.lead.segment} required error={err.segment}>
            <select name="segment" defaultValue={val("segment") || "residential"} className="input">
              {Object.entries(en.lead.segments).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label={en.lead.monthlyBill} error={err.monthly_bill}>
            <input name="monthly_bill" inputMode="decimal" defaultValue={val("monthly_bill")} className="input tabular" />
          </Field>
          <Field label={en.lead.sanctionedLoad} error={err.sanctioned_load_kw}>
            <input name="sanctioned_load_kw" inputMode="decimal" defaultValue={val("sanctioned_load_kw")} className="input tabular" />
          </Field>
          <Field label={en.lead.discom} error={err.discom_id}>
            <select name="discom_id" defaultValue={val("discom_id")} className="input">
              <option value="">Select</option>
              {discoms.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label={en.lead.roofOwnership} error={err.roof_ownership}>
            <select name="roof_ownership" defaultValue={val("roof_ownership")} className="input">
              <option value="">Select</option>
              {Object.entries(en.lead.roofOwnerships).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label={en.lead.roofType} error={err.roof_type}>
            <select name="roof_type" defaultValue={val("roof_type")} className="input">
              <option value="">Select</option>
              {Object.entries(en.lead.roofTypes).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="mb-4 text-[14px] font-semibold text-ink">Follow-up</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label={en.lead.assignedTo} required error={err.assigned_to}>
            {canAssign ? (
              <select name="assigned_to" defaultValue={val("assigned_to") || currentUserId} className="input">
                {masters.users.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : (
              <>
                <input type="hidden" name="assigned_to" value={currentUserId} />
                <input disabled value="Me" className="input" />
              </>
            )}
          </Field>
          <Field label={en.lead.followUp} required error={err.follow_up_date}>
            <input name="follow_up_date" type="date" defaultValue={val("follow_up_date")} className="input" />
          </Field>
          <label className="flex items-center gap-2 text-[13px] md:col-span-3">
            <input type="checkbox" name="whatsapp_consent" defaultChecked={val("whatsapp_consent") === "true"} /> Customer agreed to receive WhatsApp messages
          </label>
          <Field label={en.lead.notes} error={err.notes} className="md:col-span-3">
            <textarea name="notes" rows={3} defaultValue={val("notes")} className="input" />
          </Field>
        </div>
      </section>

      <div className="flex justify-end gap-2">
        <ButtonLink href={leadId ? `/leads/${leadId}` : "/leads"} variant="secondary">
          Cancel
        </ButtonLink>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : leadId ? "Save changes" : "Create lead"}
        </Button>
      </div>
    </form>
  );
}

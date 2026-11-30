import { StatusPill } from "@/components/ui";
import { SubmitButton } from "@/components/ui/extra";
import { Section } from "@/components/ui/table";
import { FileUpload } from "@/components/upload";
import { can, getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { signedUrls } from "@/lib/files";
import { getSetting } from "@/lib/masters";
import { formatDate, formatINR, nowMs } from "@/lib/format";
import { pill, SUBSIDY_STAGE } from "@/lib/status";
import { saveCreditProof, saveSubsidy } from "@/app/(app)/subsidy/actions";
import { DocumentsTab } from "@/app/(app)/projects/[id]/documents-tab";

const STEPS: { stage: string; title: string; rule: string; fields: [string, string, string?][] }[] = [
  { stage: "registered", title: "1. Application registered", rule: "Created at order conversion", fields: [["application_no", "Portal application no."], ["registration_date", "Registration date", "date"], ["consumer_number", "Consumer number"]] },
  { stage: "feasibility_approved", title: "2. DISCOM feasibility", rule: "Should be done before installation", fields: [["feasibility_date", "Feasibility approval date", "date"]] },
  { stage: "installation_uploaded", title: "3. Installation details uploaded", rule: "After commissioning", fields: [["installation_upload_date", "Portal upload date", "date"]] },
  { stage: "wcr_submitted", title: "4. WCR submitted", rule: "Only after Testing & commissioning is Done", fields: [["wcr_date", "WCR submission date", "date"]] },
  { stage: "so_issued", title: "5. Service Order issued", rule: "Only after WCR", fields: [["so_number", "SO number"], ["so_date", "SO date", "date"]] },
  { stage: "net_metering_done", title: "6. Net metering done", rule: "Only after SO · last step · makes bank tranche 2 due", fields: [["net_meter_visit_date", "DISCOM visit date", "date"], ["net_meter_number", "Net meter number"], ["net_meter_install_date", "Net meter installation date", "date"]] },
  { stage: "credited", title: "7. Subsidy credited to customer", rule: "When the customer confirms · can be after closure", fields: [["credited_amount", "Amount credited (₹)"], ["credited_date", "Credit date", "date"]] },
];
const ORDER = STEPS.map((s) => s.stage);

export async function SubsidyPanel({ projectId, back }: { projectId: string; back?: string }) {
  const user = await getCurrentUser();
  const supabase = await createClient();
  const [{ data: s }, { data: p }, stuckDays] = await Promise.all([
    supabase.from("subsidies").select("*").eq("project_id", projectId).maybeSingle(),
    supabase.from("projects").select("commissioning_date, project_code").eq("id", projectId).single(),
    getSetting("subsidy_stuck_days", 45),
  ]);
  if (!s) return <p className="card p-6 text-subtle">No subsidy record for this project.</p>;
  const canEdit = can(user, "subsidy", "edit");
  const st = pill(SUBSIDY_STAGE, s.stage);
  const days = Math.floor((nowMs() - new Date(s.stage_changed_at).getTime()) / 86400000);
  const stuck = !["credited", "not_applicable", "rejected", "net_metering_done"].includes(s.stage) && days > stuckDays;
  const idx = ORDER.indexOf(s.stage);
  const urls = await signedUrls([s.credit_proof_path]);
  const ret = back ?? `/projects/${projectId}?tab=subsidy`;

  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-center gap-4 p-5">
        <div>
          <div className="text-[11px] text-subtle">Stage</div>
          <StatusPill tone={stuck ? "red" : st.tone}>{stuck ? `Stuck · ${st.label}` : st.label}</StatusPill>
        </div>
        <div>
          <div className="text-[11px] text-subtle">In this stage</div>
          <div className="text-[13px] font-semibold">{days} days</div>
        </div>
        <div>
          <div className="text-[11px] text-subtle">Expected subsidy (from quotation)</div>
          <div className="tabular text-[13px] font-semibold">{formatINR(s.expected_amount)}</div>
        </div>
        <div>
          <div className="text-[11px] text-subtle">Commissioned</div>
          <div className="text-[13px] font-semibold">{formatDate(p?.commissioning_date)}</div>
        </div>
        <p className="w-full text-[12px] text-subtle">
          The government credits the subsidy to the customer&apos;s bank account. It is tracked here for the customer and is never company money.
        </p>
      </div>

      {s.stage === "not_applicable" ? (
        <Section title="Not applicable">
          <p className="text-[13px] text-subtle">{s.skip_reason}</p>
          {canEdit && (
            <form action={saveSubsidy} className="mt-3">
              <input type="hidden" name="project_id" value={projectId} />
              <input type="hidden" name="back" value={ret} />
              <input type="hidden" name="reopen" value="1" />
              <SubmitButton variant="secondary">Track subsidy for this project</SubmitButton>
            </form>
          )}
        </Section>
      ) : (
        <form action={saveSubsidy} className="space-y-3">
          <input type="hidden" name="project_id" value={projectId} />
          <input type="hidden" name="back" value={ret} />
          {STEPS.map((step, i) => {
            const done = i <= idx;
            const locked =
              (step.stage === "wcr_submitted" && !p?.commissioning_date) ||
              (step.stage === "so_issued" && !s.wcr_date) ||
              (step.stage === "net_metering_done" && !s.so_date) ||
              (step.stage === "credited" && !s.net_meter_install_date);
            return (
              <div key={step.stage} className={`card p-4 ${done ? "border-solar/40" : ""}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[13px] font-semibold text-ink">{step.title}</div>
                  <span className="text-[11px] text-subtle">{step.rule}</span>
                </div>
                {locked && !done ? (
                  <p className="mt-2 text-[12px] text-subtle">Locked until the previous step is recorded.</p>
                ) : (
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    {step.fields.map(([name, label, type]) => (
                      <div key={name}>
                        <label className="label">{label}</label>
                        <input
                          name={name}
                          type={type ?? "text"}
                          defaultValue={(s as Record<string, unknown>)[name] == null ? "" : String((s as Record<string, unknown>)[name])}
                          className="input"
                          disabled={!canEdit}
                        />
                      </div>
                    ))}
                    {step.stage === "registered" && (
                      <div>
                        <label className="label">Scheme</label>
                        <select name="scheme" defaultValue={s.scheme} className="input" disabled={!canEdit}>
                          <option value="central">Central (PM Surya Ghar)</option>
                          <option value="state">State</option>
                          <option value="both">Both</option>
                        </select>
                      </div>
                    )}
                    {step.stage === "credited" && (
                      <div className="sm:col-span-3">
                        <label className="label">Proof (bank SMS / statement screenshot)</label>
                        <div className="flex items-center gap-3">
                          {s.credit_proof_path && urls[s.credit_proof_path] && (
                            <a href={urls[s.credit_proof_path]} target="_blank" rel="noreferrer" className="text-[13px] text-primary underline">
                              View proof
                            </a>
                          )}
                          {canEdit && <FileUpload folder={`projects/${projectId}/subsidy`} label="Upload proof" accept="image/*,application/pdf" camera={false} onSaved={saveCreditProof.bind(null, projectId)} />}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {canEdit && (
            <div className="flex flex-wrap items-center gap-3">
              <SubmitButton size="md">Save subsidy details</SubmitButton>
              <label className="flex items-center gap-1 text-[12px] text-subtle">
                <input type="checkbox" name="not_applicable" /> Not applicable, reason:
              </label>
              <input name="skip_reason" className="input h-8 w-56 py-0" placeholder="e.g. commercial project" />
            </div>
          )}
        </form>
      )}

      <div>
        <h3 className="mb-2 text-[14px] font-semibold text-ink">Document checklist</h3>
        <DocumentsTab projectId={projectId} canEdit={canEdit || can(user, "projects", "edit")} tab="subsidy" />
      </div>
    </div>
  );
}

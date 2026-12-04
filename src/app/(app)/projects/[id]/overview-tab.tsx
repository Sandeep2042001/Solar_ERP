import Link from "next/link";
import { Mono } from "@/components/ui";
import { ConfirmSubmit, SubmitButton } from "@/components/ui/extra";
import { KV, Section } from "@/components/ui/table";
import { can, type CurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { usersWithRole } from "@/lib/masters";
import { formatDate, formatINR } from "@/lib/format";
import { SYSTEM_TYPE } from "@/lib/status";
import { closeProject, requestClosure, setProjectStatus, updateProject } from "../actions";
import type { ProjectFull } from "./page";

export async function OverviewTab({ p, user }: { p: ProjectFull; user: CurrentUser }) {
  const supabase = await createClient();
  const [managers, { data: blockers }, { data: pl }] = await Promise.all([
    usersWithRole("pm"),
    supabase.rpc("project_closure_blockers", { p_project: p.id }),
    supabase.from("project_pl_v").select("*").eq("project_id", p.id).maybeSingle(),
  ]);
  const canEdit = can(user, "projects", "edit");
  const open = !["closed", "cancelled"].includes(p.status);
  const cost = pl ? Number(pl.material) + Number(pl.labour) + Number(pl.transport) + Number(pl.other) : 0;
  const margin = pl ? Number(pl.revenue) - cost : 0;
  const marginPct = pl && Number(pl.revenue) > 0 ? Math.round((margin / Number(pl.revenue)) * 1000) / 10 : 0;
  const block = (blockers ?? []) as string[];

  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <div className="space-y-5 lg:col-span-2">
        <Section title="Project">
          <KV
            items={[
              ["Customer", p.customer?.name],
              ["System", `${p.kwp} kWp ${SYSTEM_TYPE[p.system_type] ?? ""}`],
              ["Quotation", p.quotation ? <Link key="q" href={`/quotations/${p.quotation.id}`} className="text-primary hover:underline"><Mono>{`${p.quotation.quote_no}-R${p.quotation.version}`}</Mono></Link> : "—"],
              ["Contract value (incl. GST)", formatINR(p.contract_value)],
              ["Expected subsidy (to customer)", formatINR(p.quotation?.total_subsidy)],
              ["Commissioned on", formatDate(p.commissioning_date)],
              ["Closed on", formatDate(p.closed_date)],
              ["Lead", <Link key="l" href={`/leads/${p.lead_id}`} className="text-primary hover:underline">Open lead</Link>],
            ]}
          />
          {p.hold_reason && <p className="mt-3 text-[13px] text-danger">On hold: {p.hold_reason}</p>}
          {p.cancel_reason && <p className="mt-3 text-[13px] text-danger">Cancelled: {p.cancel_reason}</p>}
        </Section>

        {canEdit && open && (
          <Section title="Assignment">
            <form action={updateProject} className="grid gap-3 md:grid-cols-3">
              <input type="hidden" name="project_id" value={p.id} />
              <div>
                <label className="label">Project manager</label>
                <select name="manager_id" defaultValue={p.manager_id ?? ""} className="input">
                  <option value="">Not assigned</option>
                  {managers.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Target installation date</label>
                <input type="date" name="target_install_date" defaultValue={p.target_install_date ?? ""} className="input" />
              </div>
              <div className="flex items-end">
                <SubmitButton>Save</SubmitButton>
              </div>
              <div className="md:col-span-3">
                <label className="label">Site address (ship-to for POs)</label>
                <input name="site_address" defaultValue={p.site_address ?? ""} className="input" />
              </div>
            </form>
          </Section>
        )}

        {canEdit && open && (
          <Section title="Hold / cancel">
            <div className="flex flex-wrap gap-4">
              {p.status === "on_hold" ? (
                <form action={setProjectStatus}>
                  <input type="hidden" name="project_id" value={p.id} />
                  <input type="hidden" name="status" value="in_progress" />
                  <SubmitButton>Resume project</SubmitButton>
                </form>
              ) : (
                <form action={setProjectStatus} className="flex gap-2">
                  <input type="hidden" name="project_id" value={p.id} />
                  <input type="hidden" name="status" value="on_hold" />
                  <input name="reason" placeholder="Hold reason" className="input h-8 w-48 py-0" required />
                  <ConfirmSubmit message="Put this project on hold?" variant="secondary">
                    Put on hold
                  </ConfirmSubmit>
                </form>
              )}
              <form action={setProjectStatus} className="flex gap-2">
                <input type="hidden" name="project_id" value={p.id} />
                <input type="hidden" name="status" value="cancelled" />
                <input name="reason" placeholder="Cancel reason" className="input h-8 w-48 py-0" required />
                <ConfirmSubmit message="Cancel this project? This cannot be undone." variant="danger">
                  Cancel project
                </ConfirmSubmit>
              </form>
            </div>
            <p className="mt-2 text-[12px] text-subtle">Cancelling is blocked once material has been received at site.</p>
          </Section>
        )}
      </div>

      <div className="space-y-5">
        <Section title="Project P&L">
          {pl ? (
            <dl className="space-y-1.5 text-[13px]">
              {[
                ["Revenue (before GST)", pl.revenue],
                ["Material (received × PO rate)", pl.material],
                ["Labour", pl.labour],
                ["Transport", pl.transport],
                ["Liaisoning & other", pl.other],
              ].map(([k, v]) => (
                <div key={String(k)} className="flex justify-between">
                  <dt className="text-subtle">{k}</dt>
                  <dd className="tabular">{formatINR(Number(v))}</dd>
                </div>
              ))}
              <div className="flex justify-between border-t border-line pt-2 text-[14px] font-semibold">
                <dt>Margin</dt>
                <dd className={`tabular ${margin < 0 ? "text-danger" : "text-cta"}`}>
                  {formatINR(margin)} ({marginPct}%)
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-[13px] text-subtle">No data yet.</p>
          )}
        </Section>

        <Section title="Certificates & service">
          {p.commissioning_date ? (
            <div className="flex flex-wrap gap-2">
              <a href={`/print/installation-certificate/${p.id}`} target="_blank" className="rounded-md border border-line px-3 py-1.5 text-[12px] font-medium text-primary hover:bg-muted">Installation certificate</a>
              <a href={`/print/warranty-certificate/${p.id}`} target="_blank" className="rounded-md border border-line px-3 py-1.5 text-[12px] font-medium text-primary hover:bg-muted">Warranty certificate</a>
              <Link href={`/after-sales/new?project=${p.id}`} className="rounded-md border border-line px-3 py-1.5 text-[12px] font-medium text-primary hover:bg-muted">New service ticket</Link>
            </div>
          ) : (
            <p className="text-[13px] text-subtle">Certificates are available after Testing and commissioning is done.</p>
          )}
        </Section>

        <section id="closure" className="card p-5">
          <h2 className="mb-2 text-[14px] font-semibold text-ink">Closure</h2>
          {p.status === "closed" ? (
            <p className="text-[13px] text-cta">Closed on {formatDate(p.closed_date)}.</p>
          ) : block.length ? (
            <>
              <p className="mb-1 text-[13px] text-ink">Not ready to close:</p>
              <ul className="list-disc space-y-0.5 pl-5 text-[13px] text-danger">
                {block.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
              <p className="mt-2 text-[12px] text-subtle">Subsidy credit to the customer is not a closure condition.</p>
            </>
          ) : (
            <>
              <p className="text-[13px] text-cta">All dues paid and net metering done. Ready to close.</p>
              {p.closure_requested_at && <p className="text-[12px] text-subtle">Closure requested on {formatDate(p.closure_requested_at)}</p>}
              <div className="mt-3 flex gap-2">
                {!user.isAdmin && can(user, "closure", "create") && !p.closure_requested_at && (
                  <form action={requestClosure}>
                    <input type="hidden" name="project_id" value={p.id} />
                    <SubmitButton>Request closure</SubmitButton>
                  </form>
                )}
                {user.isAdmin && (
                  <form action={closeProject}>
                    <input type="hidden" name="project_id" value={p.id} />
                    <ConfirmSubmit message="Close this project? This is final.">Close project</ConfirmSubmit>
                  </form>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

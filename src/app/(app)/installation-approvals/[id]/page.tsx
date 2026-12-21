import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, MessageSquareWarning } from "lucide-react";
import { Mono, StatusPill } from "@/components/ui";
import { ConfirmSubmit, SubmitButton } from "@/components/ui/extra";
import { Alert, KV, Section } from "@/components/ui/table";
import { FileUpload } from "@/components/upload";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { signedUrls } from "@/lib/files";
import { formatDate, formatDateTime } from "@/lib/format";
import { pill, PROOF_KINDS, REPORT_STATUS } from "@/lib/status";
import { addProofPhoto, removeProofPhoto, reviewReport, saveReport } from "../actions";

export const metadata: Metadata = { title: "Installation proof" };

export default async function ReportPage({ params, searchParams }: PageProps<"/installation-approvals/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requirePermission("installation");
  const supabase = await createClient();
  const { data: r } = await supabase
    .from("installation_reports")
    .select("*, project:projects(id, project_code, kwp, site_address, customer:customers(name, mobile)), submitter:profiles!installation_reports_submitted_by_fkey(full_name), reviewer:profiles!installation_reports_reviewed_by_fkey(full_name)")
    .eq("id", id)
    .maybeSingle();
  if (!r) notFound();
  const { data: photos } = await supabase.from("installation_photos").select("id, kind, file_path, created_at").eq("report_id", id).order("created_at");
  const urls = await signedUrls((photos ?? []).map((p) => p.file_path));
  const project = r.project as { id: string; project_code: string; kwp: number; site_address: string | null; customer: { name: string; mobile: string } };
  const st = pill(REPORT_STATUS, r.status);
  const editable = ["draft", "changes_requested"].includes(r.status) && can(user, "installation", "create");
  const missing = PROOF_KINDS.filter(([k, , req]) => req && !(photos ?? []).some((p) => p.kind === k)).map(([, l]) => l);

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/installation-approvals" className="mb-3 inline-flex items-center gap-1 text-[12px] text-subtle hover:text-primary">
        <ArrowLeft size={14} /> Installation proof
      </Link>
      {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}

      <div className="card mb-5 flex flex-wrap items-center gap-3 p-5">
        <div className="flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[18px] font-semibold text-ink">{project.customer?.name}</h1>
            <StatusPill tone={st.tone}>{st.label}</StatusPill>
          </div>
          <div className="mt-1 text-[13px] text-subtle">
            <Link href={`/projects/${project.id}`} className="text-primary hover:underline"><Mono>{project.project_code}</Mono></Link> · {project.kwp} kWp · {project.site_address}
          </div>
        </div>
      </div>

      {r.status === "changes_requested" && r.admin_feedback && (
        <div className="mb-5 flex gap-2 rounded-md border border-danger/30 bg-danger/5 p-4 text-[13px] text-danger">
          <MessageSquareWarning size={18} className="shrink-0" />
          <div><b>Owner feedback:</b> {r.admin_feedback}<div className="mt-1 text-[12px] text-subtle">Fix the photos or note below and submit again.</div></div>
        </div>
      )}
      {r.status === "approved" && (
        <div className="mb-5 flex gap-2 rounded-md border border-solar/30 bg-solar/10 p-4 text-[13px] text-cta">
          <CheckCircle2 size={18} className="shrink-0" />
          <div>Approved by {(r.reviewer as { full_name: string } | null)?.full_name} on {formatDate(r.reviewed_at)}.{r.admin_feedback ? <> Feedback: {r.admin_feedback}</> : null}</div>
        </div>
      )}

      <Section title="Proof photos">
        <p className="mb-4 text-[12px] text-subtle">Solar panels, inverter and net meter photos are required. Add as many photos as you like; they are compressed to under 1 MB.</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PROOF_KINDS.map(([kind, label, required]) => {
            const list = (photos ?? []).filter((p) => p.kind === kind);
            return (
              <div key={kind} className={`rounded-md border p-3 ${required && !list.length ? "border-warning/50" : "border-line"}`}>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-ink">{label}{required && <span className="text-danger"> *</span>}</span>
                  {editable && <FileUpload folder={`installation/${id}/${kind}`} label="Add" onSaved={addProofPhoto.bind(null, id, kind)} />}
                </div>
                <div className="flex flex-wrap gap-2">
                  {list.map((p) =>
                    urls[p.file_path] ? (
                      <div key={p.id} className="relative">
                        <a href={urls[p.file_path]} target="_blank" rel="noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={urls[p.file_path]} alt={label} className="h-24 w-24 rounded object-cover" />
                        </a>
                        {editable && (
                          <form action={removeProofPhoto} className="absolute right-0.5 top-0.5">
                            <input type="hidden" name="report_id" value={id} />
                            <input type="hidden" name="photo_id" value={p.id} />
                            <ConfirmSubmit message="Remove this photo?" variant="secondary" className="h-6 px-1.5 text-[11px]">✕</ConfirmSubmit>
                          </form>
                        )}
                      </div>
                    ) : null,
                  )}
                  {!list.length && <span className="text-[12px] text-subtle">No photo yet</span>}
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      <Section title="Installer note" className="mt-5">
        {editable ? (
          <form action={saveReport} className="space-y-3">
            <input type="hidden" name="id" value={id} />
            <textarea name="installer_note" rows={4} defaultValue={r.installer_note ?? ""} className="input" placeholder="What was installed, any issue at site, customer instructions…" />
            {missing.length > 0 && <p className="text-[12px] text-warning">Still needed before submitting: {missing.join(", ")}</p>}
            <div className="flex flex-wrap gap-2">
              <SubmitButton variant="secondary" name="intent" value="save">Save note</SubmitButton>
              <ConfirmSubmit name="intent" value="submit" message="Submit this installation proof to the Owner for approval?" disabled={missing.length > 0}>
                Submit for approval
              </ConfirmSubmit>
            </div>
          </form>
        ) : (
          <>
            <p className="whitespace-pre-wrap text-[13px] text-ink">{r.installer_note || "—"}</p>
            <KV cols={3} items={[
              ["Submitted by", (r.submitter as { full_name: string } | null)?.full_name ?? "—"],
              ["Submitted on", formatDateTime(r.submitted_at)],
              ["Photos", String((photos ?? []).length)],
            ]} />
          </>
        )}
      </Section>

      {user.isAdmin && r.status === "submitted" && (
        <Section title="Owner review" className="mt-5">
          <form action={reviewReport} className="space-y-3">
            <input type="hidden" name="id" value={id} />
            <textarea name="admin_feedback" rows={3} className="input" placeholder="Feedback for the installer (needed when sending back)" />
            <div className="flex flex-wrap gap-2">
              <ConfirmSubmit name="decision" value="approve" message="Approve this installation?">Approve installation</ConfirmSubmit>
              <ConfirmSubmit name="decision" value="changes" variant="danger" message="Send back to the installer with this feedback?">Send back with feedback</ConfirmSubmit>
            </div>
          </form>
        </Section>
      )}
    </div>
  );
}

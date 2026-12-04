import clsx from "clsx";
import { StatusPill } from "@/components/ui";
import { SubmitButton } from "@/components/ui/extra";
import { FileUpload } from "@/components/upload";
import { createClient } from "@/lib/supabase/server";
import { signedUrls } from "@/lib/files";
import { formatDate, todayIST } from "@/lib/format";
import { MILESTONE_STATUS, pill } from "@/lib/status";
import { addMilestonePhoto, updateMilestone } from "../actions";
import { fillTemplate, getTemplate } from "@/lib/wa";
import { whatsappLink } from "@/lib/format";

type M = {
  id: string;
  sequence: number;
  code: string;
  name: string;
  status: string;
  planned_date: string | null;
  actual_date: string | null;
  remarks: string | null;
  override_reason: string | null;
  done_by_user: { full_name: string } | null;
  milestone_photos: { id: string; file_path: string }[];
};

export async function MilestonesTab({ projectId, canEdit, isAdmin }: { projectId: string; canEdit: boolean; isAdmin: boolean }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("project_milestones")
    .select("id, sequence, code, name, status, planned_date, actual_date, remarks, override_reason, done_by_user:profiles!project_milestones_done_by_fkey(full_name), milestone_photos(id, file_path)")
    .eq("project_id", projectId)
    .order("sequence");
  const ms = (data ?? []) as unknown as M[];
  const [{ data: proj }, tpl] = await Promise.all([
    supabase.from("projects").select("project_code, customer:customers(name, mobile)").eq("id", projectId).single(),
    getTemplate("milestone_update"),
  ]);
  const cust = proj?.customer as unknown as { name: string; mobile: string } | null;
  const urls = await signedUrls(ms.flatMap((m) => m.milestone_photos.map((p) => p.file_path)));
  const today = todayIST();
  const firstOpen = ms.find((m) => m.status !== "done")?.sequence;

  return (
    <div className="space-y-3">
      <p className="text-[12px] text-subtle">
        Milestones are completed in order. A proof photo is needed to mark one Done. “Material received at site” needs a GRN first. “Testing and
        commissioning” unlocks the WCR and the commissioning instalment.
      </p>
      {ms.map((m) => {
        const p = pill(MILESTONE_STATUS, m.status);
        const late = m.status !== "done" && m.planned_date && m.planned_date < today;
        const outOfOrder = firstOpen !== undefined && m.sequence > firstOpen && m.status !== "done";
        return (
          <div key={m.id} className={clsx("card p-4", late && "border-danger/50", m.sequence === firstOpen && "ring-2 ring-primary/15")}>
            <div className="flex flex-wrap items-center gap-3">
              <span className={clsx("flex h-7 w-7 items-center justify-center rounded-full text-[12px] font-semibold", m.status === "done" ? "bg-solar text-white" : "bg-muted text-subtle")}>
                {m.sequence}
              </span>
              <span className="flex-1 text-[14px] font-semibold text-ink">{m.name}</span>
              {m.status === "done" && cust && (
                <a href={whatsappLink(cust.mobile, fillTemplate(tpl, { customer: cust.name, project: proj?.project_code, milestone: m.name }))} target="_blank" rel="noreferrer" className="text-[12px] text-solar hover:underline">
                  Tell customer
                </a>
              )}
              <StatusPill tone={late ? "red" : p.tone}>{late ? "Delayed" : p.label}</StatusPill>
            </div>
            <div className="mt-2 grid gap-1 pl-10 text-[12px] text-subtle sm:grid-cols-3">
              <span>Planned: {formatDate(m.planned_date)}</span>
              <span>Done: {formatDate(m.actual_date)}</span>
              <span>By: {m.done_by_user?.full_name ?? "—"}</span>
            </div>
            {m.override_reason && <div className="mt-1 pl-10 text-[12px] text-warning">Owner override: {m.override_reason}</div>}
            {m.remarks && <div className="mt-1 pl-10 text-[13px] text-ink">{m.remarks}</div>}
            <div className="mt-3 flex flex-wrap gap-2 pl-10">
              {m.milestone_photos.map((ph) =>
                urls[ph.file_path] ? (
                  <a key={ph.id} href={urls[ph.file_path]} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={urls[ph.file_path]} alt="Proof" className="h-16 w-16 rounded object-cover" />
                  </a>
                ) : null,
              )}
            </div>
            {canEdit && (
              <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3 pl-10">
                <FileUpload folder={`projects/${projectId}/milestones/${m.code}`} label="Proof photo" onSaved={addMilestonePhoto.bind(null, m.id, projectId)} />
                <form action={updateMilestone} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="project_id" value={projectId} />
                  <input type="hidden" name="milestone_id" value={m.id} />
                  <div>
                    <label className="label">Planned</label>
                    <input type="date" name="planned_date" defaultValue={m.planned_date ?? ""} className="input h-8 py-0" />
                  </div>
                  <div>
                    <label className="label">Status</label>
                    <select name="status" defaultValue={m.status} className="input h-8 py-0">
                      <option value="pending">Pending</option>
                      <option value="in_progress">In progress</option>
                      <option value="done">Done</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">Remarks</label>
                    <input name="remarks" defaultValue={m.remarks ?? ""} className="input h-8 w-48 py-0" />
                  </div>
                  {isAdmin && outOfOrder && (
                    <div>
                      <label className="label">Override reason (Owner)</label>
                      <input name="override_reason" placeholder="Only to skip order" className="input h-8 w-44 py-0" />
                    </div>
                  )}
                  <SubmitButton>Update</SubmitButton>
                </form>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

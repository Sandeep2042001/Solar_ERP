import Link from "next/link";
import { StatusPill } from "@/components/ui";
import { SubmitButton } from "@/components/ui/extra";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { pill, REPORT_STATUS } from "@/lib/status";
import { startReport } from "../../installation-approvals/actions";

export async function InstallationTab({ projectId, canCreate }: { projectId: string; canCreate: boolean }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("installation_reports")
    .select("id, status, submitted_at, admin_feedback, installation_photos(count)")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });
  const rows = (data ?? []) as unknown as { id: string; status: string; submitted_at: string | null; admin_feedback: string | null; installation_photos: { count: number }[] }[];
  const open = rows.find((r) => r.status !== "approved");
  return (
    <div className="space-y-4">
      <p className="text-[13px] text-subtle">When the installation is finished, the installer adds photos (panels, inverter, meter and more) with a note. The Owner approves it or sends it back with feedback.</p>
      {canCreate && !rows.some((r) => r.status === "approved") && (
        <form action={startReport}>
          <input type="hidden" name="project_id" value={projectId} />
          <SubmitButton size="md">{open ? "Open installation proof" : "Add installation proof"}</SubmitButton>
        </form>
      )}
      <ul className="card divide-y divide-line">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13px]">
            <Link href={`/installation-approvals/${r.id}`} className="font-medium text-primary hover:underline">Installation proof</Link>
            <StatusPill tone={pill(REPORT_STATUS, r.status).tone}>{pill(REPORT_STATUS, r.status).label}</StatusPill>
            <span className="text-subtle">{r.installation_photos?.[0]?.count ?? 0} photos</span>
            <span className="text-subtle">{r.submitted_at ? `Submitted ${formatDateTime(r.submitted_at)}` : "Not submitted"}</span>
            {r.admin_feedback && <span className="w-full text-[12px] text-ink">Owner: {r.admin_feedback}</span>}
          </li>
        ))}
        {!rows.length && <li className="px-5 py-4 text-[13px] text-subtle">No installation proof yet.</li>}
      </ul>
    </div>
  );
}

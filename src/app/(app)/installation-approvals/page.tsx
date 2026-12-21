import type { Metadata } from "next";
import Link from "next/link";
import { Mono, PageHeader, StatTile, StatusPill } from "@/components/ui";
import { SubmitButton } from "@/components/ui/extra";
import { Alert, EmptyRow, Section, Table, Td } from "@/components/ui/table";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { pill, REPORT_STATUS } from "@/lib/status";
import { startReport } from "./actions";

export const metadata: Metadata = { title: "Installation proof" };

type R = {
  id: string; status: string; submitted_at: string | null; updated_at: string; installer_note: string | null;
  project: { id: string; project_code: string; customer: { name: string } | null } | null;
  submitter: { full_name: string } | null;
};

export default async function InstallationApprovalsPage({ searchParams }: PageProps<"/installation-approvals">) {
  const user = await requirePermission("installation");
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : user.isAdmin ? "submitted" : "";
  const supabase = await createClient();
  let q = supabase
    .from("installation_reports")
    .select("id, status, submitted_at, updated_at, installer_note, project:projects(id, project_code, customer:customers(name)), submitter:profiles!installation_reports_submitted_by_fkey(full_name)")
    .order("updated_at", { ascending: false })
    .limit(300);
  if (status) q = q.eq("status", status);
  const [{ data }, { data: all }, { data: projects }] = await Promise.all([
    q,
    supabase.from("installation_reports").select("status, project_id"),
    supabase.from("projects").select("id, project_code, customer:customers(name)").in("status", ["in_progress", "commissioned", "not_started"]).order("project_code"),
  ]);
  const rows = (data ?? []) as unknown as R[];
  const counts = (s: string) => (all ?? []).filter((x) => x.status === s).length;
  const withReport = new Set((all ?? []).map((x) => x.project_id));
  const canCreate = can(user, "installation", "create");

  const filters: [string, string][] = [["", "All"], ["submitted", "Waiting for approval"], ["changes_requested", "Changes needed"], ["draft", "Draft"], ["approved", "Approved"]];

  return (
    <>
      <PageHeader
        title="Installation proof"
        subtitle={user.isAdmin ? "Installers submit site photos and a note when the installation is finished. Approve, or send back with feedback." : "When installation is finished, add photos of panels, inverter, meter and more, write a note, and submit to the Owner."}
      />
      {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Waiting for approval" value={counts("submitted")} tone="amber" href="/installation-approvals?status=submitted" />
        <StatTile label="Changes needed" value={counts("changes_requested")} tone="red" href="/installation-approvals?status=changes_requested" />
        <StatTile label="Drafts" value={counts("draft")} href="/installation-approvals?status=draft" />
        <StatTile label="Approved" value={counts("approved")} tone="green" href="/installation-approvals?status=approved" />
      </div>

      {canCreate && (
        <Section title="Start a new installation proof" className="mb-5">
          <form action={startReport} className="flex flex-wrap gap-2">
            <select name="project_id" className="input max-w-md" required>
              <option value="">Choose the project</option>
              {((projects ?? []) as unknown as { id: string; project_code: string; customer: { name: string } | null }[]).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.project_code} · {p.customer?.name}{withReport.has(p.id) ? " (report exists)" : ""}
                </option>
              ))}
            </select>
            <SubmitButton size="md">Open</SubmitButton>
          </form>
        </Section>
      )}

      <div className="mb-3 flex flex-wrap gap-2">
        {filters.map(([k, label]) => (
          <Link key={k} href={`/installation-approvals${k ? `?status=${k}` : "?status="}`} className={`rounded-full px-3 py-1 text-[12px] ${status === k ? "bg-primary text-white" : "bg-surface text-subtle ring-1 ring-line"}`}>
            {label}
          </Link>
        ))}
      </div>
      <Table head={["Project", "Customer", "Installer", "Submitted", "Note", "Status"]} minWidth={880}>
        {rows.length === 0 && <EmptyRow cols={6} text="Nothing here." />}
        {rows.map((r) => {
          const p = pill(REPORT_STATUS, r.status);
          return (
            <tr key={r.id} className="hover:bg-muted/40">
              <Td><Link href={`/installation-approvals/${r.id}`} className="text-primary hover:underline"><Mono>{r.project?.project_code}</Mono></Link></Td>
              <Td>{r.project?.customer?.name}</Td>
              <Td>{r.submitter?.full_name ?? "—"}</Td>
              <Td className="tabular">{r.submitted_at ? formatDateTime(r.submitted_at) : "—"}</Td>
              <Td className="max-w-xs truncate text-subtle">{r.installer_note ?? "—"}</Td>
              <Td><StatusPill tone={p.tone}>{p.label}</StatusPill></Td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}

import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/ui/extra";
import { Alert } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { usersWithRole } from "@/lib/masters";
import { todayIST } from "@/lib/format";
import { ISSUE_TYPE } from "@/lib/status";
import { createTicket } from "../actions";

export const metadata: Metadata = { title: "New service ticket" };

export default async function NewTicketPage({ searchParams }: PageProps<"/after-sales/new">) {
  await requirePermission("after_sales", "create");
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: projects }, techs] = await Promise.all([
    supabase.from("projects").select("id, project_code, customer:customers(name, mobile)").in("status", ["commissioned", "closed", "in_progress"]).order("project_code"),
    usersWithRole("survey"),
  ]);
  const pid = typeof sp.project === "string" ? sp.project : "";
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="New service ticket" subtitle="Customer complaint on an installed system. Warranty status is checked from the commissioning date." />
      {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}
      <form action={createTicket} className="card grid gap-4 p-5 md:grid-cols-2">
        <div className="md:col-span-2">
          <label className="label">Project / customer *</label>
          <select name="project_id" defaultValue={pid} className="input" required>
            <option value="">Select</option>
            {((projects ?? []) as unknown as { id: string; project_code: string; customer: { name: string; mobile: string } }[]).map((p) => (
              <option key={p.id} value={p.id}>{p.project_code} · {p.customer?.name} · {p.customer?.mobile}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Issue type *</label>
          <select name="issue_type" className="input">{Object.entries(ISSUE_TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
        <div>
          <label className="label">Priority</label>
          <select name="priority" defaultValue="normal" className="input"><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select>
        </div>
        <div className="md:col-span-2">
          <label className="label">What is the problem? *</label>
          <textarea name="description" rows={3} className="input" required placeholder="e.g. Inverter shows grid fault and trips every afternoon" />
        </div>
        <div>
          <label className="label">Assign technician</label>
          <select name="technician_id" className="input"><option value="">Assign later</option>{techs.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select>
        </div>
        <div><label className="label">Visit date</label><input type="date" name="visit_date" className="input" /></div>
        <div><label className="label">Reported on</label><input type="date" name="reported_on" defaultValue={todayIST()} className="input" /></div>
        <div className="flex items-end md:col-span-2"><SubmitButton size="md">Create ticket</SubmitButton></div>
      </form>
    </div>
  );
}

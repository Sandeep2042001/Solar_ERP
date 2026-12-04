import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { Mono, StatusPill, buttonClass } from "@/components/ui";
import { SubmitButton } from "@/components/ui/extra";
import { Alert, KV, Section, Table, Td } from "@/components/ui/table";
import { FileUpload } from "@/components/upload";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { signedUrls } from "@/lib/files";
import { usersWithRole } from "@/lib/masters";
import { formatDate, todayIST, whatsappLink } from "@/lib/format";
import { fillTemplate, getTemplate } from "@/lib/wa";
import { CLAIM_STATUS, ISSUE_TYPE, pill, TICKET_STATUS } from "@/lib/status";
import { createClaim, saveTicketPhoto, updateTicket } from "../actions";

export const metadata: Metadata = { title: "Service ticket" };

export default async function TicketPage({ params, searchParams }: PageProps<"/after-sales/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requirePermission("after_sales");
  const supabase = await createClient();
  const { data: t } = await supabase
    .from("service_tickets")
    .select("*, project:projects(id, project_code, site_address, commissioning_date, customer:customers(name, mobile)), technician:profiles!service_tickets_technician_id_fkey(full_name, mobile)")
    .eq("id", id)
    .maybeSingle();
  if (!t) notFound();
  const project = t.project as { id: string; project_code: string; site_address: string | null; commissioning_date: string | null; customer: { name: string; mobile: string } };
  const tech = t.technician as { full_name: string; mobile: string | null } | null;
  const [{ data: warranty }, { data: claims }, techs, tpl] = await Promise.all([
    supabase.from("warranty_v").select("serial, item_id, item, make, product_warranty_until, performance_warranty_until").eq("project_id", project.id),
    supabase.from("warranty_claims").select("id, claim_no, status, serial, item:items(name)").eq("ticket_id", id),
    usersWithRole("survey"),
    getTemplate("ticket_technician"),
  ]);
  const urls = await signedUrls([t.photo_path]);
  const today = todayIST();
  const canEdit = can(user, "after_sales", "edit");
  const msg = fillTemplate(tpl, { ticket: t.ticket_no, customer: project.customer?.name, mobile: project.customer?.mobile, address: project.site_address, issue: `${ISSUE_TYPE[t.issue_type]}: ${t.description}`, date: formatDate(t.visit_date) });

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/after-sales" className="mb-3 inline-flex items-center gap-1 text-[12px] text-subtle hover:text-primary"><ArrowLeft size={14} /> After-sales</Link>
      {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}
      <div className="card mb-5 flex flex-wrap items-center gap-3 p-5">
        <Mono className="text-[18px] font-semibold">{t.ticket_no}</Mono>
        <StatusPill tone={pill(TICKET_STATUS, t.status).tone}>{pill(TICKET_STATUS, t.status).label}</StatusPill>
        {t.under_warranty !== null && <StatusPill tone={t.under_warranty ? "green" : "gray"}>{t.under_warranty ? "In warranty" : "Out of warranty"}</StatusPill>}
        <span className="text-[13px] text-subtle">{ISSUE_TYPE[t.issue_type]}</span>
        <div className="ml-auto flex gap-2">
          {tech?.mobile && <a href={whatsappLink(tech.mobile, msg)} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}><MessageCircle size={14} className="text-solar" /> Send to technician</a>}
          <a href={whatsappLink(project.customer.mobile)} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}><MessageCircle size={14} className="text-solar" /> Customer</a>
        </div>
      </div>
      <div className="grid gap-5 md:grid-cols-3">
        <Section title="Complaint" className="md:col-span-2">
          <KV items={[
            ["Project", <Link key="p" href={`/projects/${project.id}`} className="text-primary hover:underline"><Mono>{project.project_code}</Mono></Link>],
            ["Customer", `${project.customer?.name} · ${project.customer?.mobile}`],
            ["Site", project.site_address],
            ["Commissioned", formatDate(project.commissioning_date)],
            ["Reported on", formatDate(t.reported_on)],
            ["Resolved on", formatDate(t.resolved_on)],
          ]} />
          <p className="mt-3 whitespace-pre-wrap rounded bg-muted p-3 text-[13px]">{t.description}</p>
          {t.resolution && <p className="mt-2 text-[13px]"><b>Resolution:</b> {t.resolution}</p>}
        </Section>
        <Section title="Photo">
          {t.photo_path && urls[t.photo_path] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <a href={urls[t.photo_path]} target="_blank" rel="noreferrer"><img src={urls[t.photo_path]} alt="Issue" className="mb-2 w-full rounded" /></a>
          ) : <p className="mb-2 text-[13px] text-subtle">No photo yet.</p>}
          {canEdit && <FileUpload folder={`tickets/${id}`} label="Add photo" multiple={false} onSaved={saveTicketPhoto.bind(null, id)} />}
        </Section>
      </div>

      {canEdit && (
        <Section title="Update" className="mt-5">
          <form action={updateTicket} className="grid gap-3 md:grid-cols-4">
            <input type="hidden" name="id" value={id} />
            <div><label className="label">Status</label><select name="status" defaultValue={t.status} className="input">{Object.entries(TICKET_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
            <div><label className="label">Technician</label><select name="technician_id" defaultValue={t.technician_id ?? ""} className="input"><option value="">Unassigned</option>{techs.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select></div>
            <div><label className="label">Visit date</label><input type="date" name="visit_date" defaultValue={t.visit_date ?? ""} className="input" /></div>
            <div><label className="label">Priority</label><select name="priority" defaultValue={t.priority} className="input"><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select></div>
            <div className="md:col-span-3"><label className="label">Resolution / work done</label><input name="resolution" defaultValue={t.resolution ?? ""} className="input" /></div>
            <div className="flex items-end"><SubmitButton size="md">Save</SubmitButton></div>
          </form>
        </Section>
      )}

      <Section title="Warranty of installed items" className="mt-5">
        <Table head={["Item", "Serial", "Product warranty till", "Performance till"]} minWidth={600}>
          {((warranty ?? []) as { serial: string; item: string; make: string | null; product_warranty_until: string | null; performance_warranty_until: string | null }[]).map((w) => (
            <tr key={w.serial}>
              <Td>{w.item}{w.make ? ` · ${w.make}` : ""}</Td>
              <Td className="font-mono text-[12px]">{w.serial}</Td>
              <Td className={w.product_warranty_until && w.product_warranty_until < today ? "text-danger" : ""}>{formatDate(w.product_warranty_until)}</Td>
              <Td>{formatDate(w.performance_warranty_until)}</Td>
            </tr>
          ))}
          {!warranty?.length && <tr><td colSpan={4} className="px-4 py-4 text-subtle">No serial numbers recorded for this project.</td></tr>}
        </Table>
        {canEdit && (warranty ?? []).length > 0 && (
          <form action={createClaim} className="mt-3 flex flex-wrap gap-2">
            <input type="hidden" name="project_id" value={project.id} />
            <input type="hidden" name="ticket_id" value={id} />
            <select name="serial" className="input h-8 w-72 py-0" required>
              <option value="">Raise warranty claim for serial…</option>
              {((warranty ?? []) as { serial: string; item: string }[]).map((w) => <option key={w.serial} value={w.serial}>{w.item} · {w.serial}</option>)}
            </select>
            <input name="notes" placeholder="Claim notes" className="input h-8 w-56 py-0" />
            <SubmitButton>Raise claim</SubmitButton>
          </form>
        )}
        {(claims ?? []).length > 0 && (
          <ul className="mt-3 text-[13px]">
            {((claims ?? []) as unknown as { id: string; claim_no: string; status: string; serial: string | null }[]).map((c) => (
              <li key={c.id}><Mono>{c.claim_no}</Mono> · {c.serial} · <StatusPill tone={pill(CLAIM_STATUS, c.status).tone}>{pill(CLAIM_STATUS, c.status).label}</StatusPill></li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

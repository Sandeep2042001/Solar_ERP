import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MessageCircle, Phone } from "lucide-react";
import { ButtonLink, Mono, StatusPill, buttonClass } from "@/components/ui";
import { Tabs } from "@/components/ui/extra";
import { Alert } from "@/components/ui/table";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatINR, formatMobile, formatNumber, todayIST, whatsappLink } from "@/lib/format";
import { PAYMENT_MODE, pill, PROJECT_STATUS, SUBSIDY_STAGE } from "@/lib/status";
import { OverviewTab } from "./overview-tab";
import { MilestonesTab } from "./milestones-tab";
import { MaterialsTab } from "./materials-tab";
import { DocumentsTab } from "./documents-tab";
import { CostsTab } from "./costs-tab";
import { ActivityTab } from "./activity-tab";
import { InstallationTab } from "./installation-tab";
import { SubsidyPanel } from "@/components/modules/subsidy-panel";
import { PaymentsPanel } from "@/components/modules/payments-panel";

export const metadata: Metadata = { title: "Project" };

export type ProjectFull = {
  id: string;
  project_code: string;
  kwp: number;
  system_type: string;
  payment_mode: string;
  status: string;
  site_address: string | null;
  target_install_date: string | null;
  commissioning_date: string | null;
  closed_date: string | null;
  contract_value: number;
  hold_reason: string | null;
  cancel_reason: string | null;
  manager_id: string | null;
  closure_requested_at: string | null;
  quotation_id: string;
  lead_id: string;
  customer: { id: string; name: string; mobile: string; email: string | null } | null;
  manager: { full_name: string } | null;
  quotation: { id: string; quote_no: string; version: number; grand_total: number; total_subsidy: number } | null;
};

export default async function ProjectPage({ params, searchParams }: PageProps<"/projects/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const tab = typeof sp.tab === "string" ? sp.tab : "overview";
  const user = await requirePermission("projects");
  const supabase = await createClient();
  const { data } = await supabase
    .from("projects")
    .select("*, customer:customers(id, name, mobile, email), manager:profiles!projects_manager_id_fkey(full_name), quotation:quotations(id, quote_no, version, grand_total, total_subsidy)")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const p = data as unknown as ProjectFull;

  const [{ data: inst }, { data: sub }, { data: ms }, { count: grnCount }] = await Promise.all([
    supabase.from("instalments_v").select("balance, status").eq("project_id", id),
    supabase.from("subsidies").select("stage").eq("project_id", id).maybeSingle(),
    supabase.from("project_milestones").select("code, name, status, planned_date, sequence").eq("project_id", id).order("sequence"),
    supabase.from("grns").select("id", { count: "exact", head: true }).eq("project_id", id),
  ]);
  const balance = (inst ?? []).reduce((s, i) => s + Number(i.balance), 0);
  const overdue = (inst ?? []).some((i) => i.status === "overdue");
  const today = todayIST();
  const delayed = (ms ?? []).some((m) => m.status !== "done" && m.planned_date && m.planned_date < today);
  const st = pill(PROJECT_STATUS, p.status);
  const ss = pill(SUBSIDY_STAGE, sub?.stage);

  // The one obvious next step.
  const nextMs = (ms ?? []).find((m) => m.status !== "done");
  let next: { label: string; href: string } | null = null;
  if (!["closed", "cancelled"].includes(p.status)) {
    if (nextMs?.code === "material_received" && !grnCount) next = { label: "Record GRN", href: `/site-material/new?project=${id}` };
    else if (nextMs) next = { label: `Update: ${nextMs.name}`, href: `/projects/${id}?tab=milestones` };
    else if (sub && ["registered", "feasibility_approved", "installation_uploaded"].includes(sub.stage)) next = { label: "Submit WCR", href: `/subsidy/${id}` };
    else if (sub && ["wcr_submitted", "so_issued"].includes(sub.stage)) next = { label: "Record SO / net metering", href: `/subsidy/${id}` };
    else if (balance > 0) next = { label: "Record payment", href: `/payments/${id}` };
    else next = { label: "Close project", href: `/projects/${id}?tab=overview#closure` };
  }

  const tabs = [
    { key: "overview", label: "Overview" },
    { key: "milestones", label: "Milestones" },
    { key: "materials", label: "Materials" },
    { key: "installation", label: "Installation proof" },
    { key: "subsidy", label: "Subsidy" },
    { key: "payments", label: "Payments" },
    { key: "documents", label: "Documents" },
    { key: "costs", label: "Costs" },
    { key: "activity", label: "Activity" },
  ];

  return (
    <>
      <Link href="/projects" className="mb-3 inline-flex items-center gap-1 text-[12px] text-subtle hover:text-primary">
        <ArrowLeft size={14} /> Projects
      </Link>
      {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}

      {/* Status header: stage, payment mode, balance due, DISCOM stage */}
      <div className="card mb-5 p-5">
        <div className="flex flex-wrap items-start gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Mono className="text-[18px] font-semibold text-ink">{p.project_code}</Mono>
              <StatusPill tone={st.tone}>{st.label}</StatusPill>
              {delayed && !["closed", "cancelled"].includes(p.status) && <StatusPill tone="red">Delayed</StatusPill>}
            </div>
            <div className="mt-1 text-[15px] font-semibold text-ink">{p.customer?.name}</div>
            <div className="text-[13px] text-subtle">
              {formatNumber(p.kwp)} kWp · {p.site_address}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {p.customer && (
              <>
                <a href={`tel:+91${p.customer.mobile}`} className={buttonClass("secondary", "sm")}>
                  <Phone size={14} /> {formatMobile(p.customer.mobile)}
                </a>
                <a href={whatsappLink(p.customer.mobile)} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}>
                  <MessageCircle size={14} className="text-solar" />
                </a>
              </>
            )}
            {next && (
              <ButtonLink href={next.href} size="sm">
                {next.label}
              </ButtonLink>
            )}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 md:grid-cols-4">
          <div>
            <div className="text-[11px] text-subtle">Stage</div>
            <div className="text-[13px] font-semibold">{nextMs?.name ?? "All milestones done"}</div>
          </div>
          <div>
            <div className="text-[11px] text-subtle">Payment mode</div>
            <div className="text-[13px] font-semibold">{PAYMENT_MODE[p.payment_mode]}</div>
          </div>
          <div>
            <div className="text-[11px] text-subtle">Balance due</div>
            <div className={`tabular text-[13px] font-semibold ${overdue ? "text-danger" : ""}`}>{formatINR(balance)}</div>
          </div>
          <div>
            <div className="text-[11px] text-subtle">Subsidy / DISCOM</div>
            <StatusPill tone={ss.tone}>{ss.label}</StatusPill>
          </div>
        </div>
      </div>

      <Tabs tabs={tabs} />
      {tab === "overview" && <OverviewTab p={p} user={user} />}
      {tab === "milestones" && <MilestonesTab projectId={id} canEdit={can(user, "projects", "edit")} isAdmin={user.isAdmin} />}
      {tab === "materials" && <MaterialsTab projectId={id} user={user} />}
      {tab === "subsidy" && <SubsidyPanel projectId={id} />}
      {tab === "payments" && <PaymentsPanel projectId={id} />}
      {tab === "documents" && <DocumentsTab projectId={id} canEdit={can(user, "projects", "edit") || can(user, "subsidy", "edit")} />}
      {tab === "costs" && <CostsTab projectId={id} canEdit={can(user, "projects", "edit")} />}
      {tab === "activity" && <ActivityTab projectId={id} />}
      {tab === "installation" && <InstallationTab projectId={id} canCreate={can(user, "installation", "create")} />}
    </>
  );
}

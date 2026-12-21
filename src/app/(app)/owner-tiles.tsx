import { StatTile } from "@/components/ui";
import { can, type CurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getSetting } from "@/lib/masters";
import { formatINRShort, formatNumber, todayIST } from "@/lib/format";
import { nowMs } from "@/lib/format";

/** Owner dashboard (spec 14). Every tile opens the filtered list behind it. */
export async function OwnerTiles({ user }: { user: CurrentUser }) {
  const supabase = await createClient();
  const today = todayIST();
  const month = today.slice(0, 7);
  const weekEnd = new Date(nowMs() + 7 * 86400000).toISOString().slice(0, 10);
  const [tickets, stock, proofs] = await Promise.all([
    can(user, "after_sales") ? supabase.from("service_tickets").select("status").in("status", ["open", "in_progress"]) : null,
    can(user, "inventory") ? supabase.from("stock_summary_v").select("low").eq("low", true) : null,
    user.isAdmin ? supabase.from("installation_reports").select("id").eq("status", "submitted") : null,
  ]);
  const [proj, rec, bills, pos, subs, loans, stuckDays, loanDays] = await Promise.all([
    can(user, "projects") ? supabase.from("projects").select("kwp, created_at, status, project_milestones(status, planned_date)").eq("is_deleted", false) : null,
    can(user, "payments") ? supabase.from("receipts").select("amount, receipt_date").gte("receipt_date", `${month}-01`).eq("is_deleted", false) : null,
    can(user, "vendor_bills") ? supabase.from("vendor_bills").select("bill_date, total_amount, tds_amount, paid_amount, status, vendor:vendors(payment_terms_days)").in("status", ["approved", "partially_paid", "matched", "mismatch"]) : null,
    can(user, "procurement") ? supabase.from("purchase_orders").select("id, delivery_date").in("status", ["approved", "sent", "partially_received"]) : null,
    can(user, "subsidy") ? supabase.from("subsidies").select("stage, stage_changed_at, project:projects(commissioning_date)") : null,
    can(user, "payments") ? supabase.from("loans").select("status, status_changed_at") : null,
    getSetting("subsidy_stuck_days", 45),
    getSetting("loan_stuck_days", 21),
  ]);
  type P = { kwp: number; created_at: string; status: string; project_milestones: { status: string; planned_date: string | null }[] };
  const projects = (proj?.data ?? []) as unknown as P[];
  const kwMonth = projects.filter((p) => p.created_at.slice(0, 7) === month && p.status !== "cancelled").reduce((s, p) => s + Number(p.kwp), 0);
  const delayed = projects.filter((p) => !["closed", "cancelled"].includes(p.status) && p.project_milestones.some((m) => m.status !== "done" && m.planned_date && m.planned_date < today)).length;
  const byStatus = (st: string) => projects.filter((p) => p.status === st).length;
  const collections = (rec?.data ?? []).reduce((s, r) => s + Number(r.amount), 0);
  type B = { bill_date: string; total_amount: number; tds_amount: number; paid_amount: number; vendor: { payment_terms_days: number } };
  const payWeek = ((bills?.data ?? []) as unknown as B[])
    .filter((b) => new Date(new Date(b.bill_date).getTime() + (b.vendor?.payment_terms_days ?? 0) * 86400000).toISOString().slice(0, 10) <= weekEnd)
    .reduce((s, b) => s + Number(b.total_amount) - Number(b.tds_amount) - Number(b.paid_amount), 0);
  const pendingDel = (pos?.data ?? []).length;
  const lateDel = (pos?.data ?? []).filter((p) => p.delivery_date && p.delivery_date < today).length;
  type S = { stage: string; stage_changed_at: string; project: { commissioning_date: string | null } | null };
  const s = (subs?.data ?? []) as unknown as S[];
  const now = nowMs();
  const waitWcr = s.filter((x) => x.project?.commissioning_date && ["registered", "feasibility_approved", "installation_uploaded"].includes(x.stage)).length;
  const waitSo = s.filter((x) => x.stage === "wcr_submitted").length;
  const waitNm = s.filter((x) => x.stage === "so_issued").length;
  const stuck = s.filter((x) => !["credited", "not_applicable", "rejected", "net_metering_done"].includes(x.stage) && (now - new Date(x.stage_changed_at).getTime()) / 86400000 > stuckDays).length;
  const notCredited = s.filter((x) => x.stage === "net_metering_done").length;
  const l = loans?.data ?? [];
  const awaitingSanction = l.filter((x) => ["to_apply", "applied", "documents_pending"].includes(x.status)).length;
  const awaitingT2 = l.filter((x) => x.status === "tranche1_received").length;
  const loanStuck = l.filter((x) => !["fully_disbursed", "rejected"].includes(x.status) && (now - new Date(x.status_changed_at).getTime()) / 86400000 > loanDays).length;

  return (
    <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {proj && <StatTile label="kW sold this month" value={formatNumber(kwMonth)} hint={`${byStatus("in_progress")} in progress · ${byStatus("commissioned")} commissioned`} href="/projects" />}
      {proj && <StatTile label="Delayed projects" value={delayed} tone={delayed ? "red" : "green"} hint={delayed ? "Past a planned date" : "On track"} href="/projects?delayed=1" />}
      {rec && <StatTile label="Collections this month" value={formatINRShort(collections)} tone="green" hint="Receipts" href="/payments?tab=receipts" />}
      {bills && <StatTile label="Payables due this week" value={formatINRShort(payWeek)} tone="amber" hint="Vendor bills" href="/vendor-bills" />}
      {pos && <StatTile label="Pending deliveries" value={pendingDel} tone={lateDel ? "red" : undefined} hint={lateDel ? `${lateDel} late` : "Open POs"} href="/purchase?tab=pending" />}
      {subs && <StatTile label="Waiting for WCR / SO / net metering" value={`${waitWcr} / ${waitSo} / ${waitNm}`} href="/subsidy?view=wcr" />}
      {subs && <StatTile label="Stuck subsidies" value={stuck} tone={stuck ? "red" : "green"} hint={`Over ${stuckDays} days`} href="/subsidy?stuck=1" />}
      {subs && <StatTile label="Subsidy not yet credited" value={notCredited} tone="amber" hint="Follow up with customer" href="/subsidy?view=pending_credit" />}
      {proofs && <StatTile label="Installation proofs to approve" value={(proofs.data ?? []).length} tone={(proofs.data ?? []).length ? "amber" : "green"} hint="Submitted by installers" href="/installation-approvals?status=submitted" />}
      {tickets && <StatTile label="Open service tickets" value={(tickets.data ?? []).length} tone={(tickets.data ?? []).length ? "amber" : "green"} hint="After-sales" href="/after-sales" />}
      {stock && <StatTile label="Low stock items" value={(stock.data ?? []).length} tone={(stock.data ?? []).length ? "red" : "green"} hint="At or below reorder level" href="/inventory?low=1" />}
      {loans && <StatTile label="Loans awaiting sanction / tranche 2" value={`${awaitingSanction} / ${awaitingT2}`} tone={loanStuck ? "red" : undefined} hint={loanStuck ? `${loanStuck} stuck` : undefined} href="/payments?tab=loans" />}
    </div>
  );
}

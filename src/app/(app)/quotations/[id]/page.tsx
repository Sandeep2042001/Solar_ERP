import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MessageCircle, Printer } from "lucide-react";
import { ButtonLink, Mono, StatusPill, buttonClass } from "@/components/ui";
import { ConfirmSubmit } from "@/components/ui/extra";
import { Alert, KV, Section, Table, Td } from "@/components/ui/table";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { usersWithRole } from "@/lib/masters";
import { formatDate, formatINR, formatNumber, whatsappLink } from "@/lib/format";
import { pill, QUOTE_STATUS, SYSTEM_TYPE, TRIGGER_LABEL } from "@/lib/status";
import { approveQuotation, closeQuotation, markNegotiation, reviseQuotation, sendQuotation } from "../actions";
import { AcceptDialog } from "./accept-dialog";
import { fillTemplate, getTemplate } from "@/lib/wa";

export const metadata: Metadata = { title: "Quotation" };

export default async function QuotationPage({ params, searchParams }: PageProps<"/quotations/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requirePermission("quotation");
  const supabase = await createClient();
  await supabase.rpc("expire_quotations");
  const { data: q } = await supabase
    .from("quotations")
    .select("*, quote_lines(*), quote_instalments(*), lead:leads(id, customer_name, mobile, segment), salesperson:profiles!quotations_salesperson_id_fkey(full_name)")
    .eq("id", id)
    .maybeSingle();
  if (!q) notFound();
  const [{ data: versions }, { data: project }, managers, { data: financiers }] = await Promise.all([
    supabase.from("quotations").select("id, version, status").eq("quote_no", q.quote_no).order("version"),
    supabase.from("projects").select("id, project_code").eq("quotation_id", id).maybeSingle(),
    usersWithRole("pm"),
    supabase.from("financiers").select("id, name").eq("is_active", true).order("name"),
  ]);

  const p = pill(QUOTE_STATUS, q.status);
  const canEdit = can(user, "quotation", "edit");
  type L = { id: string; description: string; make: string | null; quantity: number; unit: string; rate: number; gst_rate: number; amount: number; sort_order: number };
  type I = { id: string; name: string; payer: string; amount: number; trigger: string; milestone_code: string | null; sort_order: number };
  const lines = (q.quote_lines as L[]).sort((a, b) => a.sort_order - b.sort_order);
  const inst = (q.quote_instalments as I[]).sort((a, b) => a.sort_order - b.sort_order);
  const label = `${q.quote_no}-R${q.version}`;
  const shareText = fillTemplate(await getTemplate("quote_share"), { customer: q.lead.customer_name, quote: label, kw: q.kwp, amount: formatINR(q.grand_total), subsidy: formatINR(q.total_subsidy), net: formatINR(q.net_customer_cost), date: formatDate(q.valid_until) });

  return (
    <>
      <Link href="/quotations" className="mb-3 inline-flex items-center gap-1 text-[12px] text-subtle hover:text-primary">
        <ArrowLeft size={14} /> Quotations
      </Link>
      {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}

      <div className="card mb-5 flex flex-wrap items-start gap-4 p-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[20px] font-semibold text-ink">
              <Mono className="text-[18px]">{label}</Mono>
            </h1>
            <StatusPill tone={p.tone}>{p.label}</StatusPill>
          </div>
          <div className="mt-1 text-[13px] text-subtle">
            <Link href={`/leads/${q.lead.id}`} className="text-primary hover:underline">
              {q.lead.customer_name}
            </Link>{" "}
            · {formatNumber(q.kwp)} kWp {SYSTEM_TYPE[q.system_type]} · {q.salesperson?.full_name} · valid till {formatDate(q.valid_until)} · PDF{" "}
            {q.package_pricing ? "hides item prices" : "shows item prices"}
          </div>
          {(versions ?? []).length > 1 && (
            <div className="mt-2 flex flex-wrap gap-1 text-[12px]">
              {versions!.map((v) => (
                <Link key={v.id} href={`/quotations/${v.id}`} className={`rounded px-2 py-0.5 ${v.id === id ? "bg-primary text-white" : "bg-muted text-subtle"}`}>
                  R{v.version} · {pill(QUOTE_STATUS, v.status).label}
                </Link>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={`/print/quotation/${id}`} target="_blank" className={buttonClass("secondary", "sm")}>
            <Printer size={14} /> PDF
          </a>
          <a href={whatsappLink(q.lead.mobile, shareText)} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}>
            <MessageCircle size={14} className="text-solar" /> WhatsApp
          </a>
          {project && (
            <ButtonLink href={`/projects/${project.id}`} size="sm">
              Open {project.project_code}
            </ButtonLink>
          )}
          {canEdit && q.status === "draft" && (
            <>
              <ButtonLink href={`/quotations/${id}/edit`} variant="secondary" size="sm">
                Edit
              </ButtonLink>
              <form action={sendQuotation}>
                <input type="hidden" name="id" value={id} />
                <ConfirmSubmit message="Send this quotation to the customer?">Send quote</ConfirmSubmit>
              </form>
            </>
          )}
          {user.isAdmin && q.status === "pending_approval" && (
            <form action={approveQuotation}>
              <input type="hidden" name="id" value={id} />
              <ConfirmSubmit message={`Approve discount of ${formatINR(q.discount_amount)} and send?`}>Approve discount & send</ConfirmSubmit>
            </form>
          )}
          {canEdit && ["sent", "negotiation", "pending_approval", "rejected", "expired"].includes(q.status) && (
            <form action={reviseQuotation}>
              <input type="hidden" name="id" value={id} />
              <ConfirmSubmit message="Create a new revision? This version becomes read-only." variant="secondary">
                Revise (R{q.version + 1})
              </ConfirmSubmit>
            </form>
          )}
          {canEdit && (q.status === "sent" || q.status === "negotiation") && (
            <AcceptDialog
              quoteId={id}
              grandTotal={Number(q.grand_total)}
              managers={managers}
              financiers={(financiers ?? []).map((f) => ({ value: f.id, label: f.name }))}
              firstInstalment={inst[0] ? Number(inst[0].amount) : 0}
              defaultOpen={sp.accept === "1"}
            />
          )}
          {canEdit && q.status === "sent" && (
            <form action={markNegotiation}>
              <input type="hidden" name="id" value={id} />
              <ConfirmSubmit message="Mark this quotation as under negotiation?" variant="secondary">
                Mark negotiation
              </ConfirmSubmit>
            </form>
          )}
        </div>
      </div>

      {canEdit && ["sent", "negotiation", "pending_approval", "expired"].includes(q.status) && (
        <form action={closeQuotation} className="card mb-5 flex flex-wrap items-center gap-2 px-5 py-3 text-[13px]">
          <input type="hidden" name="id" value={id} />
          <span className="text-subtle">Customer not going ahead?</span>
          <select name="outcome" className="input h-8 w-28 py-0" defaultValue="lost">
            <option value="lost">Lost</option>
            <option value="junk">Junk</option>
          </select>
          <input name="reason" placeholder="Reason (needed for Lost)" className="input h-8 w-64 py-0" />
          <ConfirmSubmit message="Close this quotation? The lead will also be closed if it has no other open quotation." variant="secondary">
            Close quotation
          </ConfirmSubmit>
        </form>
      )}
      {q.status === "pending_approval" && !user.isAdmin && <Alert tone="amber">Waiting for Owner approval because the discount is above the limit.</Alert>}
      {q.rejected_reason && <Alert>Lost: {q.rejected_reason}</Alert>}

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Table head={["Item", "Make", "Qty", "Rate", "GST", "Amount"]} minWidth={640}>
            {lines.map((l) => (
              <tr key={l.id}>
                <Td>{l.description}</Td>
                <Td className="text-subtle">{l.make ?? "—"}</Td>
                <Td right>
                  {formatNumber(l.quantity)} {l.unit}
                </Td>
                <Td right>{formatINR(l.rate)}</Td>
                <Td right>{formatNumber(l.gst_rate)}%</Td>
                <Td right>{formatINR(l.amount)}</Td>
              </tr>
            ))}
          </Table>
          <Section title="Payment terms">
            <Table head={["Instalment", "Payer", "Trigger", "Amount"]} minWidth={520}>
              {inst.map((r) => (
                <tr key={r.id}>
                  <Td>{r.name}</Td>
                  <Td>{r.payer === "bank" ? "Bank" : "Customer"}</Td>
                  <Td className="text-subtle">
                    {TRIGGER_LABEL[r.trigger]}
                    {r.milestone_code ? `: ${r.milestone_code.replace(/_/g, " ")}` : ""}
                  </Td>
                  <Td right>{formatINR(r.amount)}</Td>
                </tr>
              ))}
            </Table>
          </Section>
        </div>
        <Section title="Totals">
          <KV
            cols={2}
            items={[
              ["Subtotal", formatINR(q.subtotal)],
              ["Discount", q.discount_amount > 0 ? `${formatINR(q.discount_amount)}${q.discount_type === "percent" ? ` (${q.discount_value}%)` : ""}` : "—"],
              [q.igst > 0 ? "IGST" : "CGST + SGST", formatINR(Number(q.cgst) + Number(q.sgst) + Number(q.igst))],
              ["Grand total", <b key="g">{formatINR(q.grand_total)}</b>],
              ["Central subsidy", formatINR(q.central_subsidy)],
              ["State subsidy", formatINR(q.state_subsidy)],
              ["Net cost to customer", <b key="n">{formatINR(q.net_customer_cost)}</b>],
              ["Payback", q.payback_years ? `${q.payback_years} years` : "—"],
              ["Annual generation", `${formatNumber(q.annual_generation_kwh)} kWh`],
              ["Annual savings", formatINR(q.annual_savings)],
            ]}
          />
        </Section>
      </div>
    </>
  );
}

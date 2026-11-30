import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail, MessageCircle, Printer } from "lucide-react";
import { ButtonLink, Mono, StatusPill, buttonClass } from "@/components/ui";
import { ConfirmSubmit, SubmitButton } from "@/components/ui/extra";
import { Alert, KV, Section, Table, Td } from "@/components/ui/table";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR, formatNumber, whatsappLink } from "@/lib/format";
import { pill, PO_STATUS } from "@/lib/status";
import { poAction } from "../../actions";

export const metadata: Metadata = { title: "Purchase order" };

export default async function PoPage({ params, searchParams }: PageProps<"/purchase/po/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requirePermission("procurement");
  const supabase = await createClient();
  const { data: po } = await supabase
    .from("purchase_orders")
    .select("*, vendor:vendors(name, mobile, email, gstin), project:projects(id, project_code, customer:customers(name)), pr:purchase_requisitions(id, pr_no), approver:profiles!purchase_orders_approved_by_fkey(full_name)")
    .eq("id", id)
    .maybeSingle();
  if (!po) notFound();
  const [{ data: lines }, { data: grns }, { data: lim }] = await Promise.all([
    supabase.from("po_lines").select("id, quantity, rate, gst_rate, amount, item:items(name, unit, is_serialised), grn_lines(quantity)").eq("po_id", id),
    supabase.from("grns").select("id, grn_no, received_date, is_reversal").eq("po_id", id).order("created_at"),
    supabase.from("app_settings").select("value").eq("key", "po_approval_limit").single(),
  ]);
  type L = { id: string; quantity: number; rate: number; gst_rate: number; amount: number; item: { name: string; unit: string; is_serialised: boolean }; grn_lines: { quantity: number }[] };
  const rows = (lines ?? []) as unknown as L[];
  const st = pill(PO_STATUS, po.status);
  const limit = Number(lim?.value ?? 200000);
  const canEdit = can(user, "procurement", "edit") || can(user, "procurement", "create");
  const vendor = po.vendor as { name: string; mobile: string | null; email: string | null; gstin: string | null };
  const project = po.project as { id: string; project_code: string; customer: { name: string } };
  const msg = `Purchase order ${po.po_no} from Padmanaabh Solar Solutions: ${formatINR(po.grand_total)}. Deliver to: ${po.ship_to}${po.delivery_date ? ` by ${formatDate(po.delivery_date)}` : ""}.`;

  return (
    <>
      <Link href="/purchase?tab=po" className="mb-3 inline-flex items-center gap-1 text-[12px] text-subtle hover:text-primary">
        <ArrowLeft size={14} /> Purchase orders
      </Link>
      {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}
      {po.status === "pending_approval" && <Alert tone="amber">PO value is above {formatINR(limit)}. Waiting for Owner approval.</Alert>}

      <div className="card mb-5 flex flex-wrap items-start gap-3 p-5">
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <Mono className="text-[18px] font-semibold">{po.po_no}</Mono>
            <StatusPill tone={st.tone}>{st.label}</StatusPill>
          </div>
          <div className="mt-1 text-[13px] text-subtle">
            {vendor.name} · <Link href={`/projects/${project.id}?tab=materials`} className="text-primary hover:underline"><Mono>{project.project_code}</Mono></Link> · {project.customer?.name}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`/print/po/${id}`} target="_blank" className={buttonClass("secondary", "sm")}><Printer size={14} /> PDF</a>
          {vendor.mobile && <a href={whatsappLink(vendor.mobile, msg)} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}><MessageCircle size={14} className="text-solar" /> WhatsApp</a>}
          {vendor.email && <a href={`mailto:${vendor.email}?subject=${encodeURIComponent(`Purchase order ${po.po_no}`)}&body=${encodeURIComponent(msg)}`} className={buttonClass("secondary", "sm")}><Mail size={14} /> Email</a>}
          {canEdit && po.status === "draft" && (
            <form action={poAction}><input type="hidden" name="po_id" value={id} /><input type="hidden" name="action" value="submit" />
              <ConfirmSubmit message={Number(po.grand_total) > limit ? "Send this PO for Owner approval?" : "Approve this PO?"}>{Number(po.grand_total) > limit && !user.isAdmin ? "Send for approval" : "Approve PO"}</ConfirmSubmit>
            </form>
          )}
          {user.isAdmin && po.status === "pending_approval" && (
            <form action={poAction}><input type="hidden" name="po_id" value={id} /><input type="hidden" name="action" value="approve" />
              <ConfirmSubmit message={`Approve PO for ${formatINR(po.grand_total)}?`}>Approve (Owner)</ConfirmSubmit>
            </form>
          )}
          {canEdit && po.status === "approved" && (
            <form action={poAction}><input type="hidden" name="po_id" value={id} /><input type="hidden" name="action" value="send" />
              <ConfirmSubmit message="Mark this PO as sent to the vendor?">Mark sent to vendor</ConfirmSubmit>
            </form>
          )}
          {can(user, "grn", "create") && ["approved", "sent", "partially_received"].includes(po.status) && (
            <ButtonLink href={`/site-material/new?po=${id}`} size="sm">Record GRN</ButtonLink>
          )}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Table head={["Item", "Qty", "Received", "Rate", "GST", "Amount"]} minWidth={640}>
            {rows.map((l) => (
              <tr key={l.id}>
                <Td>{l.item.name}{l.item.is_serialised && <span className="ml-1 text-[11px] text-subtle">(serial no. needed)</span>}</Td>
                <Td right>{formatNumber(l.quantity)} {l.item.unit}</Td>
                <Td right>{formatNumber(l.grn_lines.reduce((s, g) => s + Number(g.quantity), 0))}</Td>
                <Td right>{formatINR(l.rate)}</Td>
                <Td right>{formatNumber(l.gst_rate)}%</Td>
                <Td right>{formatINR(l.amount)}</Td>
              </tr>
            ))}
          </Table>
          <Section title="GRNs">
            <ul className="space-y-1 text-[13px]">
              {(grns ?? []).map((g) => (
                <li key={g.id}><Link href={`/site-material/${g.id}`} className="text-primary hover:underline"><Mono>{g.grn_no}</Mono></Link> <span className={g.is_reversal ? "text-danger" : "text-subtle"}>{g.is_reversal ? "Reversal" : formatDate(g.received_date)}</span></li>
              ))}
              {!grns?.length && <li className="text-subtle">Nothing received yet.</li>}
            </ul>
          </Section>
        </div>
        <div className="space-y-5">
          <Section title="Summary">
            <KV items={[
              ["Subtotal (incl. freight)", formatINR(po.subtotal)],
              ["GST", formatINR(po.tax_total)],
              ["Grand total", <b key="g">{formatINR(po.grand_total)}</b>],
              ["PO date", formatDate(po.po_date)],
              ["Requisition", (po.pr as { pr_no: string } | null)?.pr_no ?? "—"],
              ["Approved by", (po.approver as { full_name: string } | null)?.full_name ?? "—"],
            ]} />
            {po.terms && <p className="mt-3 text-[12px] text-subtle">{po.terms}</p>}
          </Section>
          {canEdit && !["cancelled", "closed", "received"].includes(po.status) && (
            <Section title="Delivery">
              <form action={poAction} className="space-y-2">
                <input type="hidden" name="po_id" value={id} /><input type="hidden" name="action" value="dates" />
                <label className="label">Ship to (customer site)</label>
                <input name="ship_to" defaultValue={po.ship_to} className="input" />
                <label className="label">Delivery date</label>
                <input type="date" name="delivery_date" defaultValue={po.delivery_date ?? ""} className="input" />
                <SubmitButton variant="secondary">Save</SubmitButton>
              </form>
              <form action={poAction} className="mt-4 flex gap-2">
                <input type="hidden" name="po_id" value={id} /><input type="hidden" name="action" value="cancel" />
                <input name="reason" placeholder="Cancel reason" className="input h-8 py-0" required />
                <ConfirmSubmit message="Cancel this PO?" variant="danger">Cancel PO</ConfirmSubmit>
              </form>
            </Section>
          )}
        </div>
      </div>
    </>
  );
}

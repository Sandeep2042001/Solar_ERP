import type { Metadata } from "next";
import Link from "next/link";
import { Mono, PageHeader, StatTile, StatusPill } from "@/components/ui";
import { Tabs } from "@/components/ui/extra";
import { EmptyRow, Table, Td } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR, formatINRShort, formatNumber, todayIST } from "@/lib/format";
import { pill, PO_STATUS, PR_STATUS } from "@/lib/status";

export const metadata: Metadata = { title: "Purchase" };

export default async function PurchasePage({ searchParams }: PageProps<"/purchase">) {
  await requirePermission("procurement");
  const sp = await searchParams;
  const tab = typeof sp.tab === "string" ? sp.tab : "pr";
  const supabase = await createClient();
  const today = todayIST();
  const [{ data: prs }, { data: pos }, { data: pending }] = await Promise.all([
    supabase.from("purchase_requisitions").select("id, pr_no, status, created_at, project:projects(id, project_code, customer:customers(name))").eq("is_deleted", false).order("created_at", { ascending: false }).limit(300),
    supabase.from("purchase_orders").select("id, po_no, status, po_date, delivery_date, grand_total, vendor:vendors(name), project:projects(project_code)").eq("is_deleted", false).order("created_at", { ascending: false }).limit(300),
    supabase
      .from("po_lines")
      .select("id, quantity, item:items(name, unit), po:purchase_orders!inner(id, po_no, status, delivery_date, vendor:vendors(name), project:projects(project_code)), grn_lines(quantity)")
      .in("po.status", ["approved", "sent", "partially_received"]),
  ]);
  type P = { id: string; quantity: number; item: { name: string; unit: string }; po: { id: string; po_no: string; delivery_date: string | null; vendor: { name: string }; project: { project_code: string } }; grn_lines: { quantity: number }[] };
  const pend = ((pending ?? []) as unknown as P[])
    .map((l) => ({ ...l, pendingQty: Number(l.quantity) - l.grn_lines.reduce((s, g) => s + Number(g.quantity), 0) }))
    .filter((l) => l.pendingQty > 0)
    .sort((a, b) => (a.po.delivery_date ?? "9") .localeCompare(b.po.delivery_date ?? "9"));
  type PO = { id: string; po_no: string; status: string; po_date: string; delivery_date: string | null; grand_total: number; vendor: { name: string } | null; project: { project_code: string } | null };
  const poRows = (pos ?? []) as unknown as PO[];
  type PR = { id: string; pr_no: string; status: string; created_at: string; project: { id: string; project_code: string; customer: { name: string } | null } | null };
  const prRows = (prs ?? []) as unknown as PR[];

  return (
    <>
      <PageHeader
        title="Purchase"
        subtitle="Requisition → RFQ → PO → delivery to the customer's site. Every purchase belongs to a project."
        actions={
          <Link href="/vendors" className="text-[13px] text-primary hover:underline">
            Vendors →
          </Link>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Requisitions open" value={prRows.filter((r) => ["draft", "submitted", "rfq_sent", "po_partial"].includes(r.status)).length} href="/purchase?tab=pr" />
        <StatTile label="POs pending approval" value={poRows.filter((r) => r.status === "pending_approval").length} tone="amber" hint="Above approval limit" href="/purchase?tab=po" />
        <StatTile label="Open PO value" value={formatINRShort(poRows.filter((r) => ["approved", "sent", "partially_received"].includes(r.status)).reduce((s, r) => s + Number(r.grand_total), 0))} />
        <StatTile label="Late deliveries" value={new Set(pend.filter((l) => l.po.delivery_date && l.po.delivery_date < today).map((l) => l.po.id)).size} tone="red" hint="Past delivery date" href="/purchase?tab=pending" />
      </div>
      <Tabs tabs={[{ key: "pr", label: "Requisitions" }, { key: "po", label: "Purchase orders" }, { key: "pending", label: "Pending deliveries" }]} />

      {tab === "pr" && (
        <Table head={["PR", "Project", "Customer", "Created", "Status"]} minWidth={640}>
          {prRows.length === 0 && <EmptyRow cols={5} text="Requisitions are created when a quotation is accepted." />}
          {prRows.map((r) => (
            <tr key={r.id} className="hover:bg-muted/40">
              <Td><Link href={`/purchase/pr/${r.id}`} className="text-primary hover:underline"><Mono>{r.pr_no}</Mono></Link></Td>
              <Td><Mono>{r.project?.project_code}</Mono></Td>
              <Td>{r.project?.customer?.name}</Td>
              <Td className="tabular">{formatDate(r.created_at)}</Td>
              <Td><StatusPill tone={pill(PR_STATUS, r.status).tone}>{pill(PR_STATUS, r.status).label}</StatusPill></Td>
            </tr>
          ))}
        </Table>
      )}

      {tab === "po" && (
        <Table head={["PO", "Vendor", "Project", "Date", "Delivery", "Value", "Status"]} minWidth={820}>
          {poRows.length === 0 && <EmptyRow cols={7} />}
          {poRows.map((r) => (
            <tr key={r.id} className="hover:bg-muted/40">
              <Td><Link href={`/purchase/po/${r.id}`} className="text-primary hover:underline"><Mono>{r.po_no}</Mono></Link></Td>
              <Td>{r.vendor?.name}</Td>
              <Td><Mono>{r.project?.project_code}</Mono></Td>
              <Td className="tabular">{formatDate(r.po_date)}</Td>
              <Td className={`tabular ${r.delivery_date && r.delivery_date < today && ["approved", "sent", "partially_received"].includes(r.status) ? "font-semibold text-danger" : ""}`}>{formatDate(r.delivery_date)}</Td>
              <Td right>{formatINR(r.grand_total)}</Td>
              <Td><StatusPill tone={pill(PO_STATUS, r.status).tone}>{pill(PO_STATUS, r.status).label}</StatusPill></Td>
            </tr>
          ))}
        </Table>
      )}

      {tab === "pending" && (
        <Table head={["Due", "Vendor", "PO", "Project", "Item", "Pending qty"]} minWidth={760}>
          {pend.length === 0 && <EmptyRow cols={6} text="Nothing pending." />}
          {pend.map((l) => (
            <tr key={l.id} className={l.po.delivery_date && l.po.delivery_date < today ? "bg-danger/5" : ""}>
              <Td className="tabular">{formatDate(l.po.delivery_date)}</Td>
              <Td>{l.po.vendor?.name}</Td>
              <Td><Link href={`/purchase/po/${l.po.id}`} className="text-primary hover:underline"><Mono>{l.po.po_no}</Mono></Link></Td>
              <Td><Mono>{l.po.project?.project_code}</Mono></Td>
              <Td>{l.item?.name}</Td>
              <Td right>{formatNumber(l.pendingQty)} {l.item?.unit}</Td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}

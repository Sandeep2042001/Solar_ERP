import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import clsx from "clsx";
import { Mono, StatusPill } from "@/components/ui";
import { SubmitButton, Tabs } from "@/components/ui/extra";
import { Alert, Section, Table, Td } from "@/components/ui/table";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatINR, formatNumber } from "@/lib/format";
import { pill, PO_STATUS, PR_STATUS } from "@/lib/status";
import { addPrLine, createPurchaseOrders, savePrLines, saveVendorQuote } from "../../actions";

export const metadata: Metadata = { title: "Requisition" };

type Line = { id: string; item_id: string; bom_qty: number; leftover_qty: number; quantity: number; over_bom_approved_by: string | null; item: { name: string; unit: string; gst_rate: number; standard_rate: number; category: string } };
type Quote = { id: string; vendor_id: string; pr_line_id: string; rate: number; gst_rate: number; freight: number; delivery_days: number | null; landed_cost: number; is_selected: boolean };

export default async function PrPage({ params, searchParams }: PageProps<"/purchase/pr/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const tab = typeof sp.tab === "string" ? sp.tab : "lines";
  const user = await requirePermission("procurement");
  const supabase = await createClient();
  const { data: pr } = await supabase
    .from("purchase_requisitions")
    .select("id, pr_no, status, project:projects(id, project_code, site_address, customer:customers(name))")
    .eq("id", id)
    .maybeSingle();
  if (!pr) notFound();
  const [{ data: lines }, { data: rfq }, { data: vendors }, { data: items }] = await Promise.all([
    supabase.from("pr_lines").select("id, item_id, bom_qty, leftover_qty, quantity, over_bom_approved_by, item:items(name, unit, gst_rate, standard_rate, category)").eq("pr_id", id),
    supabase.from("rfqs").select("id, rfq_quotes(*)").eq("pr_id", id).maybeSingle(),
    supabase.from("vendors").select("id, name, categories, is_almm_dcr").eq("is_active", true).eq("is_deleted", false).order("name"),
    supabase.from("items").select("id, name").eq("is_active", true).order("name"),
  ]);
  const L = ((lines ?? []) as unknown as Line[]).sort((a, b) => a.item.category.localeCompare(b.item.category));
  const { data: poLinks } = await supabase.from("po_lines").select("pr_line_id, po:purchase_orders(id, po_no, status)").in("pr_line_id", L.map((l) => l.id));
  const poByLine = new Map((poLinks ?? []).map((p) => [p.pr_line_id, p.po as unknown as { id: string; po_no: string; status: string }]));
  const quotes = (rfq?.rfq_quotes ?? []) as Quote[];
  const vendorIds = [...new Set(quotes.map((q) => q.vendor_id))];
  const vname = (vid: string) => (vendors ?? []).find((v) => v.id === vid)?.name ?? "Vendor";
  const project = pr.project as unknown as { id: string; project_code: string; site_address: string; customer: { name: string } };
  const editable = ["draft", "submitted"].includes(pr.status) && can(user, "procurement", "create");
  const st = pill(PR_STATUS, pr.status);

  return (
    <>
      <Link href="/purchase" className="mb-3 inline-flex items-center gap-1 text-[12px] text-subtle hover:text-primary">
        <ArrowLeft size={14} /> Purchase
      </Link>
      {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}
      <div className="card mb-5 flex flex-wrap items-center gap-3 p-5">
        <Mono className="text-[18px] font-semibold">{pr.pr_no}</Mono>
        <StatusPill tone={st.tone}>{st.label}</StatusPill>
        <span className="text-[13px] text-subtle">
          <Link href={`/projects/${project.id}?tab=materials`} className="text-primary hover:underline"><Mono>{project.project_code}</Mono></Link> · {project.customer?.name} · ship to {project.site_address}
        </span>
      </div>
      <Tabs tabs={[{ key: "lines", label: "Lines" }, { key: "rfq", label: `RFQ & comparison (${vendorIds.length} vendors)` }]} />

      {tab === "lines" && (
        <form action={savePrLines} className="space-y-4">
          <input type="hidden" name="pr_id" value={id} />
          <Table head={["Item", "BOM qty", "Leftover moved in", "Qty to buy", "PO"]} minWidth={720}>
            {L.map((l) => {
              const po = poByLine.get(l.id);
              return (
                <tr key={l.id}>
                  <Td>{l.item.name}</Td>
                  <Td right>{formatNumber(l.bom_qty)} {l.item.unit}</Td>
                  <Td right>{formatNumber(l.leftover_qty)}</Td>
                  <Td right>
                    {editable ? <input name={`qty_${l.id}`} defaultValue={l.quantity} className="input h-8 w-24 py-0 text-right tabular" /> : formatNumber(l.quantity)}
                  </Td>
                  <Td>{po ? <Link href={`/purchase/po/${po.id}`} className="text-primary hover:underline"><Mono>{po.po_no}</Mono></Link> : "—"}</Td>
                </tr>
              );
            })}
          </Table>
          {editable && (
            <div className="flex flex-wrap items-center gap-3">
              <SubmitButton variant="secondary" name="intent" value="save">Save quantities</SubmitButton>
              {pr.status === "draft" && <SubmitButton name="intent" value="submit">Submit requisition</SubmitButton>}
              {(user.isAdmin || can(user, "projects", "edit")) && (
                <label className="flex items-center gap-1 text-[12px] text-subtle">
                  <input type="checkbox" name="approve_over" /> I approve quantities more than 5% above BOM (project manager)
                </label>
              )}
            </div>
          )}
        </form>
      )}
      {tab === "lines" && editable && (
        <form action={addPrLine} className="mt-4 flex flex-wrap gap-2">
          <input type="hidden" name="pr_id" value={id} />
          <select name="item_id" className="input h-8 w-64 py-0" required>
            <option value="">Add an item not in BOM…</option>
            {(items ?? []).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
          <input name="quantity" placeholder="Qty" className="input h-8 w-24 py-0" required />
          <SubmitButton variant="secondary">Add line</SubmitButton>
        </form>
      )}

      {tab === "rfq" && (
        <div className="space-y-5">
          {vendorIds.length > 0 && (
            <form action={createPurchaseOrders}>
              <input type="hidden" name="pr_id" value={id} />
              <div className="card overflow-x-auto">
                <table className="w-full text-[13px]" style={{ minWidth: 300 + vendorIds.length * 200 }}>
                  <thead className="border-b border-line bg-muted/60 text-[11px] uppercase text-subtle">
                    <tr>
                      <th className="px-4 py-2 text-left">Item</th>
                      <th className="px-4 py-2 text-right">Qty</th>
                      {vendorIds.map((v) => <th key={v} className="px-4 py-2 text-left">{vname(v)}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {L.map((l) => {
                      const qs = quotes.filter((q) => q.pr_line_id === l.id);
                      const best = qs.length ? Math.min(...qs.map((q) => Number(q.landed_cost))) : null;
                      const ordered = poByLine.get(l.id);
                      return (
                        <tr key={l.id}>
                          <td className="px-4 py-2">{l.item.name}{ordered && <div className="text-[11px] text-cta">On {ordered.po_no}</div>}</td>
                          <td className="tabular px-4 py-2 text-right">{formatNumber(l.quantity)}</td>
                          {vendorIds.map((v) => {
                            const q = qs.find((x) => x.vendor_id === v);
                            if (!q) return <td key={v} className="px-4 py-2 text-subtle">—</td>;
                            const lowest = Number(q.landed_cost) === best;
                            return (
                              <td key={v} className={clsx("px-4 py-2", lowest && "bg-solar/10")}>
                                <label className="flex items-start gap-2">
                                  {!ordered && <input type="radio" name={`pick_${l.id}`} value={q.id} defaultChecked={lowest} className="mt-1" />}
                                  <span>
                                    <span className="tabular font-semibold">{formatINR(q.rate)}</span>
                                    <span className="text-[11px] text-subtle"> + {formatNumber(q.gst_rate)}% GST{Number(q.freight) ? ` + ₹${q.freight} freight` : ""}</span>
                                    <div className={clsx("text-[11px]", lowest ? "font-semibold text-cta" : "text-subtle")}>
                                      Landed {formatINR(q.landed_cost)}{lowest ? " · lowest" : ""}{q.delivery_days ? ` · ${q.delivery_days} days` : ""}
                                    </div>
                                  </span>
                                </label>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {can(user, "procurement", "create") && (
                <div className="mt-3">
                  <SubmitButton size="md">Create PO(s) from selected rates</SubmitButton>
                  <span className="ml-3 text-[12px] text-subtle">Lowest landed cost per line is pre-selected. One PO per vendor.</span>
                </div>
              )}
            </form>
          )}

          {can(user, "procurement", "create") && (
            <Section title="Add a vendor's quote">
              <form action={saveVendorQuote} className="space-y-3">
                <input type="hidden" name="pr_id" value={id} />
                <div className="flex flex-wrap gap-3">
                  <select name="vendor_id" className="input w-72" required>
                    <option value="">Vendor</option>
                    {(vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}{v.is_almm_dcr ? " · ALMM/DCR" : ""}</option>)}
                  </select>
                  <input name="delivery_days" placeholder="Delivery (days)" className="input w-36" />
                </div>
                <Table head={["Item", "Qty", "Rate ₹ (per unit)", "GST %", "Freight ₹ (per unit)"]} minWidth={640}>
                  {L.filter((l) => !poByLine.get(l.id)).map((l) => (
                    <tr key={l.id}>
                      <Td>{l.item.name}</Td>
                      <Td right>{formatNumber(l.quantity)} {l.item.unit}</Td>
                      <Td><input name={`rate_${l.id}`} placeholder={String(l.item.standard_rate)} className="input h-8 w-28 py-0 text-right tabular" /></Td>
                      <Td><input name={`gst_${l.id}`} defaultValue={l.item.gst_rate} className="input h-8 w-20 py-0 text-right tabular" /></Td>
                      <Td><input name={`freight_${l.id}`} className="input h-8 w-24 py-0 text-right tabular" /></Td>
                    </tr>
                  ))}
                </Table>
                <SubmitButton>Save vendor quote</SubmitButton>
                <p className="text-[12px] text-subtle">Leave a rate empty if this vendor did not quote that item.</p>
              </form>
            </Section>
          )}
          {[...poByLine.values()].length > 0 && (
            <Section title="Purchase orders from this requisition">
              <ul className="space-y-1 text-[13px]">
                {[...new Map([...poByLine.values()].map((p) => [p.id, p])).values()].map((p) => (
                  <li key={p.id}><Link href={`/purchase/po/${p.id}`} className="text-primary hover:underline"><Mono>{p.po_no}</Mono></Link> <StatusPill tone={pill(PO_STATUS, p.status).tone}>{pill(PO_STATUS, p.status).label}</StatusPill></li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      )}
    </>
  );
}

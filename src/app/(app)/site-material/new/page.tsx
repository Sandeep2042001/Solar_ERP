import type { Metadata } from "next";
import Link from "next/link";
import { Mono, PageHeader } from "@/components/ui";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { GrnForm, type GrnLine } from "./grn-form";

export const metadata: Metadata = { title: "Record GRN" };

export default async function NewGrnPage({ searchParams }: PageProps<"/site-material/new">) {
  await requirePermission("grn", "create");
  const sp = await searchParams;
  const supabase = await createClient();
  const poId = typeof sp.po === "string" ? sp.po : null;
  const projectId = typeof sp.project === "string" ? sp.project : null;

  if (!poId) {
    let q = supabase
      .from("purchase_orders")
      .select("id, po_no, delivery_date, vendor:vendors(name), project:projects(id, project_code, customer:customers(name))")
      .in("status", ["approved", "sent", "partially_received"])
      .order("delivery_date");
    if (projectId) q = q.eq("project_id", projectId);
    const { data } = await q;
    type R = { id: string; po_no: string; delivery_date: string | null; vendor: { name: string }; project: { project_code: string; customer: { name: string } } };
    const rows = (data ?? []) as unknown as R[];
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title="Record GRN at site" subtitle="Choose the purchase order whose material has reached the site." />
        <ul className="card divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/site-material/new?po=${r.id}`} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 hover:bg-muted/50">
                <span>
                  <Mono className="text-primary">{r.po_no}</Mono> · {r.vendor?.name}
                  <div className="text-[12px] text-subtle">
                    {r.project?.project_code} · {r.project?.customer?.name}
                  </div>
                </span>
                <span className="text-[12px] text-subtle">Due {formatDate(r.delivery_date)}</span>
              </Link>
            </li>
          ))}
          {!rows.length && <li className="px-5 py-6 text-center text-subtle">No approved or sent POs waiting for delivery.</li>}
        </ul>
      </div>
    );
  }

  const { data: po } = await supabase
    .from("purchase_orders")
    .select("id, po_no, status, vendor:vendors(name), project:projects(id, project_code, customer:customers(name)), po_lines(id, quantity, item:items(name, unit, is_serialised), grn_lines(quantity))")
    .eq("id", poId)
    .single();
  type PL = { id: string; quantity: number; item: { name: string; unit: string; is_serialised: boolean }; grn_lines: { quantity: number }[] };
  const lines: GrnLine[] = ((po?.po_lines ?? []) as unknown as PL[]).map((l) => ({
    id: l.id,
    name: l.item.name,
    unit: l.item.unit,
    serialised: l.item.is_serialised,
    pending: Number(l.quantity) - l.grn_lines.reduce((s, g) => s + Number(g.quantity), 0),
  }));
  const project = po?.project as unknown as { id: string; project_code: string; customer: { name: string } };
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={`GRN · ${po?.po_no}`}
        subtitle={`${(po?.vendor as unknown as { name: string })?.name} → ${project?.project_code} · ${project?.customer?.name}`}
      />
      <GrnForm poId={poId} projectId={project?.id} lines={lines} />
    </div>
  );
}

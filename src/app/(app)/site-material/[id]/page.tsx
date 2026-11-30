import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Mono, StatusPill } from "@/components/ui";
import { ConfirmSubmit } from "@/components/ui/extra";
import { Alert, KV, Section, Table, Td } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { signedUrls } from "@/lib/files";
import { formatDate, formatNumber } from "@/lib/format";
import { reverseGrn } from "../actions";

export const metadata: Metadata = { title: "GRN" };

export default async function GrnPage({ params, searchParams }: PageProps<"/site-material/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requirePermission("grn");
  const supabase = await createClient();
  const { data: g } = await supabase
    .from("grns")
    .select("*, po:purchase_orders(id, po_no, vendor:vendors(name)), project:projects(id, project_code, customer:customers(name)), receiver:profiles!grns_received_by_fkey(full_name), grn_lines(id, quantity, item:items(name, unit), serial_numbers(serial))")
    .eq("id", id)
    .maybeSingle();
  if (!g) notFound();
  const { data: rev } = await supabase.from("grns").select("id, grn_no").eq("reverses_grn_id", id).maybeSingle();
  const urls = await signedUrls([g.challan_photo_path]);
  type L = { id: string; quantity: number; item: { name: string; unit: string }; serial_numbers: { serial: string }[] };
  const po = g.po as { id: string; po_no: string; vendor: { name: string } };
  const project = g.project as { id: string; project_code: string; customer: { name: string } };

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/site-material" className="mb-3 inline-flex items-center gap-1 text-[12px] text-subtle hover:text-primary">
        <ArrowLeft size={14} /> Site material
      </Link>
      {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}
      <div className="card mb-5 flex flex-wrap items-center gap-3 p-5">
        <Mono className="text-[18px] font-semibold">{g.grn_no}</Mono>
        {g.is_reversal ? <StatusPill tone="red">Reversal</StatusPill> : rev ? <StatusPill tone="gray">Reversed by {rev.grn_no}</StatusPill> : <StatusPill tone="green">Received</StatusPill>}
      </div>
      <div className="grid gap-5 md:grid-cols-3">
        <Section title="Details" className="md:col-span-2">
          <KV items={[
            ["PO", <Link key="p" href={`/purchase/po/${po.id}`} className="text-primary hover:underline"><Mono>{po.po_no}</Mono></Link>],
            ["Vendor", po.vendor?.name],
            ["Project", <Link key="j" href={`/projects/${project.id}?tab=materials`} className="text-primary hover:underline"><Mono>{project.project_code}</Mono></Link>],
            ["Customer", project.customer?.name],
            ["Received on", formatDate(g.received_date)],
            ["Received by", (g.receiver as { full_name: string } | null)?.full_name],
            ["Challan / invoice", `${g.challan_no ?? "—"} ${g.challan_date ? `· ${formatDate(g.challan_date)}` : ""}`],
            ["Reversal reason", g.reversal_reason ?? "—"],
          ]} />
        </Section>
        <Section title="Challan photo">
          {g.challan_photo_path && urls[g.challan_photo_path] ? (
            <a href={urls[g.challan_photo_path]} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={urls[g.challan_photo_path]} alt="Challan" className="w-full rounded" />
            </a>
          ) : (
            <p className="text-[13px] text-subtle">No photo.</p>
          )}
        </Section>
      </div>
      <div className="mt-5">
        <Table head={["Item", "Quantity", "Serial numbers"]} minWidth={600}>
          {((g.grn_lines ?? []) as L[]).map((l) => (
            <tr key={l.id}>
              <Td>{l.item.name}</Td>
              <Td right className={Number(l.quantity) < 0 ? "text-danger" : ""}>{formatNumber(l.quantity)} {l.item.unit}</Td>
              <Td className="font-mono text-[12px]">{l.serial_numbers.map((s) => s.serial).join(", ") || "—"}</Td>
            </tr>
          ))}
        </Table>
      </div>
      {user.isAdmin && !g.is_reversal && !rev && (
        <Section title="Correct a mistake" className="mt-5">
          <p className="mb-2 text-[12px] text-subtle">GRNs are never deleted. A reversal entry cancels this one (its serial numbers are released). Then record a fresh GRN.</p>
          <form action={reverseGrn} className="flex flex-wrap gap-2">
            <input type="hidden" name="grn_id" value={id} />
            <input name="reason" placeholder="Reason" className="input h-8 w-64 py-0" required />
            <ConfirmSubmit message="Reverse this GRN?" variant="danger">Reverse GRN (Owner)</ConfirmSubmit>
          </form>
        </Section>
      )}
    </div>
  );
}

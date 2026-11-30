import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink, Mono, PageHeader, StatusPill } from "@/components/ui";
import { EmptyRow, Section, Table, Td } from "@/components/ui/table";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Site material" };

export default async function SiteMaterialPage({ searchParams }: PageProps<"/site-material">) {
  const user = await requirePermission("grn");
  const sp = await searchParams;
  const serial = typeof sp.serial === "string" ? sp.serial.trim().toUpperCase() : "";
  const supabase = await createClient();
  const [{ data: grns }, serialRes] = await Promise.all([
    supabase
      .from("grns")
      .select("id, grn_no, received_date, is_reversal, challan_no, po:purchase_orders(po_no, vendor:vendors(name)), project:projects(project_code, customer:customers(name))")
      .order("created_at", { ascending: false })
      .limit(200),
    serial
      ? supabase
          .from("serial_numbers")
          .select("serial, item:items(name), project:projects(id, project_code), customer:customers(name, mobile), grn_line:grn_lines(grn:grns(id, grn_no, received_date))")
          .ilike("serial", `%${serial}%`)
          .limit(50)
      : Promise.resolve({ data: null }),
  ]);
  type G = { id: string; grn_no: string; received_date: string; is_reversal: boolean; challan_no: string | null; po: { po_no: string; vendor: { name: string } }; project: { project_code: string; customer: { name: string } } };
  type S = { serial: string; item: { name: string }; project: { id: string; project_code: string }; customer: { name: string; mobile: string } | null; grn_line: { grn: { id: string; grn_no: string; received_date: string } } };

  return (
    <>
      <PageHeader
        title="Site material"
        subtitle="Goods received at the customer's site (GRN) with serial numbers. No warehouse."
        actions={can(user, "grn", "create") && <ButtonLink href="/site-material/new" size="sm">Record GRN</ButtonLink>}
      />
      <Section title="Serial number search" className="mb-5">
        <form action="/site-material" className="flex gap-2">
          <input name="serial" defaultValue={serial} placeholder="Panel / inverter serial" className="input max-w-sm font-mono" />
          <button className="h-9 rounded-md bg-primary px-3 text-[12px] font-medium text-white">Search</button>
        </form>
        {serial && (
          <ul className="mt-3 divide-y divide-line text-[13px]">
            {((serialRes.data ?? []) as unknown as S[]).map((s) => (
              <li key={s.serial} className="flex flex-wrap items-center gap-3 py-2">
                <Mono>{s.serial}</Mono>
                <span>{s.item?.name}</span>
                <Link href={`/projects/${s.project?.id}`} className="text-primary hover:underline"><Mono>{s.project?.project_code}</Mono></Link>
                <span>{s.customer?.name}</span>
                <Link href={`/site-material/${s.grn_line?.grn?.id}`} className="text-subtle hover:underline">{s.grn_line?.grn?.grn_no} · {formatDate(s.grn_line?.grn?.received_date)}</Link>
              </li>
            ))}
            {!(serialRes.data ?? []).length && <li className="py-2 text-subtle">No match.</li>}
          </ul>
        )}
      </Section>
      <Table head={["GRN", "Date", "PO", "Vendor", "Project", "Customer", "Challan", ""]} minWidth={900}>
        {(grns ?? []).length === 0 && <EmptyRow cols={8} />}
        {((grns ?? []) as unknown as G[]).map((g) => (
          <tr key={g.id} className="hover:bg-muted/40">
            <Td><Link href={`/site-material/${g.id}`} className="text-primary hover:underline"><Mono>{g.grn_no}</Mono></Link></Td>
            <Td className="tabular">{formatDate(g.received_date)}</Td>
            <Td><Mono>{g.po?.po_no}</Mono></Td>
            <Td>{g.po?.vendor?.name}</Td>
            <Td><Mono>{g.project?.project_code}</Mono></Td>
            <Td>{g.project?.customer?.name}</Td>
            <Td>{g.challan_no ?? "—"}</Td>
            <Td>{g.is_reversal && <StatusPill tone="red">Reversal</StatusPill>}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}

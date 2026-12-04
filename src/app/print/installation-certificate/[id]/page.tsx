import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatNumber } from "@/lib/format";
import { SYSTEM_TYPE } from "@/lib/status";
import { DocHeader } from "../../doc-header";

export const metadata: Metadata = { title: "Installation certificate" };

export default async function InstallationCertificate({ params }: PageProps<"/print/installation-certificate/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: p } = await supabase
    .from("projects")
    .select("project_code, kwp, system_type, site_address, commissioning_date, customer:customers(name, mobile, consumer_number), subsidy:subsidies(consumer_number, net_meter_number, application_no)")
    .eq("id", id)
    .maybeSingle();
  if (!p) notFound();
  const { data: items } = await supabase.from("warranty_v").select("item, make, serial, category").eq("project_id", id).order("category");
  const c = p.customer as unknown as { name: string; mobile: string; consumer_number: string | null };
  const s = (Array.isArray(p.subsidy) ? p.subsidy[0] : p.subsidy) as { consumer_number: string | null; net_meter_number: string | null; application_no: string | null } | null;
  return (
    <>
      <DocHeader title="Installation certificate" number={p.project_code} date={`Commissioned: ${formatDate(p.commissioning_date)}`} />
      <p className="mb-5 text-[13px] leading-relaxed">
        This is to certify that a <b>{formatNumber(p.kwp)} kWp {SYSTEM_TYPE[p.system_type] ?? ""} rooftop solar power system</b> has been
        installed, tested and commissioned by us for <b>{c?.name}</b> at <b>{p.site_address}</b>
        {p.commissioning_date ? <> on <b>{formatDate(p.commissioning_date)}</b></> : null}, as per the applicable DISCOM and MNRE guidelines.
      </p>
      <table className="mb-5 w-full text-[12px]">
        <tbody>
          <tr><td className="w-48 py-1 text-subtle">Consumer number</td><td>{s?.consumer_number ?? c?.consumer_number ?? "—"}</td></tr>
          <tr><td className="py-1 text-subtle">Portal application no.</td><td>{s?.application_no ?? "—"}</td></tr>
          <tr><td className="py-1 text-subtle">Net meter number</td><td>{s?.net_meter_number ?? "—"}</td></tr>
          <tr><td className="py-1 text-subtle">Customer mobile</td><td>{c?.mobile}</td></tr>
        </tbody>
      </table>
      <div className="mb-1 text-[10px] font-semibold uppercase text-subtle">Equipment installed</div>
      <table className="mb-6 w-full border-collapse text-[11px]">
        <thead><tr className="bg-navy text-white"><th className="p-1.5 text-left">Item</th><th className="p-1.5 text-left">Make</th><th className="p-1.5 text-left">Serial number</th></tr></thead>
        <tbody>
          {(items ?? []).map((i) => <tr key={i.serial} className="border-b border-line"><td className="p-1.5">{i.item}</td><td className="p-1.5">{i.make}</td><td className="p-1.5 font-mono">{i.serial}</td></tr>)}
          {!items?.length && <tr><td colSpan={3} className="p-2 text-subtle">No serial numbers recorded.</td></tr>}
        </tbody>
      </table>
      <div className="mt-16 flex justify-between text-[11px]">
        <div className="border-t border-ink pt-1">Customer signature</div>
        <div className="border-t border-ink pt-1">Authorised signatory · Padmanaabh Solar Solutions</div>
      </div>
    </>
  );
}

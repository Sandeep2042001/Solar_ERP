import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatNumber } from "@/lib/format";
import { DocHeader } from "../../doc-header";

export const metadata: Metadata = { title: "Warranty certificate" };

export default async function WarrantyCertificate({ params }: PageProps<"/print/warranty-certificate/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: p }, { data: items }, { data: terms }] = await Promise.all([
    supabase.from("projects").select("project_code, kwp, site_address, commissioning_date, customer:customers(name, mobile)").eq("id", id).maybeSingle(),
    supabase.from("warranty_v").select("item, make, serial, product_warranty_until, performance_warranty_until").eq("project_id", id).order("item"),
    supabase.from("app_settings").select("value").eq("key", "warranty_terms").maybeSingle(),
  ]);
  if (!p) notFound();
  const c = p.customer as unknown as { name: string; mobile: string };
  return (
    <>
      <DocHeader title="Warranty certificate" number={p.project_code} date={`Valid from: ${formatDate(p.commissioning_date)}`} />
      <p className="mb-5 text-[13px]">
        Issued to <b>{c?.name}</b> ({c?.mobile}) for the <b>{formatNumber(p.kwp)} kWp</b> rooftop solar system installed at {p.site_address}.
      </p>
      <table className="mb-5 w-full border-collapse text-[11px]">
        <thead><tr className="bg-navy text-white"><th className="p-1.5 text-left">Item</th><th className="p-1.5 text-left">Make</th><th className="p-1.5 text-left">Serial</th><th className="p-1.5 text-left">Product warranty till</th><th className="p-1.5 text-left">Performance till</th></tr></thead>
        <tbody>
          {(items ?? []).map((i) => (
            <tr key={i.serial} className="border-b border-line">
              <td className="p-1.5">{i.item}</td><td className="p-1.5">{i.make}</td><td className="p-1.5 font-mono">{i.serial}</td>
              <td className="p-1.5">{formatDate(i.product_warranty_until)}</td><td className="p-1.5">{i.performance_warranty_until && i.performance_warranty_until !== i.product_warranty_until ? formatDate(i.performance_warranty_until) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mb-1 text-[10px] font-semibold uppercase text-subtle">Warranty terms</div>
      <p className="whitespace-pre-wrap text-[11px]">{String(terms?.value ?? "")}</p>
      <div className="mt-16 text-right text-[11px]"><span className="border-t border-ink pt-1">Authorised signatory · Padmanaabh Solar Solutions</span></div>
    </>
  );
}

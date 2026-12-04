import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { InstalmentInput } from "@/lib/quote-calc";
import { loadQuoteContext } from "../../data";
import { QuoteBuilder } from "../../builder";

export const metadata: Metadata = { title: "Edit quotation" };

export default async function EditQuotationPage({ params }: PageProps<"/quotations/[id]/edit">) {
  const { id } = await params;
  await requirePermission("quotation", "edit");
  const supabase = await createClient();
  const { data: q } = await supabase
    .from("quotations")
    .select("*, quote_lines(*), quote_instalments(*)")
    .eq("id", id)
    .maybeSingle();
  if (!q) notFound();
  if (q.status !== "draft") redirect(`/quotations/${id}`);
  const ctx = await loadQuoteContext(q.lead_id);
  if (!ctx) notFound();
  type L = { item_id: string | null; description: string; make: string | null; quantity: number; unit: string; rate: number; gst_rate: number; sort_order: number };
  type I = InstalmentInput & { sort_order: number };
  return (
    <>
      <PageHeader title={`Edit ${q.quote_no}-R${q.version}`} subtitle={ctx.lead.customer_name} />
      <QuoteBuilder
        ctx={ctx}
        initial={{
          id,
          quoteLabel: `${q.quote_no}-R${q.version}`,
          kwp: Number(q.kwp),
          systemType: q.system_type,
          validUntil: q.valid_until,
          siteAddress: q.site_address ?? "",
          packagePricing: q.package_pricing,
          format: q.format,
          discountType: q.discount_type ?? "amount",
          discountValue: Number(q.discount_value),
          lines: (q.quote_lines as L[])
            .sort((a, b) => a.sort_order - b.sort_order)
            .map((l) => ({ item_id: l.item_id, description: l.description, make: l.make, quantity: Number(l.quantity), unit: l.unit, rate: Number(l.rate), gst_rate: Number(l.gst_rate) })),
          instalments: (q.quote_instalments as I[])
            .sort((a, b) => a.sort_order - b.sort_order)
            .map((r) => ({ name: r.name, payer: r.payer, mode: r.mode, value: Number(r.value), trigger: r.trigger, milestone_code: r.milestone_code, fixed_date: r.fixed_date })),
          terms: q.terms ?? "",
          warranty: q.warranty_summary ?? "",
        }}
      />
    </>
  );
}

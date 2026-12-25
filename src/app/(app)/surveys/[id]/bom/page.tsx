import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { Alert } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { BomEditor, type BomItem, type BomTemplate } from "./bom-editor";

export const metadata: Metadata = { title: "Design & BOM" };

export default async function BomPage({ params, searchParams }: PageProps<"/surveys/[id]/bom">) {
  const { id } = await params;
  const fromSurvey = (await searchParams).from === "survey";
  await requirePermission("survey", "edit");
  const supabase = await createClient();
  const { data: s } = await supabase.from("surveys").select("id, lead_id, recommended_kwp, lead:leads(customer_name)").eq("id", id).maybeSingle();
  if (!s) notFound();

  const [{ data: items }, { data: templates }, { data: bom }] = await Promise.all([
    supabase.from("items").select("id, code, name, make, unit, category, is_dcr").eq("is_active", true).eq("is_deleted", false).order("category").order("name"),
    supabase
      .from("bom_templates")
      .select("id, name, system_type, kwp, is_dcr, bom_template_lines(item_id, quantity, scales_with_kw, sort_order)")
      .eq("is_active", true)
      .order("kwp"),
    supabase
      .from("boms")
      .select("id, system_type, kwp, is_dcr, template_id, bom_lines(item_id, quantity, unit, sort_order)")
      .eq("lead_id", s.lead_id)
      .eq("is_deleted", false)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const lead = s.lead as unknown as { customer_name: string };
  return (
    <div className="mx-auto max-w-5xl">
      <Link href={`/surveys/${id}`} className="mb-3 inline-flex items-center gap-1 text-[12px] text-subtle hover:text-primary">
        <ArrowLeft size={14} /> Survey
      </Link>
      <PageHeader
        title={`Design & BOM · ${lead.customer_name}`}
        subtitle="Pick a template by system type and size, then edit the lines. The approved BOM feeds the quotation, purchase and project costing."
      />
      {fromSurvey && <Alert tone="green">Survey completed. Now pick the template and save the BOM. Use &quot;Save &amp; create quotation&quot; to open the quotation with these items already filled.</Alert>}
      <BomEditor
        leadId={s.lead_id}
        surveyId={id}
        recommendedKwp={s.recommended_kwp}
        items={(items ?? []) as BomItem[]}
        templates={(templates ?? []) as unknown as BomTemplate[]}
        existing={
          bom
            ? {
                id: bom.id,
                system_type: bom.system_type,
                kwp: Number(bom.kwp),
                is_dcr: bom.is_dcr,
                template_id: bom.template_id,
                lines: (bom.bom_lines as { item_id: string; quantity: number; unit: string; sort_order: number }[])
                  .sort((a, b) => a.sort_order - b.sort_order)
                  .map((l) => ({ item_id: l.item_id, quantity: Number(l.quantity), unit: l.unit })),
              }
            : null
        }
      />
    </div>
  );
}

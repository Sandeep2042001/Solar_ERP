import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getSettings } from "@/lib/masters";
import type { Slab, StateRule } from "@/lib/quote-calc";

export type QuoteContext = {
  lead: {
    id: string;
    customer_name: string;
    address: string | null;
    city: string | null;
    pin: string | null;
    state_code: string;
    segment: string;
    assigned_to: string;
    sanctioned_load_kw: number | null;
  };
  bom: { id: string; kwp: number; system_type: string; is_dcr: boolean } | null;
  bomLines: { item_id: string; description: string; make: string | null; quantity: number; unit: string; rate: number; gst_rate: number }[];
  /** Where bomLines came from: the saved BOM, or (no BOM yet) the closest BOM template. */
  fallbackKwp: number | null;
  bomSource: { kind: "bom" } | { kind: "template"; name: string; kwp: number } | null;
  items: { id: string; name: string; make: string | null; unit: string; standard_rate: number; gst_rate: number }[];
  slabs: Slab[];
  stateRule: StateRule;
  companyState: string;
  settings: Record<string, number>;
  terms: string;
  templates: { id: string; name: string; lines: unknown }[];
};

export async function loadQuoteContext(leadId: string): Promise<QuoteContext | null> {
  const supabase = await createClient();
  const { data: lead } = await supabase
    .from("leads")
    .select("id, customer_name, address, city, pin, state_code, segment, assigned_to, sanctioned_load_kw")
    .eq("id", leadId)
    .maybeSingle();
  if (!lead) return null;
  const [{ data: bom }, { data: items }, { data: slabs }, { data: rule }, { data: company }, settings, { data: terms }, { data: templates }] =
    await Promise.all([
      supabase
        .from("boms")
        .select("id, kwp, system_type, is_dcr, bom_lines(item_id, quantity, unit, sort_order)")
        .eq("lead_id", leadId)
        .eq("is_deleted", false)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase.from("items").select("id, name, make, unit, standard_rate, gst_rate").eq("is_active", true).eq("is_deleted", false).order("name"),
      supabase.from("central_subsidy_slabs").select("from_kw, to_kw, rate_per_kw, max_amount").eq("is_active", true).eq("segment", "residential"),
      supabase.from("state_subsidy_rules").select("rate_per_kw, max_amount").eq("is_active", true).eq("state_code", lead.state_code).eq("segment", "residential").maybeSingle(),
      supabase.from("company_profile").select("state_code").eq("id", 1).single(),
      getSettings(),
      supabase.from("terms_templates").select("body").eq("kind", "quotation").eq("is_default", true).maybeSingle(),
      supabase.from("instalment_templates").select("id, name, lines").eq("is_active", true),
    ]);
  const itemMap = new Map((items ?? []).map((i) => [i.id, i]));
  type Raw = { item_id: string; quantity: number; unit: string; sort_order: number };
  let rawLines: Raw[] = (bom?.bom_lines ?? []) as Raw[];
  let bomSource: QuoteContext["bomSource"] = rawLines.length ? { kind: "bom" } : null;
  let fallbackKwp: number | null = null;

  // No BOM saved yet: start from the closest BOM template so items never have to be typed twice.
  if (!rawLines.length) {
    const [{ data: survey }, { data: tpls }] = await Promise.all([
      supabase.from("surveys").select("recommended_kwp").eq("lead_id", leadId).neq("status", "cancelled").order("created_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("bom_templates").select("name, system_type, kwp, bom_template_lines(item_id, quantity, scales_with_kw, sort_order)").eq("is_active", true),
    ]);
    const size = Number(survey?.recommended_kwp ?? 0) > 0 ? Number(survey!.recommended_kwp) : Number(bom?.kwp ?? 3);
    const t = (tpls ?? [])
      .filter((x) => x.system_type === (bom?.system_type ?? "on_grid"))
      .sort((a, b) => Math.abs(Number(a.kwp) - size) - Math.abs(Number(b.kwp) - size))[0];
    if (t) {
      const factor = size / Number(t.kwp);
      type TL = { item_id: string; quantity: number; scales_with_kw: boolean; sort_order: number };
      rawLines = (t.bom_template_lines as TL[]).map((l) => {
        const it = itemMap.get(l.item_id);
        const q = l.scales_with_kw ? Number(l.quantity) * factor : Number(l.quantity);
        const whole = it && ["Nos", "Set", "Pair", "Trip"].includes(it.unit);
        return { item_id: l.item_id, quantity: whole ? Math.ceil(q - 1e-9) : Math.round(q * 100) / 100, unit: it?.unit ?? "Nos", sort_order: l.sort_order };
      });
      bomSource = { kind: "template", name: t.name, kwp: size };
      fallbackKwp = size;
    }
  }

  const bomLines = rawLines
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((l) => {
      const it = itemMap.get(l.item_id);
      return {
        item_id: l.item_id,
        description: it?.name ?? "Item",
        make: it?.make && it.make !== "-" ? it.make : null,
        quantity: Number(l.quantity),
        unit: l.unit,
        rate: Number(it?.standard_rate ?? 0),
        gst_rate: Number(it?.gst_rate ?? 0),
      };
    });
  return {
    lead,
    bom: bom ? { id: bom.id, kwp: Number(bom.kwp), system_type: bom.system_type, is_dcr: bom.is_dcr } : null,
    bomLines,
    bomSource,
    fallbackKwp,
    items: (items ?? []).map((i) => ({ ...i, standard_rate: Number(i.standard_rate), gst_rate: Number(i.gst_rate) })),
    slabs: (slabs ?? []) as Slab[],
    stateRule: (rule ?? null) as StateRule,
    companyState: company?.state_code ?? "08",
    settings,
    terms: terms?.body ?? "",
    templates: (templates ?? []) as { id: string; name: string; lines: unknown }[],
  };
}

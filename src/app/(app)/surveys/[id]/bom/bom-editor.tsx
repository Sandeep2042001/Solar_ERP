"use client";

import { useActionState, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, Field } from "@/components/ui";
import { saveBom } from "../../actions";

export type BomItem = { id: string; code: string; name: string; make: string | null; unit: string; category: string; is_dcr: boolean };
export type BomTemplate = {
  id: string;
  name: string;
  system_type: string;
  kwp: number;
  is_dcr: boolean;
  bom_template_lines: { item_id: string; quantity: number; scales_with_kw: boolean; sort_order: number }[];
};
type Line = { item_id: string; quantity: number; unit: string };

export function BomEditor({
  leadId,
  surveyId,
  recommendedKwp,
  items,
  templates,
  existing,
}: {
  leadId: string;
  surveyId: string;
  recommendedKwp: number | null;
  items: BomItem[];
  templates: BomTemplate[];
  existing: { id: string; system_type: string; kwp: number; is_dcr: boolean; template_id: string | null; lines: Line[] } | null;
}) {
  const [state, action, pending] = useActionState(saveBom, {});
  const [kwp, setKwp] = useState(existing?.kwp ?? (recommendedKwp ? Number(recommendedKwp) : 3));
  const [systemType, setSystemType] = useState(existing?.system_type ?? "on_grid");
  const [isDcr, setIsDcr] = useState(existing?.is_dcr ?? true);
  const [templateId, setTemplateId] = useState(existing?.template_id ?? "");
  const [lines, setLines] = useState<Line[]>(existing?.lines ?? []);
  const unitOf = (id: string) => items.find((i) => i.id === id)?.unit ?? "Nos";

  function applyTemplate(id: string, size = kwp) {
    setTemplateId(id);
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    setSystemType(t.system_type);
    setIsDcr(t.is_dcr);
    const factor = size / Number(t.kwp);
    setLines(
      [...t.bom_template_lines]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((l) => {
          const q = l.scales_with_kw ? Number(l.quantity) * factor : Number(l.quantity);
          const it = items.find((i) => i.id === l.item_id);
          // Panels and other counted items round up to whole units.
          const whole = it && ["Nos", "Set", "Pair", "Trip"].includes(it.unit);
          return { item_id: l.item_id, quantity: whole ? Math.ceil(q - 1e-9) : Math.round(q * 100) / 100, unit: unitOf(l.item_id) };
        }),
    );
  }

  // Closest template for the chosen size and type.
  const suggested = templates
    .filter((t) => t.system_type === systemType)
    .sort((a, b) => Math.abs(a.kwp - kwp) - Math.abs(b.kwp - kwp))[0];

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="lead_id" value={leadId} />
      <input type="hidden" name="survey_id" value={surveyId} />
      {existing && <input type="hidden" name="bom_id" value={existing.id} />}
      <input type="hidden" name="template_id" value={templateId} />

      <section className="card grid gap-4 p-5 md:grid-cols-4">
        <Field label="System size (kWp)" required hint={recommendedKwp ? `Survey suggests ${recommendedKwp} kWp` : undefined}>
          <input name="kwp" value={kwp} onChange={(e) => setKwp(Number(e.target.value))} inputMode="decimal" className="input tabular" />
        </Field>
        <Field label="System type" required>
          <select name="system_type" value={systemType} onChange={(e) => setSystemType(e.target.value)} className="input">
            <option value="on_grid">On-grid</option>
            <option value="hybrid">Hybrid</option>
            <option value="off_grid">Off-grid</option>
          </select>
        </Field>
        <Field label="Panel type" hint="DCR panels are required for subsidy">
          <label className="flex h-9 items-center gap-2 text-[13px]">
            <input type="checkbox" name="is_dcr" checked={isDcr} onChange={(e) => setIsDcr(e.target.checked)} /> DCR
          </label>
        </Field>
        <Field label="BOM template">
          <select value={templateId} onChange={(e) => applyTemplate(e.target.value)} className="input">
            <option value="">{suggested ? `Suggested: ${suggested.name}` : "Choose template"}</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
        {suggested && !lines.length && (
          <div className="md:col-span-4">
            <Button type="button" size="sm" variant="secondary" onClick={() => applyTemplate(suggested.id)}>
              Load “{suggested.name}” scaled to {kwp} kWp
            </Button>
          </div>
        )}
        {templateId && (
          <div className="md:col-span-4">
            <Button type="button" size="sm" variant="ghost" onClick={() => applyTemplate(templateId)}>
              Re-scale template lines to {kwp} kWp
            </Button>
          </div>
        )}
      </section>

      <section className="card overflow-x-auto">
        <table className="w-full min-w-[640px] text-[13px]">
          <thead className="border-b border-line bg-muted/60 text-[11px] uppercase text-subtle">
            <tr>
              <th className="px-4 py-2 text-left">Item</th>
              <th className="w-32 px-4 py-2 text-right">Quantity</th>
              <th className="w-24 px-4 py-2 text-left">Unit</th>
              <th className="w-12" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {lines.map((l, i) => (
              <tr key={i}>
                <td className="px-4 py-2">
                  <select
                    name="item_id"
                    value={l.item_id}
                    onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, item_id: e.target.value, unit: unitOf(e.target.value) } : x)))}
                    className="input"
                  >
                    <option value="">Select item</option>
                    {items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} {it.make && it.make !== "-" ? `· ${it.make}` : ""}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-2">
                  <input
                    name="quantity"
                    value={l.quantity}
                    onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, quantity: Number(e.target.value) } : x)))}
                    inputMode="decimal"
                    className="input text-right tabular"
                  />
                </td>
                <td className="px-4 py-2">
                  <input name="unit" value={l.unit} readOnly className="input bg-muted" />
                </td>
                <td className="px-2">
                  <button type="button" onClick={() => setLines(lines.filter((_, j) => j !== i))} className="text-subtle hover:text-danger" aria-label="Remove line">
                    <Trash2 size={15} />
                  </button>
                </td>
              </tr>
            ))}
            {!lines.length && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-subtle">
                  Choose a template or add lines.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <div className="border-t border-line p-3">
          <Button type="button" size="sm" variant="ghost" onClick={() => setLines([...lines, { item_id: "", quantity: 1, unit: "Nos" }])}>
            <Plus size={14} /> Add line
          </Button>
        </div>
      </section>

      {!isDcr && <p className="text-[13px] text-warning">Non-DCR panels: this system will not get subsidy.</p>}
      {state.error && <p className="text-[13px] text-danger">{state.error}</p>}
      {state.ok && <p className="text-[13px] text-cta">{state.ok}</p>}
      <div className="flex justify-end gap-2">
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Saving…" : "Save BOM"}
        </Button>
        <Button type="submit" name="then" value="quote" disabled={pending}>
          Save & create quotation
        </Button>
      </div>
    </form>
  );
}

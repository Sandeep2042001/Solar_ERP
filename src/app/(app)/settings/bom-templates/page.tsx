import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/ui/extra";
import { Alert } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { saveBomTemplate } from "../actions";

export const metadata: Metadata = { title: "BOM templates" };

type T = { id: string; name: string; system_type: string; kwp: number; is_dcr: boolean; is_active: boolean; bom_template_lines: { item_id: string; quantity: number; scales_with_kw: boolean; sort_order: number }[] };

export default async function BomTemplatesPage({ searchParams }: PageProps<"/settings/bom-templates">) {
  await requirePermission("settings", "edit");
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: templates }, { data: items }] = await Promise.all([
    supabase.from("bom_templates").select("id, name, system_type, kwp, is_dcr, is_active, bom_template_lines(item_id, quantity, scales_with_kw, sort_order)").order("kwp"),
    supabase.from("items").select("id, name").eq("is_active", true).order("name"),
  ]);
  const blank = { id: "", name: "", system_type: "on_grid", kwp: 3, is_dcr: true, is_active: true, bom_template_lines: [] } as T;
  const list = [...((templates ?? []) as T[]), blank];

  return (
    <>
      <Link href="/settings" className="mb-3 inline-flex items-center gap-1 text-[12px] text-subtle hover:text-primary"><ArrowLeft size={14} /> Settings</Link>
      <PageHeader title="BOM templates" subtitle="Per system type and size. Lines marked “per kW” scale with the system size." />
      {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}
      <div className="space-y-5">
        {list.map((t) => {
          const lines = [...t.bom_template_lines].sort((a, b) => a.sort_order - b.sort_order);
          const rows = [...lines, ...Array.from({ length: 3 }, () => ({ item_id: "", quantity: 0, scales_with_kw: false, sort_order: 999 }))];
          return (
            <form key={t.id || "new"} action={saveBomTemplate} className="card p-5">
              {t.id && <input type="hidden" name="id" value={t.id} />}
              <div className="mb-3 flex flex-wrap items-end gap-3">
                <div><label className="label">{t.id ? "Name" : "New template name"}</label><input name="name" defaultValue={t.name} className="input w-64" required /></div>
                <div><label className="label">Type</label><select name="system_type" defaultValue={t.system_type} className="input"><option value="on_grid">On-grid</option><option value="hybrid">Hybrid</option><option value="off_grid">Off-grid</option></select></div>
                <div><label className="label">kWp</label><input name="kwp" defaultValue={t.kwp} className="input w-20" /></div>
                <label className="flex items-center gap-1 text-[13px]"><input type="checkbox" name="is_dcr" defaultChecked={t.is_dcr} /> DCR</label>
                {t.id && <label className="flex items-center gap-1 text-[13px]"><input type="checkbox" name="is_active" defaultChecked={t.is_active} /> Active</label>}
              </div>
              <table className="w-full text-[13px]">
                <thead className="text-[11px] uppercase text-subtle"><tr><th className="text-left">Item</th><th className="w-28 text-right">Qty</th><th className="w-32">Scales</th></tr></thead>
                <tbody>
                  {rows.map((l, i) => (
                    <tr key={i}>
                      <td className="py-1 pr-2">
                        <select name="item_id" defaultValue={l.item_id} className="input h-8 py-0">
                          <option value="">—</option>
                          {(items ?? []).map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
                        </select>
                      </td>
                      <td className="py-1 pr-2"><input name="quantity" defaultValue={l.quantity || ""} className="input h-8 py-0 text-right tabular" /></td>
                      <td className="py-1"><select name="scales" defaultValue={l.scales_with_kw ? "1" : "0"} className="input h-8 py-0"><option value="0">Fixed</option><option value="1">Per kW</option></select></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-3"><SubmitButton>{t.id ? "Save template" : "Create template"}</SubmitButton></div>
            </form>
          );
        })}
      </div>
    </>
  );
}

import { SubmitButton } from "@/components/ui/extra";
import { EmptyRow, Table, Td } from "@/components/ui/table";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR, todayIST } from "@/lib/format";
import { addCost } from "../actions";

const CATS: Record<string, string> = { labour: "Labour", transport: "Transport", liaisoning: "Liaisoning", other: "Other" };

export async function CostsTab({ projectId, canEdit }: { projectId: string; canEdit: boolean }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("project_costs")
    .select("id, category, amount, cost_date, note, author:profiles!project_costs_created_by_fkey(full_name)")
    .eq("project_id", projectId)
    .eq("is_deleted", false)
    .order("cost_date", { ascending: false });
  const rows = data ?? [];
  const total = rows.reduce((s, r) => s + Number(r.amount), 0);
  return (
    <div className="space-y-4">
      <p className="text-[12px] text-subtle">Material cost comes from GRN quantity × PO rate automatically. Enter labour, transport, liaisoning and other expenses here.</p>
      {canEdit && (
        <form action={addCost} className="card flex flex-wrap items-end gap-2 p-4">
          <input type="hidden" name="project_id" value={projectId} />
          <div>
            <label className="label">Category</label>
            <select name="category" className="input h-8 py-0">
              {Object.entries(CATS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Amount (₹)</label>
            <input name="amount" inputMode="decimal" className="input h-8 w-32 py-0" required />
          </div>
          <div>
            <label className="label">Date</label>
            <input type="date" name="cost_date" defaultValue={todayIST()} className="input h-8 py-0" />
          </div>
          <div className="flex-1">
            <label className="label">Note</label>
            <input name="note" className="input h-8 py-0" />
          </div>
          <SubmitButton>Add cost</SubmitButton>
        </form>
      )}
      <Table head={["Date", "Category", "Note", "By", "Amount"]} minWidth={640}>
        {rows.length === 0 && <EmptyRow cols={5} />}
        {rows.map((r) => (
          <tr key={r.id}>
            <Td className="tabular">{formatDate(r.cost_date)}</Td>
            <Td>{CATS[r.category]}</Td>
            <Td>{r.note}</Td>
            <Td className="text-subtle">{(r.author as unknown as { full_name: string })?.full_name}</Td>
            <Td right>{formatINR(r.amount)}</Td>
          </tr>
        ))}
        {rows.length > 0 && (
          <tr className="font-semibold">
            <Td>Total</Td>
            <Td />
            <Td />
            <Td />
            <Td right>{formatINR(total)}</Td>
          </tr>
        )}
      </Table>
    </div>
  );
}

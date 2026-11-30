import Link from "next/link";
import clsx from "clsx";
import { ButtonLink, Mono, StatusPill } from "@/components/ui";
import { SubmitButton } from "@/components/ui/extra";
import { EmptyRow, Section, Table, Td } from "@/components/ui/table";
import { can, type CurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getSetting } from "@/lib/masters";
import { formatDate, formatINR, formatNumber } from "@/lib/format";
import { pill, PO_STATUS, PR_STATUS } from "@/lib/status";
import { actOnLeftover, addLeftover } from "../actions";

export async function MaterialsTab({ projectId, user }: { projectId: string; user: CurrentUser }) {
  const supabase = await createClient();
  const [{ data: mat }, { data: items }, { data: prs }, { data: pos }, { data: grns }, { data: left }, { data: projects }, variancePct] = await Promise.all([
    supabase.from("project_material_v").select("*").eq("project_id", projectId),
    supabase.from("items").select("id, name, unit"),
    supabase.from("purchase_requisitions").select("id, pr_no, status, created_at").eq("project_id", projectId).order("created_at"),
    supabase.from("purchase_orders").select("id, po_no, status, grand_total, vendor:vendors(name)").eq("project_id", projectId).order("created_at"),
    supabase.from("grns").select("id, grn_no, received_date, is_reversal").eq("project_id", projectId).order("created_at"),
    supabase.from("leftovers").select("id, item_id, quantity, action, debit_note_ref, target:projects!leftovers_target_project_id_fkey(project_code)").eq("project_id", projectId),
    supabase.from("projects").select("id, project_code").neq("id", projectId).in("status", ["not_started", "in_progress"]).limit(100),
    getSetting("material_variance_pct", 5),
  ]);
  const name = (id: string) => (items ?? []).find((i) => i.id === id)?.name ?? "Item";
  const unit = (id: string) => (items ?? []).find((i) => i.id === id)?.unit ?? "";
  const canGrn = can(user, "grn", "create");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {prs?.[0] && (
          <ButtonLink href={`/purchase/pr/${prs[0].id}`} size="sm" variant="secondary">
            Open requisition {prs[0].pr_no}
          </ButtonLink>
        )}
        {canGrn && (
          <ButtonLink href={`/site-material/new?project=${projectId}`} size="sm">
            Record GRN at site
          </ButtonLink>
        )}
      </div>

      <Table head={["Item", "BOM", "Ordered (PO)", "Received (GRN)", "Pending", "Leftover", "Value received", "Variance"]} minWidth={900}>
        {(mat ?? []).length === 0 && <EmptyRow cols={8} text="No BOM or purchase yet." />}
        {(mat ?? []).map((m) => {
          const variance = Number(m.bom_qty) > 0 ? ((Number(m.received_qty) - Number(m.bom_qty)) / Number(m.bom_qty)) * 100 : 0;
          const high = Number(m.received_qty) > 0 && Math.abs(variance) > variancePct;
          return (
            <tr key={m.item_id} className={clsx(high && "bg-warning/10")}>
              <Td>{name(m.item_id)}</Td>
              <Td right>{formatNumber(m.bom_qty)} {unit(m.item_id)}</Td>
              <Td right>{formatNumber(m.ordered_qty)}</Td>
              <Td right>{formatNumber(m.received_qty)}</Td>
              <Td right>{formatNumber(Math.max(Number(m.ordered_qty) - Number(m.received_qty), 0))}</Td>
              <Td right>{formatNumber(m.leftover_qty)}</Td>
              <Td right>{formatINR(m.received_value)}</Td>
              <Td right className={high ? "font-semibold text-warning" : "text-subtle"}>
                {Number(m.received_qty) > 0 ? `${variance > 0 ? "+" : ""}${Math.round(variance * 10) / 10}%` : "—"}
              </Td>
            </tr>
          );
        })}
      </Table>

      <div className="grid gap-5 lg:grid-cols-3">
        <Section title="Requisitions">
          <ul className="space-y-1.5 text-[13px]">
            {(prs ?? []).map((r) => (
              <li key={r.id} className="flex justify-between">
                <Link href={`/purchase/pr/${r.id}`} className="text-primary hover:underline"><Mono>{r.pr_no}</Mono></Link>
                <StatusPill tone={pill(PR_STATUS, r.status).tone}>{pill(PR_STATUS, r.status).label}</StatusPill>
              </li>
            ))}
            {!prs?.length && <li className="text-subtle">None</li>}
          </ul>
        </Section>
        <Section title="Purchase orders">
          <ul className="space-y-1.5 text-[13px]">
            {(pos ?? []).map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2">
                <Link href={`/purchase/po/${r.id}`} className="text-primary hover:underline"><Mono>{r.po_no}</Mono></Link>
                <span className="truncate text-subtle">{(r.vendor as unknown as { name: string })?.name}</span>
                <StatusPill tone={pill(PO_STATUS, r.status).tone}>{pill(PO_STATUS, r.status).label}</StatusPill>
              </li>
            ))}
            {!pos?.length && <li className="text-subtle">None</li>}
          </ul>
        </Section>
        <Section title="GRNs at site">
          <ul className="space-y-1.5 text-[13px]">
            {(grns ?? []).map((g) => (
              <li key={g.id} className="flex justify-between">
                <Link href={`/site-material/${g.id}`} className="text-primary hover:underline"><Mono>{g.grn_no}</Mono></Link>
                <span className={g.is_reversal ? "text-danger" : "text-subtle"}>{g.is_reversal ? "Reversal" : formatDate(g.received_date)}</span>
              </li>
            ))}
            {!grns?.length && <li className="text-subtle">None</li>}
          </ul>
        </Section>
      </div>

      <Section title="Leftover material">
        <Table head={["Item", "Qty", "Action", ""]} minWidth={640}>
          {(left ?? []).length === 0 && <EmptyRow cols={4} text="No leftovers recorded." />}
          {(left ?? []).map((l) => (
            <tr key={l.id}>
              <Td>{name(l.item_id)}</Td>
              <Td right>{formatNumber(l.quantity)}</Td>
              <Td>
                {l.action === "moved_to_project"
                  ? `Moved to ${(l.target as unknown as { project_code: string })?.project_code}`
                  : l.action === "returned_to_vendor"
                    ? `Returned to vendor${l.debit_note_ref ? ` (debit note ${l.debit_note_ref})` : ""}`
                    : "Pending decision"}
              </Td>
              <Td>
                {!l.action && can(user, "projects", "edit") && (
                  <div className="flex flex-wrap gap-2">
                    <form action={actOnLeftover} className="flex gap-1">
                      <input type="hidden" name="project_id" value={projectId} />
                      <input type="hidden" name="leftover_id" value={l.id} />
                      <input type="hidden" name="action" value="moved_to_project" />
                      <select name="target_project_id" className="input h-8 w-36 py-0" required>
                        <option value="">Project</option>
                        {(projects ?? []).map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.project_code}
                          </option>
                        ))}
                      </select>
                      <SubmitButton variant="secondary">Move</SubmitButton>
                    </form>
                    <form action={actOnLeftover} className="flex gap-1">
                      <input type="hidden" name="project_id" value={projectId} />
                      <input type="hidden" name="leftover_id" value={l.id} />
                      <input type="hidden" name="action" value="returned_to_vendor" />
                      <input name="debit_note_ref" placeholder="Debit note no." className="input h-8 w-32 py-0" />
                      <SubmitButton variant="secondary">Return</SubmitButton>
                    </form>
                  </div>
                )}
              </Td>
            </tr>
          ))}
        </Table>
        {can(user, "grn", "create") && (
          <form action={addLeftover} className="mt-3 flex flex-wrap gap-2">
            <input type="hidden" name="project_id" value={projectId} />
            <select name="item_id" className="input h-8 w-64 py-0" required>
              <option value="">Item</option>
              {(mat ?? []).filter((m) => Number(m.received_qty) > 0).map((m) => (
                <option key={m.item_id} value={m.item_id}>
                  {name(m.item_id)}
                </option>
              ))}
            </select>
            <input name="quantity" inputMode="decimal" placeholder="Qty" className="input h-8 w-24 py-0" required />
            <SubmitButton>Record leftover</SubmitButton>
          </form>
        )}
      </Section>
    </div>
  );
}

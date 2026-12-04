import type { Metadata } from "next";
import { Mono, PageHeader, StatTile, StatusPill } from "@/components/ui";
import { SubmitButton, Tabs } from "@/components/ui/extra";
import { Alert, EmptyRow, Section, Table, Td } from "@/components/ui/table";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR, formatINRShort, formatNumber, todayIST } from "@/lib/format";
import { addMovement, saveGodown, setReorder } from "./actions";

export const metadata: Metadata = { title: "Inventory" };

const KIND: Record<string, string> = { opening: "Opening", purchase: "Received", issue: "Issued to project", adjustment: "Adjustment", return: "Returned", transfer: "Transfer" };

export default async function InventoryPage({ searchParams }: PageProps<"/inventory">) {
  const user = await requirePermission("inventory");
  const sp = await searchParams;
  const tab = typeof sp.tab === "string" ? sp.tab : "stock";
  const lowOnly = sp.low === "1";
  const supabase = await createClient();
  const canEdit = can(user, "inventory", "create") || can(user, "inventory", "edit");
  const [{ data: stock }, { data: godowns }, { data: moves }, { data: projects }] = await Promise.all([
    supabase.from("stock_summary_v").select("*").order("category"),
    supabase.from("godowns").select("*").order("name"),
    supabase.from("stock_movements").select("id, kind, quantity, rate, reference, reason, moved_on, item:items(name, unit), godown:godowns(name), project:projects(project_code), by:profiles!stock_movements_created_by_fkey(full_name)").order("created_at", { ascending: false }).limit(200),
    supabase.from("projects").select("id, project_code, customer:customers(name)").in("status", ["not_started", "in_progress", "on_hold", "commissioned"]).order("project_code"),
  ]);
  type S = { item_id: string; name: string; make: string | null; unit: string; category: string; reorder_level: number; on_hand: number; value: number; low: boolean };
  const S = (stock ?? []) as S[];
  const shown = lowOnly ? S.filter((x) => x.low) : S;
  const G = (godowns ?? []) as { id: string; name: string; address: string | null; is_active: boolean }[];
  type M = { id: string; kind: string; quantity: number; rate: number | null; reference: string | null; reason: string | null; moved_on: string; item: { name: string; unit: string }; godown: { name: string }; project: { project_code: string } | null; by: { full_name: string } | null };
  const M = (moves ?? []) as unknown as M[];
  const P = (projects ?? []) as unknown as { id: string; project_code: string; customer: { name: string } }[];
  const today = todayIST();

  const movementForm = (kind: string, title: string, withProject = false) => (
    <form action={addMovement} className="grid gap-3 md:grid-cols-6">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="tab" value={tab} />
      <div className="md:col-span-2"><label className="label">Item</label><select name="item_id" className="input" required><option value="">Select</option>{S.map((x) => <option key={x.item_id} value={x.item_id}>{x.name} ({formatNumber(x.on_hand)} {x.unit})</option>)}</select></div>
      <div><label className="label">Godown</label><select name="godown_id" className="input">{G.filter((g) => g.is_active).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></div>
      <div><label className="label">{kind === "adjustment" ? "Qty (+ / −)" : "Quantity"}</label><input name="quantity" inputMode="decimal" className="input tabular" required /></div>
      {withProject ? (
        <div className="md:col-span-2"><label className="label">Project</label><select name="project_id" className="input" required><option value="">Select</option>{P.map((p) => <option key={p.id} value={p.id}>{p.project_code} · {p.customer?.name}</option>)}</select></div>
      ) : (
        <div><label className="label">Rate ₹</label><input name="rate" inputMode="decimal" className="input tabular" /></div>
      )}
      <div><label className="label">Date</label><input type="date" name="moved_on" defaultValue={today} className="input" /></div>
      <div className="md:col-span-3"><label className="label">{kind === "adjustment" ? "Reason *" : "Reference / note"}</label><input name={kind === "adjustment" ? "reason" : "reference"} className="input" /></div>
      <div className="flex items-end"><SubmitButton>{title}</SubmitButton></div>
    </form>
  );

  return (
    <>
      <PageHeader title="Inventory" subtitle="Optional godown stock for spares and buffer material. Project purchases can still go straight to site through POs and GRNs." />
      {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Stock value" value={formatINRShort(S.reduce((a, x) => a + Number(x.value), 0))} />
        <StatTile label="Low stock items" value={S.filter((x) => x.low).length} tone="red" hint="At or below reorder level" href="/inventory?low=1" />
        <StatTile label="Godowns" value={G.length} href="/inventory?tab=godowns" />
        <StatTile label="Issued this month" value={M.filter((m) => m.kind === "issue" && m.moved_on.slice(0, 7) === today.slice(0, 7)).length} hint="Material issues" href="/inventory?tab=issues" />
      </div>
      <Tabs tabs={[{ key: "stock", label: "Stock summary" }, { key: "receive", label: "Receive / opening" }, { key: "issues", label: "Material issues" }, { key: "moves", label: "Stock movements" }, { key: "godowns", label: "Godowns" }]} />

      {tab === "stock" && (
        <>
          {canEdit && <Section title="Adjust stock" className="mb-5">{movementForm("adjustment", "Adjust")}</Section>}
          <Table head={["Item", "Brand", "On hand", "Reorder level", "Value", "Status", ""]} minWidth={860}>
            {shown.length === 0 && <EmptyRow cols={7} />}
            {shown.map((x) => (
              <tr key={x.item_id} className={x.low ? "bg-danger/5" : ""}>
                <Td>{x.name}</Td>
                <Td>{x.make ?? "—"}</Td>
                <Td right>{formatNumber(x.on_hand)} {x.unit}</Td>
                <Td right>{formatNumber(x.reorder_level)}</Td>
                <Td right>{formatINR(x.value)}</Td>
                <Td><StatusPill tone={x.low ? "red" : "green"}>{x.low ? "Reorder" : "OK"}</StatusPill></Td>
                <Td>{canEdit && (
                  <form action={setReorder} className="flex gap-1">
                    <input type="hidden" name="item_id" value={x.item_id} />
                    <input name="reorder_level" defaultValue={x.reorder_level} className="input h-7 w-20 py-0 text-right" />
                    <SubmitButton variant="ghost" className="h-7">Set</SubmitButton>
                  </form>
                )}</Td>
              </tr>
            ))}
          </Table>
        </>
      )}
      {tab === "receive" && canEdit && (
        <div className="space-y-5">
          <Section title="Receive stock into godown">{movementForm("purchase", "Receive")}</Section>
          <Section title="Opening stock">{movementForm("opening", "Save opening")}</Section>
          <Section title="Return from site">{movementForm("return", "Return to godown", true)}</Section>
        </div>
      )}
      {tab === "issues" && (
        <div className="space-y-5">
          {canEdit && <Section title="Issue material to a project">{movementForm("issue", "Issue", true)}</Section>}
          <Table head={["Date", "Item", "Qty", "Project", "Godown", "By"]} minWidth={760}>
            {M.filter((m) => m.kind === "issue").map((m) => (
              <tr key={m.id}><Td className="tabular">{formatDate(m.moved_on)}</Td><Td>{m.item?.name}</Td><Td right>{formatNumber(-m.quantity)} {m.item?.unit}</Td><Td><Mono>{m.project?.project_code}</Mono></Td><Td>{m.godown?.name}</Td><Td>{m.by?.full_name}</Td></tr>
            ))}
            {!M.some((m) => m.kind === "issue") && <EmptyRow cols={6} />}
          </Table>
        </div>
      )}
      {tab === "moves" && (
        <Table head={["Date", "Item", "Godown", "Type", "Change", "Project", "Reason / ref.", "By"]} minWidth={960}>
          {M.length === 0 && <EmptyRow cols={8} />}
          {M.map((m) => (
            <tr key={m.id}>
              <Td className="tabular">{formatDate(m.moved_on)}</Td><Td>{m.item?.name}</Td><Td>{m.godown?.name}</Td><Td>{KIND[m.kind]}</Td>
              <Td right className={m.quantity < 0 ? "text-danger" : "text-cta"}>{m.quantity > 0 ? "+" : ""}{formatNumber(m.quantity)} {m.item?.unit}</Td>
              <Td>{m.project?.project_code ?? "—"}</Td><Td>{m.reason ?? m.reference ?? "—"}</Td><Td>{m.by?.full_name}</Td>
            </tr>
          ))}
        </Table>
      )}
      {tab === "godowns" && (
        <div className="space-y-3">
          {[...G, { id: "", name: "", address: "", is_active: true }].map((g) => (
            <form key={g.id || "new"} action={saveGodown} className="card flex flex-wrap items-end gap-2 p-4">
              {g.id && <input type="hidden" name="id" value={g.id} />}
              <div><label className="label">{g.id ? "Godown" : "New godown"}</label><input name="name" defaultValue={g.name} className="input w-56" required /></div>
              <div className="flex-1"><label className="label">Address</label><input name="address" defaultValue={g.address ?? ""} className="input" /></div>
              {g.id && <label className="flex items-center gap-1 text-[13px]"><input type="checkbox" name="is_active" defaultChecked={g.is_active} /> Active</label>}
              {canEdit && <SubmitButton>{g.id ? "Save" : "Add"}</SubmitButton>}
            </form>
          ))}
        </div>
      )}
    </>
  );
}

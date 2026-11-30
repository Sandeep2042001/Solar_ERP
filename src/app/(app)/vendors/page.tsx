import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink, PageHeader, StatusPill } from "@/components/ui";
import { SubmitButton } from "@/components/ui/extra";
import { Alert, EmptyRow, Table, Td } from "@/components/ui/table";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatMobile } from "@/lib/format";
import { saveVendor } from "../purchase/actions";

export const metadata: Metadata = { title: "Vendors" };

const CATS = ["panel", "inverter", "battery", "structure", "dc_cable", "ac_cable", "acdb", "dcdb", "earthing", "lightning_arrestor", "connector", "net_meter", "other"];

export default async function VendorsPage({ searchParams }: PageProps<"/vendors">) {
  const user = await requirePermission("procurement");
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data }, { data: states }] = await Promise.all([
    supabase.from("vendors").select("*").eq("is_deleted", false).order("name"),
    supabase.from("states").select("code, name"),
  ]);
  const editId = typeof sp.edit === "string" ? sp.edit : null;
  const v = editId ? (data ?? []).find((x) => x.id === editId) : null;
  const showForm = sp.new === "1" || Boolean(v);
  const canEdit = can(user, "procurement", "edit") || can(user, "settings", "edit");

  return (
    <>
      <PageHeader title="Vendors" subtitle="Vendor master: GSTIN is checked for format and check digit." actions={canEdit && !showForm && <ButtonLink href="/vendors?new=1" size="sm">Add vendor</ButtonLink>} />
      {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}
      {showForm && canEdit && (
        <form action={saveVendor} className="card mb-5 grid gap-3 p-5 md:grid-cols-4">
          {v && <input type="hidden" name="id" value={v.id} />}
          {([
            ["name", "Name *"], ["gstin", "GSTIN"], ["pan", "PAN"], ["contact_person", "Contact person"],
            ["mobile", "Mobile"], ["email", "Email"], ["payment_terms_days", "Payment terms (days)"], ["rating", "Rating (1–5)"],
            ["bank_name", "Bank"], ["bank_account", "Account no."], ["bank_ifsc", "IFSC"],
          ] as [string, string][]).map(([k, label]) => (
            <div key={k}>
              <label className="label">{label}</label>
              <input name={k} defaultValue={v ? String(v[k] ?? "") : ""} className="input" />
            </div>
          ))}
          <div>
            <label className="label">State</label>
            <select name="state_code" defaultValue={v?.state_code ?? "08"} className="input">
              {(states ?? []).map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
            </select>
          </div>
          <div className="md:col-span-4">
            <label className="label">Billing address</label>
            <input name="billing_address" defaultValue={v?.billing_address ?? ""} className="input" />
          </div>
          <div className="md:col-span-4">
            <label className="label">Categories supplied</label>
            <div className="flex flex-wrap gap-3 text-[13px]">
              {CATS.map((c) => (
                <label key={c} className="flex items-center gap-1">
                  <input type="checkbox" name="categories" value={c} defaultChecked={v?.categories?.includes(c)} /> {c.replace(/_/g, " ")}
                </label>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="is_almm_dcr" defaultChecked={v?.is_almm_dcr} /> ALMM / DCR compliant</label>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="is_active" value="on" defaultChecked={v ? v.is_active : true} /> Active</label>
          <div className="flex gap-2 md:col-span-4">
            <SubmitButton size="md">{v ? "Save vendor" : "Add vendor"}</SubmitButton>
            <Link href="/vendors" className="self-center text-[13px] text-subtle">Cancel</Link>
          </div>
        </form>
      )}
      <Table head={["Vendor", "GSTIN", "Contact", "Categories", "Terms", "Rating", "Status", ""]} minWidth={980}>
        {(data ?? []).length === 0 && <EmptyRow cols={8} />}
        {(data ?? []).map((r) => (
          <tr key={r.id}>
            <Td><b>{r.name}</b>{r.is_almm_dcr && <span className="ml-1 text-[11px] text-cta">ALMM/DCR</span>}</Td>
            <Td className="font-mono text-[12px]">{r.gstin ?? "—"}</Td>
            <Td>{r.contact_person}<div className="tabular text-[12px] text-subtle">{formatMobile(r.mobile)}</div></Td>
            <Td className="text-[12px] text-subtle">{(r.categories ?? []).join(", ").replace(/_/g, " ")}</Td>
            <Td>{r.payment_terms_days} days</Td>
            <Td>{r.rating ? "★".repeat(r.rating) : "—"}</Td>
            <Td><StatusPill tone={r.is_active ? "green" : "gray"}>{r.is_active ? "Active" : "Inactive"}</StatusPill></Td>
            <Td>{canEdit && <Link href={`/vendors?edit=${r.id}`} className="text-primary hover:underline">Edit</Link>}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}

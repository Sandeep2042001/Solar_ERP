import type { Metadata } from "next";
import Link from "next/link";
import clsx from "clsx";
import { PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/ui/extra";
import { Alert } from "@/components/ui/table";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MASTERS, type Col } from "./masters";
import { saveCompany, saveMasterRow, saveThresholds } from "./actions";

export const metadata: Metadata = { title: "Settings" };

function Input({ c, v, form }: { c: Col; v: unknown; form?: string }) {
  const val = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  if (c.type === "bool") return <input type="checkbox" name={c.key} defaultChecked={Boolean(v)} form={form} />;
  if (c.type === "select")
    return (
      <select name={c.key} defaultValue={val} form={form} className="input h-8 py-0">
        {c.options!.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
    );
  if (c.type === "textarea") return <textarea name={c.key} defaultValue={val} form={form} rows={2} className="input min-w-64 py-1 text-[12px]" />;
  return <input name={c.key} type={c.type === "date" ? "date" : "text"} defaultValue={val} form={form} className={clsx("input h-8 py-0", c.width ?? "min-w-32", c.type === "number" && "text-right tabular")} />;
}

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const user = await requirePermission("settings");
  const sp = await searchParams;
  const tab = typeof sp.tab === "string" ? sp.tab : "general";
  const supabase = await createClient();
  const editable = can(user, "settings", "edit");
  const tabs: [string, string][] = [["general", "Limits & thresholds"], ["company", "Company profile"], ...Object.entries(MASTERS).map(([k, m]) => [k, m.title] as [string, string])];

  let body: React.ReactNode = null;
  if (tab === "general") {
    const { data } = await supabase.from("app_settings").select("key, value, description").order("key");
    body = (
      <form action={saveThresholds} className="card divide-y divide-line">
        {(data ?? []).map((s) => (
          <div key={s.key} className="flex flex-wrap items-center gap-3 px-5 py-2.5">
            <div className="flex-1">
              <div className="text-[13px] text-ink">{s.description}</div>
              <div className="font-mono text-[11px] text-subtle">{s.key}</div>
            </div>
            {typeof s.value === "string" && s.value.length > 20 ? (
              <textarea name={`s_${s.key}`} defaultValue={s.value} rows={3} className="input w-full md:w-[480px]" disabled={!editable} />
            ) : (
              <input name={`s_${s.key}`} defaultValue={String(s.value)} className="input h-8 w-32 py-0 text-right tabular" disabled={!editable} />
            )}
          </div>
        ))}
        {editable && <div className="p-4"><SubmitButton size="md">Save</SubmitButton></div>}
      </form>
    );
  } else if (tab === "company") {
    const { data: c } = await supabase.from("company_profile").select("*").eq("id", 1).single();
    const fields: [string, string][] = [["name", "Company name"], ["gstin", "GSTIN"], ["pan", "PAN"], ["phone", "Phone"], ["email", "Email"], ["address", "Address"], ["city", "City"], ["state_code", "State code"], ["pin", "PIN"], ["bank_name", "Bank (for invoices)"], ["bank_account", "Account no."], ["bank_ifsc", "IFSC"], ["bank_branch", "Branch"]];
    body = (
      <form action={saveCompany} className="card grid gap-3 p-5 md:grid-cols-3">
        {fields.map(([k, l]) => (
          <div key={k}><label className="label">{l}</label><input name={k} defaultValue={c?.[k] ?? ""} className="input" disabled={!editable} /></div>
        ))}
        {editable && <div className="md:col-span-3"><SubmitButton size="md">Save company profile</SubmitButton></div>}
      </form>
    );
  } else if (MASTERS[tab]) {
    const m = MASTERS[tab];
    const { data } = await supabase.from(m.table).select("*").order(m.order).limit(500);
    const rows = (data ?? []) as Record<string, unknown>[];
    const pk = m.table === "states" ? "code" : "id";
    body = (
      <>
        {m.hint && <p className="mb-3 text-[12px] text-subtle">{m.hint}</p>}
        <div className="card overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="border-b border-line bg-muted/60 text-[11px] uppercase text-subtle">
              <tr>{m.cols.map((c) => <th key={c.key} className="px-2 py-2 text-left">{c.label}</th>)}<th /></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => {
                const fid = `f-${String(r[pk])}`;
                return (
                  <tr key={String(r[pk])}>
                    {m.cols.map((c) => <td key={c.key} className="px-2 py-1.5"><Input c={c} v={r[c.key]} form={fid} /></td>)}
                    <td className="px-2">
                      {editable && (
                        <form id={fid} action={saveMasterRow}>
                          <input type="hidden" name="master" value={tab} />
                          <input type="hidden" name="id" value={String(r[pk])} />
                          <SubmitButton variant="ghost">Save</SubmitButton>
                        </form>
                      )}
                    </td>
                  </tr>
                );
              })}
              {editable && (
                <tr className="bg-muted/40">
                  {m.cols.map((c) => <td key={c.key} className="px-2 py-1.5"><Input c={c} v={c.type === "bool" && c.key === "is_active" ? true : null} form="f-new" /></td>)}
                  <td className="px-2">
                    <form id="f-new" action={saveMasterRow}>
                      <input type="hidden" name="master" value={tab} />
                      <SubmitButton>Add</SubmitButton>
                    </form>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Settings" subtitle="Masters, templates and limits. Changes apply immediately, no code change needed." />
      {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}
      <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
        <nav className="card h-fit p-2">
          {tabs.map(([k, l]) => (
            <Link key={k} href={`/settings?tab=${k}`} className={clsx("block rounded px-3 py-1.5 text-[13px]", tab === k ? "bg-primary/10 font-semibold text-primary" : "text-ink hover:bg-muted")}>
              {l}
            </Link>
          ))}
          <div className="my-2 border-t border-line" />
          {user.isAdmin && (
            <>
              <Link href="/settings/users" className="block rounded px-3 py-1.5 text-[13px] text-ink hover:bg-muted">Users</Link>
              <Link href="/settings/roles" className="block rounded px-3 py-1.5 text-[13px] text-ink hover:bg-muted">Roles & permissions</Link>
            </>
          )}
          <Link href="/settings/bom-templates" className="block rounded px-3 py-1.5 text-[13px] text-ink hover:bg-muted">BOM templates</Link>
          <Link href="/settings/quotation-images" className="block rounded px-3 py-1.5 text-[13px] text-ink hover:bg-muted">Quotation images</Link>
        </nav>
        <div className="min-w-0">{body}</div>
      </div>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, Mono, PageHeader, StatusPill } from "@/components/ui";
import { can, getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { STATUS_TONE, statusLabel, type LeadStatus } from "@/lib/leads";
import { formatMobile } from "@/lib/format";

export const metadata: Metadata = { title: "Search" };

/** Global search: customer name, mobile, Project ID or serial number. */
export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const user = await getCurrentUser();
  const sp = await searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").replace(/[%,()]/g, " ").trim();
  const supabase = await createClient();

  const digits = q.replace(/\D/g, "");
  const [leads, projects, serials] = q
    ? await Promise.all([
        can(user, "leads")
          ? supabase
              .from("leads")
              .select("id, customer_name, mobile, city, status")
              .eq("is_deleted", false)
              .or(digits.length >= 4 ? `mobile.ilike.%${digits}%` : `customer_name.ilike.%${q}%`)
              .limit(20)
          : null,
        can(user, "projects")
          ? supabase.from("projects").select("id, project_code, status").ilike("project_code", `%${q}%`).limit(20)
          : null,
        can(user, "grn")
          ? supabase.from("serial_numbers").select("serial, project:projects(id, project_code)").ilike("serial", `%${q}%`).limit(20)
          : null,
      ])
    : [null, null, null];

  const leadRows = leads?.data ?? [];
  const projectRows = projects?.data ?? [];
  const serialRows = (serials?.data ?? []) as unknown as { serial: string; project: { id: string; project_code: string } | null }[];
  const none = q && leadRows.length + projectRows.length + serialRows.length === 0;

  return (
    <>
      <PageHeader title="Search" subtitle={q ? `Results for “${q}”` : "Type in the search bar above."} />
      {none && <EmptyState title="Nothing found">Try a mobile number, part of a name, a Project ID or a serial number.</EmptyState>}
      <div className="space-y-5">
        {leadRows.length > 0 && (
          <section className="card">
            <h2 className="border-b border-line px-5 py-3 text-[14px] font-semibold">Leads</h2>
            <ul className="divide-y divide-line">
              {leadRows.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-[13px]">
                  <Link href={`/leads/${l.id}`} className="font-semibold text-primary hover:underline">
                    {l.customer_name}
                  </Link>
                  <span className="tabular text-subtle">{formatMobile(l.mobile)}</span>
                  <span className="text-subtle">{l.city}</span>
                  <StatusPill tone={STATUS_TONE[l.status as LeadStatus]}>{statusLabel(l.status as LeadStatus)}</StatusPill>
                </li>
              ))}
            </ul>
          </section>
        )}
        {projectRows.length > 0 && (
          <section className="card">
            <h2 className="border-b border-line px-5 py-3 text-[14px] font-semibold">Projects</h2>
            <ul className="divide-y divide-line">
              {projectRows.map((p) => (
                <li key={p.id} className="px-5 py-2.5 text-[13px]">
                  <Link href={`/projects/${p.id}`} className="text-primary hover:underline">
                    <Mono>{p.project_code}</Mono>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {serialRows.length > 0 && (
          <section className="card">
            <h2 className="border-b border-line px-5 py-3 text-[14px] font-semibold">Serial numbers</h2>
            <ul className="divide-y divide-line">
              {serialRows.map((s) => (
                <li key={s.serial} className="px-5 py-2.5 text-[13px]">
                  <Mono>{s.serial}</Mono> → <Mono>{s.project?.project_code}</Mono>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}

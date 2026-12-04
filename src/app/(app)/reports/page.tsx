import type { Metadata } from "next";
import Link from "next/link";
import clsx from "clsx";
import { Download } from "lucide-react";
import { PageHeader, buttonClass } from "@/components/ui";
import { EmptyRow, Table, Td } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth";
import { findReport, REPORTS } from "@/lib/reports";
import { formatINR, formatNumber, todayIST } from "@/lib/format";
import { PrintButton } from "@/app/print/print-button";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  await requirePermission("reports");
  const sp = await searchParams;
  const today = todayIST();
  const fyStart = `${Number(today.slice(5, 7)) >= 4 ? today.slice(0, 4) : Number(today.slice(0, 4)) - 1}-04-01`;
  const from = typeof sp.from === "string" && sp.from ? sp.from : fyStart;
  const to = typeof sp.to === "string" && sp.to ? sp.to : today;
  const r = findReport(typeof sp.r === "string" ? sp.r : "");
  const res = await r.run({ from, to });
  const groups = ["Summary", "Sales", "Operations", "Procurement", "Money", "Inventory", "After-sales"] as const;
  const totals = Object.fromEntries(res.columns.filter((c) => c.money).map((c) => [c.key, res.rows.reduce((s, row) => s + Number(row[c.key] ?? 0), 0)]));

  return (
    <>
      <PageHeader title="Reports" subtitle="Date range applies to reports based on dates. Export to Excel (CSV) or print / save as PDF." />
      <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
        <nav className="card h-fit p-3 print:hidden">
          {groups.map((g) => (
            <div key={g} className="mb-3">
              <div className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-subtle">{g}</div>
              {REPORTS.filter((x) => x.group === g).map((x) => (
                <Link key={x.key} href={`/reports?r=${x.key}&from=${from}&to=${to}`} className={clsx("block rounded px-2 py-1.5 text-[13px]", x.key === r.key ? "bg-primary/10 font-semibold text-primary" : "text-ink hover:bg-muted")}>
                  {x.title}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-end gap-2 print:hidden">
            <form action="/reports" className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="r" value={r.key} />
              <div><label className="label">From</label><input type="date" name="from" defaultValue={from} className="input h-8 py-0" /></div>
              <div><label className="label">To</label><input type="date" name="to" defaultValue={to} className="input h-8 py-0" /></div>
              <button className="h-8 rounded-md bg-primary px-3 text-[12px] font-medium text-white">Apply</button>
            </form>
            <div className="ml-auto flex gap-2">
              <a href={`/reports/export?r=${r.key}&from=${from}&to=${to}`} className={buttonClass("secondary", "sm")}><Download size={14} /> Excel (CSV)</a>
              <PrintButton />
            </div>
          </div>
          <h2 className="mb-2 text-[16px] font-semibold text-ink">{r.title}</h2>
          {res.note && <p className="mb-2 text-[12px] text-subtle">{res.note}</p>}
          <Table head={res.columns.map((c) => c.label)} minWidth={600}>
            {res.rows.length === 0 && <EmptyRow cols={res.columns.length} text="No data for this range." />}
            {res.rows.map((row, i) => (
              <tr key={i}>
                {res.columns.map((c) => (
                  <Td key={c.key} right={c.money || c.num}>{c.money ? formatINR(row[c.key] as number) : c.num ? formatNumber(row[c.key] as number) : (row[c.key] ?? "—")}</Td>
                ))}
              </tr>
            ))}
            {Object.keys(totals).length > 0 && res.rows.length > 0 && (
              <tr className="font-semibold">
                {res.columns.map((c, i) => <Td key={c.key} right={c.money}>{c.money ? formatINR(totals[c.key]) : i === 0 ? "Total" : ""}</Td>)}
              </tr>
            )}
          </Table>
        </div>
      </div>
    </>
  );
}

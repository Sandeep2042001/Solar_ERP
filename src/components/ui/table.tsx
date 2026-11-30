import clsx from "clsx";
import type { ReactNode } from "react";

export function Table({ head, children, minWidth = 800 }: { head: ReactNode[]; children: ReactNode; minWidth?: number }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-left text-[13px]" style={{ minWidth }}>
        <thead className="border-b border-line bg-muted/60 text-[11px] uppercase tracking-wide text-subtle">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="px-4 py-2.5 font-semibold whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export function Td({ children, className, right }: { children?: ReactNode; className?: string; right?: boolean }) {
  return <td className={clsx("px-4 py-2.5 align-top", right && "tabular text-right", className)}>{children}</td>;
}

export function EmptyRow({ cols, text = "No records yet." }: { cols: number; text?: string }) {
  return (
    <tr>
      <td colSpan={cols} className="px-4 py-8 text-center text-subtle">
        {text}
      </td>
    </tr>
  );
}

export function Section({ title, actions, children, className }: { title: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx("card", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
        <h2 className="text-[14px] font-semibold text-ink">{title}</h2>
        {actions}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

export function KV({ items, cols = 2 }: { items: [string, ReactNode][]; cols?: 2 | 3 | 4 }) {
  return (
    <dl className={clsx("grid gap-x-6 gap-y-3", cols === 2 ? "sm:grid-cols-2" : cols === 3 ? "sm:grid-cols-3" : "sm:grid-cols-4")}>
      {items.map(([k, v]) => (
        <div key={k}>
          <dt className="text-[12px] text-subtle">{k}</dt>
          <dd className="text-[13px] text-ink">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Alert({ tone = "red", children }: { tone?: "red" | "amber" | "green" | "blue"; children: ReactNode }) {
  const t = {
    red: "border-danger/30 bg-danger/5 text-danger",
    amber: "border-warning/30 bg-warning/10 text-warning",
    green: "border-solar/30 bg-solar/10 text-cta",
    blue: "border-info/30 bg-info/5 text-info",
  }[tone];
  return <div className={clsx("mb-4 rounded-md border px-3 py-2 text-[13px]", t)}>{children}</div>;
}

import type { Metadata } from "next";
import Link from "next/link";
import { Mono, PageHeader, StatTile, StatusPill } from "@/components/ui";
import { Tabs } from "@/components/ui/extra";
import { EmptyRow, Table, Td } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getSetting } from "@/lib/masters";
import { formatDate, formatINR, formatINRShort, todayIST } from "@/lib/format";
import { nowMs } from "@/lib/format";
import { INSTALMENT_STATUS, LOAN_STATUS, pill, RECEIPT_MODE } from "@/lib/status";

export const metadata: Metadata = { title: "Payments & loans" };

export default async function PaymentsPage({ searchParams }: PageProps<"/payments">) {
  await requirePermission("payments");
  const sp = await searchParams;
  const tab = typeof sp.tab === "string" ? sp.tab : "receivables";
  const status = typeof sp.status === "string" ? sp.status : "";
  const supabase = await createClient();
  const today = todayIST();
  const [{ data: inst }, { data: loans }, { data: receipts }, loanStuck] = await Promise.all([
    supabase.from("instalments_v").select("id, project_id, description, payer, due_date, amount_due, amount_received, balance, status, project:projects(project_code, customer:customers(name))"),
    supabase.from("loans").select("id, project_id, status, status_changed_at, requested_amount, sanction_amount, financier:financiers(name), project:projects(project_code, customer:customers(name))"),
    supabase.from("receipts").select("id, receipt_no, receipt_date, mode, amount, project:projects(id, project_code, customer:customers(name))").eq("is_deleted", false).order("receipt_date", { ascending: false }).limit(200),
    getSetting("loan_stuck_days", 21),
  ]);
  type I = { id: string; project_id: string; description: string; payer: string; due_date: string | null; amount_due: number; amount_received: number; balance: number; status: string; project: { project_code: string; customer: { name: string } } };
  const rows = (inst ?? []) as unknown as I[];
  const open = rows.filter((i) => ["due", "overdue", "partially_paid"].includes(i.status));
  const sum = (a: I[]) => a.reduce((s, i) => s + Number(i.balance), 0);
  const month = today.slice(0, 7);
  const collections = (receipts ?? []).filter((r) => r.receipt_date.slice(0, 7) === month).reduce((s, r) => s + Number(r.amount), 0);
  const shown = status ? open.filter((i) => i.status === status) : open;
  const now = nowMs();
  type L = { id: string; project_id: string; status: string; status_changed_at: string; requested_amount: number | null; sanction_amount: number | null; financier: { name: string } | null; project: { project_code: string; customer: { name: string } } };
  const loanRows = ((loans ?? []) as unknown as L[]).map((l) => ({ ...l, days: Math.floor((now - new Date(l.status_changed_at).getTime()) / 86400000) })).map((l) => ({ ...l, stuck: !["fully_disbursed", "rejected"].includes(l.status) && l.days > loanStuck }));
  const loansShown = sp.stuck === "1" ? loanRows.filter((l) => l.stuck) : loanRows;
  const ageing = [[0, 30], [31, 60], [61, 90], [91, 100000]].map(([lo, hi]) => {
    const list = open.filter((i) => {
      const age = i.due_date ? Math.floor((now - new Date(i.due_date).getTime()) / 86400000) : 0;
      return age >= lo && age <= hi;
    });
    return { label: hi > 1000 ? "90+" : `${lo}–${hi}`, customer: sum(list.filter((i) => i.payer === "customer")), bank: sum(list.filter((i) => i.payer === "bank")) };
  });

  return (
    <>
      <PageHeader title="Payments & loans" subtitle="Who owes what: customer and bank. Subsidy never appears here (it goes to the customer)." />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Due from customers" value={formatINRShort(sum(open.filter((i) => i.payer === "customer")))} />
        <StatTile label="Due from banks" value={formatINRShort(sum(open.filter((i) => i.payer === "bank")))} />
        <StatTile label="Overdue" value={formatINRShort(sum(open.filter((i) => i.status === "overdue")))} tone="red" hint={`${open.filter((i) => i.status === "overdue").length} instalments`} href="/payments?status=overdue" />
        <StatTile label="Collections this month" value={formatINRShort(collections)} tone="green" hint="Receipts recorded" />
      </div>
      <Tabs tabs={[{ key: "receivables", label: "Receivables" }, { key: "ageing", label: "Ageing" }, { key: "loans", label: "Loans" }, { key: "receipts", label: "Receipts" }]} />

      {tab === "receivables" && (
        <Table head={["Project", "Customer", "Instalment", "Payer", "Due date", "Balance", "Status"]} minWidth={860}>
          {shown.length === 0 && <EmptyRow cols={7} text="Nothing due right now." />}
          {shown.map((i) => (
            <tr key={i.id} className={i.status === "overdue" ? "bg-danger/5" : ""}>
              <Td><Link href={`/payments/${i.project_id}`} className="text-primary hover:underline"><Mono>{i.project?.project_code}</Mono></Link></Td>
              <Td>{i.project?.customer?.name}</Td>
              <Td>{i.description}</Td>
              <Td>{i.payer === "bank" ? "Bank" : "Customer"}</Td>
              <Td className="tabular">{formatDate(i.due_date)}</Td>
              <Td right>{formatINR(i.balance)}</Td>
              <Td><StatusPill tone={pill(INSTALMENT_STATUS, i.status).tone}>{pill(INSTALMENT_STATUS, i.status).label}</StatusPill></Td>
            </tr>
          ))}
        </Table>
      )}
      {tab === "ageing" && (
        <Table head={["Days past due", "Customer", "Bank", "Total"]} minWidth={520}>
          {ageing.map((a) => (
            <tr key={a.label}><Td>{a.label}</Td><Td right>{formatINR(a.customer)}</Td><Td right>{formatINR(a.bank)}</Td><Td right><b>{formatINR(a.customer + a.bank)}</b></Td></tr>
          ))}
          <tr className="font-semibold"><Td>Total</Td><Td right>{formatINR(ageing.reduce((s, a) => s + a.customer, 0))}</Td><Td right>{formatINR(ageing.reduce((s, a) => s + a.bank, 0))}</Td><Td right>{formatINR(sum(open))}</Td></tr>
        </Table>
      )}
      {tab === "loans" && (
        <>
          <div className="mb-3">
            <Link href={sp.stuck === "1" ? "/payments?tab=loans" : "/payments?tab=loans&stuck=1"} className={`rounded-full px-3 py-1 text-[12px] ${sp.stuck === "1" ? "bg-danger text-white" : "bg-surface text-danger ring-1 ring-danger/30"}`}>Show stuck only</Link>
          </div>
          <Table head={["Project", "Customer", "Financier", "Requested", "Sanctioned", "Status", "Days in status"]} minWidth={860}>
            {loansShown.length === 0 && <EmptyRow cols={7} />}
            {loansShown.map((l) => (
              <tr key={l.id} className={l.stuck ? "bg-danger/5" : ""}>
                <Td><Link href={`/payments/${l.project_id}`} className="text-primary hover:underline"><Mono>{l.project?.project_code}</Mono></Link></Td>
                <Td>{l.project?.customer?.name}</Td>
                <Td>{l.financier?.name}</Td>
                <Td right>{formatINR(l.requested_amount)}</Td>
                <Td right>{formatINR(l.sanction_amount)}</Td>
                <Td><StatusPill tone={l.stuck ? "red" : pill(LOAN_STATUS, l.status).tone}>{l.stuck ? "Stuck · " : ""}{pill(LOAN_STATUS, l.status).label}</StatusPill></Td>
                <Td right>{l.days}</Td>
              </tr>
            ))}
          </Table>
        </>
      )}
      {tab === "receipts" && (
        <Table head={["Receipt", "Date", "Project", "Customer", "Mode", "Amount"]} minWidth={760}>
          {(receipts ?? []).length === 0 && <EmptyRow cols={6} />}
          {(receipts ?? []).map((r) => {
            const p = r.project as unknown as { id: string; project_code: string; customer: { name: string } };
            return (
              <tr key={r.id}>
                <Td><a href={`/print/receipt/${r.id}`} target="_blank" className="text-primary hover:underline"><Mono>{r.receipt_no}</Mono></a></Td>
                <Td className="tabular">{formatDate(r.receipt_date)}</Td>
                <Td><Mono>{p?.project_code}</Mono></Td>
                <Td>{p?.customer?.name}</Td>
                <Td>{RECEIPT_MODE[r.mode]}</Td>
                <Td right>{formatINR(r.amount)}</Td>
              </tr>
            );
          })}
        </Table>
      )}
    </>
  );
}

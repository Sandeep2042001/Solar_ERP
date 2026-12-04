import Link from "next/link";
import { Mono, StatusPill } from "@/components/ui";
import { ConfirmSubmit, SubmitButton } from "@/components/ui/extra";
import { EmptyRow, Section, Table, Td } from "@/components/ui/table";
import { can, getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR, todayIST } from "@/lib/format";
import { INSTALMENT_STATUS, LOAN_STATUS, PAYMENT_MODE, pill, RECEIPT_MODE, TRIGGER_LABEL } from "@/lib/status";
import { createInvoice, recordReceipt, saveLoan } from "@/app/(app)/payments/actions";
import { fillTemplate, getTemplate } from "@/lib/wa";
import { whatsappLink } from "@/lib/format";

type Inst = {
  id: string; description: string; payer: string; trigger: string; milestone_code: string | null; amount_due: number;
  amount_received: number; balance: number; due_date: string | null; status: string; sort_order: number;
};

export async function PaymentsPanel({ projectId, back }: { projectId: string; back?: string }) {
  const user = await getCurrentUser();
  const supabase = await createClient();
  const ret = back ?? `/projects/${projectId}?tab=payments`;
  const [{ data: p }, { data: inst }, { data: receipts }, { data: loan }, { data: invoice }, { data: financiers }, { data: sub }] = await Promise.all([
    supabase.from("projects").select("project_code, payment_mode, status, commissioning_date, contract_value, customer:customers(name, mobile)").eq("id", projectId).single(),
    supabase.from("instalments_v").select("*").eq("project_id", projectId).order("sort_order"),
    supabase.from("receipts").select("id, receipt_no, receipt_date, mode, reference, amount").eq("project_id", projectId).eq("is_deleted", false).order("receipt_date", { ascending: false }),
    supabase.from("loans").select("*, financier:financiers(name)").eq("project_id", projectId).maybeSingle(),
    supabase.from("invoices").select("id, invoice_no, invoice_date, total_value").eq("project_id", projectId).maybeSingle(),
    supabase.from("financiers").select("id, name").eq("is_active", true).order("name"),
    supabase.from("subsidies").select("stage").eq("project_id", projectId).maybeSingle(),
  ]);
  const rows = (inst ?? []) as Inst[];
  const cust = (p?.customer as unknown as { name: string; mobile: string } | null) ?? null;
  const [tRcpt, tInv, tRem] = await Promise.all([getTemplate("receipt_share"), getTemplate("invoice_share"), getTemplate("payment_reminder")]);
  const wa = (text: string) => (cust ? whatsappLink(cust.mobile, text) : "#");
  const canPay = can(user, "payments", "create");
  const due = rows.reduce((s, i) => s + Number(i.amount_due), 0);
  const received = rows.reduce((s, i) => s + Number(i.amount_received), 0);
  const outstanding = due - received;
  const overdue = rows.filter((i) => i.status === "overdue").reduce((s, i) => s + Number(i.balance), 0);
  const waitingWcr = !sub || !["net_metering_done", "credited"].includes(sub.stage);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="card p-4"><div className="text-[11px] text-subtle">Total due (incl. GST)</div><div className="tabular text-[18px] font-semibold">{formatINR(due)}</div></div>
        <div className="card p-4"><div className="text-[11px] text-subtle">Received</div><div className="tabular text-[18px] font-semibold text-cta">{formatINR(received)}</div></div>
        <div className="card p-4"><div className="text-[11px] text-subtle">Outstanding</div><div className="tabular text-[18px] font-semibold">{formatINR(outstanding)}</div></div>
        <div className="card p-4"><div className="text-[11px] text-subtle">Overdue</div><div className={`tabular text-[18px] font-semibold ${overdue > 0 ? "text-danger" : ""}`}>{formatINR(overdue)}</div></div>
      </div>

      <Section title={`Payment schedule · ${PAYMENT_MODE[p?.payment_mode ?? ""] ?? ""}`}>
        <Table head={["Instalment", "Payer", "Trigger", "Due date", "Due", "Received", "Balance", "Status"]} minWidth={900}>
          {rows.length === 0 && <EmptyRow cols={8} />}
          {rows.map((i) => {
            const st = pill(INSTALMENT_STATUS, i.status);
            const t2wait = i.payer === "bank" && i.trigger === "after_wcr_so" && waitingWcr && i.status === "not_due";
            return (
              <tr key={i.id}>
                <Td>{i.description}</Td>
                <Td>{i.payer === "bank" ? "Bank" : "Customer"}</Td>
                <Td className="text-subtle">
                  {TRIGGER_LABEL[i.trigger]}
                  {i.milestone_code ? `: ${i.milestone_code.replace(/_/g, " ")}` : ""}
                </Td>
                <Td className="tabular">{formatDate(i.due_date)}</Td>
                <Td right>{formatINR(i.amount_due)}</Td>
                <Td right>{formatINR(i.amount_received)}</Td>
                <Td right>{formatINR(i.balance)}</Td>
                <Td>
                  {t2wait ? <StatusPill tone="gray">Waiting for WCR / SO</StatusPill> : <StatusPill tone={st.tone}>{st.label}</StatusPill>}
                  {i.payer === "customer" && ["due", "overdue", "partially_paid"].includes(i.status) && (
                    <a href={wa(fillTemplate(tRem, { customer: cust?.name, amount: formatINR(i.balance), project: p?.project_code }))} target="_blank" rel="noreferrer" className="ml-2 text-[11px] text-solar hover:underline">Remind</a>
                  )}
                </Td>
              </tr>
            );
          })}
        </Table>
        <p className="mt-2 text-[12px] text-subtle">Subsidy is credited to the customer by the government and is never part of these receivables.</p>
      </Section>

      {canPay && outstanding > 0 && (
        <Section title="Record a receipt">
          <form action={recordReceipt} className="grid gap-3 md:grid-cols-6">
            <input type="hidden" name="project_id" value={projectId} />
            <input type="hidden" name="back" value={ret} />
            <div>
              <label className="label">Amount (₹) *</label>
              <input name="amount" inputMode="decimal" className="input tabular" required />
            </div>
            <div>
              <label className="label">Date</label>
              <input type="date" name="receipt_date" defaultValue={todayIST()} className="input" />
            </div>
            <div>
              <label className="label">Mode</label>
              <select name="mode" className="input">
                {Object.entries(RECEIPT_MODE).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Reference / UTR</label>
              <input name="reference" className="input" />
            </div>
            <div>
              <label className="label">Against</label>
              <select name="instalment_id" className="input">
                <option value="auto">Oldest due first</option>
                {rows.filter((i) => Number(i.balance) > 0).map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.description} ({formatINR(i.balance)})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end">
              <ConfirmSubmit message="Record this receipt?">Save receipt</ConfirmSubmit>
            </div>
          </form>
        </Section>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Receipts">
          <ul className="divide-y divide-line text-[13px]">
            {(receipts ?? []).map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <a href={`/print/receipt/${r.id}`} target="_blank" className="text-primary hover:underline">
                  <Mono>{r.receipt_no}</Mono>
                </a>
                <span className="text-subtle">
                  {formatDate(r.receipt_date)} · {RECEIPT_MODE[r.mode]} {r.reference ? `· ${r.reference}` : ""}
                </span>
                <span className="tabular font-semibold">{formatINR(r.amount)}</span>
                <a href={wa(fillTemplate(tRcpt, { customer: cust?.name, amount: formatINR(r.amount), receipt: r.receipt_no, date: formatDate(r.receipt_date) }))} target="_blank" rel="noreferrer" className="text-[12px] text-solar hover:underline">WhatsApp</a>
              </li>
            ))}
            {!receipts?.length && <li className="py-2 text-subtle">No receipts yet.</li>}
          </ul>
        </Section>

        <Section title="Final GST invoice">
          {invoice ? (
            <div className="flex items-center justify-between text-[13px]">
              <a href={`/print/invoice/${invoice.id}`} target="_blank" className="text-primary hover:underline">
                <Mono>{invoice.invoice_no}</Mono>
              </a>
              <span>{formatDate(invoice.invoice_date)}</span>
              <span className="tabular font-semibold">{formatINR(invoice.total_value)}</span>
              <a href={wa(fillTemplate(tInv, { customer: cust?.name, invoice: invoice.invoice_no, amount: formatINR(invoice.total_value), balance: formatINR(outstanding) }))} target="_blank" rel="noreferrer" className="text-[12px] text-solar hover:underline">WhatsApp</a>
            </div>
          ) : (
            <>
              <p className="mb-3 text-[13px] text-subtle">
                One lump-sum invoice per project, usually at commissioning. It lists supplied items with serial numbers from the GRNs, without
                item prices.
              </p>
              {canPay && (
                <form action={createInvoice}>
                  <input type="hidden" name="project_id" value={projectId} />
                  <input type="hidden" name="back" value={ret} />
                  <ConfirmSubmit message="Issue the final tax invoice now? The number cannot be changed later.">
                    Issue invoice{p?.commissioning_date ? "" : " (not commissioned yet)"}
                  </ConfirmSubmit>
                </form>
              )}
            </>
          )}
        </Section>
      </div>

      {loan && (
        <Section title={`Bank loan · ${(loan.financier as { name: string } | null)?.name ?? ""}`} actions={<StatusPill tone={pill(LOAN_STATUS, loan.status).tone}>{pill(LOAN_STATUS, loan.status).label}</StatusPill>}>
          <form action={saveLoan} className="grid gap-3 md:grid-cols-4">
            <input type="hidden" name="project_id" value={projectId} />
            <input type="hidden" name="back" value={ret} />
            {(
              [
                ["financier_id", "Financier", "fin"],
                ["status", "Status", "status"],
                ["loan_type", "Loan type"],
                ["applied_date", "Applied date", "date"],
                ["requested_amount", "Requested (₹)"],
                ["documents_pending", "Documents pending"],
                ["sanction_date", "Sanction date", "date"],
                ["sanction_amount", "Sanctioned (₹)"],
                ["tranche1_date", "Tranche 1 date", "date"],
                ["tranche1_amount", "Tranche 1 (₹)"],
                ["tranche1_utr", "Tranche 1 UTR"],
                ["tranche2_date", "Tranche 2 date", "date"],
                ["tranche2_amount", "Tranche 2 (₹)"],
                ["tranche2_utr", "Tranche 2 UTR"],
                ["rejection_reason", "Rejection reason"],
              ] as [string, string, string?][]
            ).map(([name, label, type]) => {
              const v = (loan as Record<string, unknown>)[name];
              return (
                <div key={name}>
                  <label className="label">{label}</label>
                  {type === "fin" ? (
                    <select name={name} defaultValue={String(v ?? "")} className="input">
                      {(financiers ?? []).map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  ) : type === "status" ? (
                    <select name={name} defaultValue={String(v ?? "")} className="input">
                      {Object.entries(LOAN_STATUS).map(([k, s]) => (
                        <option key={k} value={k}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input name={name} type={type ?? "text"} defaultValue={v == null ? "" : String(v)} className="input" disabled={name.startsWith("tranche2") && waitingWcr && !loan.tranche2_date} />
                  )}
                </div>
              );
            })}
            {waitingWcr && <p className="text-[12px] text-subtle md:col-span-4">Tranche 2: waiting for WCR / SO. It opens after net metering is recorded.</p>}
            {can(user, "payments", "edit") && (
              <div className="md:col-span-4">
                <SubmitButton>Save loan</SubmitButton>
              </div>
            )}
          </form>
          <p className="mt-2 text-[12px] text-subtle">
            Record the bank&apos;s money as a receipt too (mode “Bank disbursement”) so the instalment shows as paid. <Link href="#" className="hidden" />
          </p>
        </Section>
      )}
    </div>
  );
}

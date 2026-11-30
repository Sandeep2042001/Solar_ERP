import "server-only";
import { createClient } from "@/lib/supabase/server";
import { en } from "@/i18n/en";

export type Cell = string | number | null;
export type ReportResult = { columns: { key: string; label: string; money?: boolean; num?: boolean }[]; rows: Record<string, Cell>[]; note?: string };
type Ctx = { from: string; to: string };
type Def = { key: string; group: "Sales" | "Operations" | "Procurement" | "Money"; title: string; run: (c: Ctx) => Promise<ReportResult> };

const inRange = (d: string | null | undefined, c: Ctx) => !!d && d.slice(0, 10) >= c.from && d.slice(0, 10) <= c.to;
const sumBy = <T,>(list: T[], key: (t: T) => string, val: (t: T) => number) => {
  const m = new Map<string, number>();
  list.forEach((t) => m.set(key(t), (m.get(key(t)) ?? 0) + val(t)));
  return m;
};
const r2 = (n: number) => Math.round(n * 100) / 100;
const db = () => createClient();

export const REPORTS: Def[] = [
  // ----------------------------------------------------------------- Sales
  {
    key: "lead-sources", group: "Sales", title: "Lead source performance",
    run: async (c) => {
      const s = await db();
      const { data } = await s.from("leads").select("status, created_at, source:lead_sources(name)").eq("is_deleted", false);
      const rows = (data ?? []).filter((l) => inRange(l.created_at, c)) as unknown as { status: string; source: { name: string } }[];
      const m = new Map<string, { leads: number; won: number; lost: number }>();
      rows.forEach((l) => {
        const k = l.source?.name ?? "—";
        const v = m.get(k) ?? { leads: 0, won: 0, lost: 0 };
        v.leads++;
        if (l.status === "won") v.won++;
        if (l.status === "lost") v.lost++;
        m.set(k, v);
      });
      return {
        columns: [{ key: "source", label: "Source" }, { key: "leads", label: "Leads", num: true }, { key: "won", label: "Won", num: true }, { key: "lost", label: "Lost", num: true }, { key: "conv", label: "Conversion %", num: true }],
        rows: [...m].map(([source, v]) => ({ source, ...v, conv: v.leads ? r2((v.won / v.leads) * 100) : 0 })).sort((a, b) => b.leads - a.leads),
      };
    },
  },
  {
    key: "leaderboard", group: "Sales", title: "Salesperson leaderboard",
    run: async (c) => {
      const s = await db();
      const [{ data: leads }, { data: q }] = await Promise.all([
        s.from("leads").select("status, created_at, assignee:profiles!leads_assigned_to_fkey(full_name)").eq("is_deleted", false),
        s.from("quotations").select("status, accepted_at, grand_total, kwp, salesperson:profiles!quotations_salesperson_id_fkey(full_name)").eq("status", "accepted"),
      ]);
      const m = new Map<string, { leads: number; won: number; kw: number; value: number }>();
      const get = (k: string) => m.get(k) ?? { leads: 0, won: 0, kw: 0, value: 0 };
      ((leads ?? []) as unknown as { created_at: string; assignee: { full_name: string } }[]).filter((l) => inRange(l.created_at, c)).forEach((l) => {
        const v = get(l.assignee?.full_name ?? "—");
        v.leads++;
        m.set(l.assignee?.full_name ?? "—", v);
      });
      ((q ?? []) as unknown as { accepted_at: string; grand_total: number; kwp: number; salesperson: { full_name: string } }[]).filter((x) => inRange(x.accepted_at, c)).forEach((x) => {
        const k = x.salesperson?.full_name ?? "—";
        const v = get(k);
        v.won++;
        v.kw += Number(x.kwp);
        v.value += Number(x.grand_total);
        m.set(k, v);
      });
      return {
        columns: [{ key: "name", label: "Salesperson" }, { key: "leads", label: "New leads", num: true }, { key: "won", label: "Orders", num: true }, { key: "kw", label: "kW sold", num: true }, { key: "value", label: "Order value", money: true }],
        rows: [...m].map(([name, v]) => ({ name, ...v, kw: r2(v.kw) })).sort((a, b) => b.value - a.value),
      };
    },
  },
  {
    key: "pipeline", group: "Sales", title: "Pipeline value by stage",
    run: async () => {
      const s = await db();
      const { data } = await s.from("leads").select("id, status, monthly_bill, quotations(grand_total, status)").eq("is_deleted", false).in("status", ["new", "contacted", "survey_scheduled", "quote_sent", "negotiation"]);
      const m = new Map<string, { leads: number; value: number }>();
      ((data ?? []) as unknown as { status: keyof typeof en.lead.status; quotations: { grand_total: number; status: string }[] }[]).forEach((l) => {
        const k = en.lead.status[l.status];
        const v = m.get(k) ?? { leads: 0, value: 0 };
        v.leads++;
        v.value += Math.max(0, ...l.quotations.filter((q) => !["revised", "rejected"].includes(q.status)).map((q) => Number(q.grand_total)));
        m.set(k, v);
      });
      return { columns: [{ key: "stage", label: "Stage" }, { key: "leads", label: "Leads", num: true }, { key: "value", label: "Quoted value", money: true }], rows: [...m].map(([stage, v]) => ({ stage, ...v })), note: "Quoted value uses the latest open quotation of each lead." };
    },
  },
  {
    key: "quote-to-win", group: "Sales", title: "Quote-to-win",
    run: async (c) => {
      const s = await db();
      const { data } = await s.from("quotations").select("status, quote_date, grand_total").neq("status", "revised");
      const rows = (data ?? []).filter((q) => inRange(q.quote_date, c));
      const by = (st: string[]) => rows.filter((q) => st.includes(q.status));
      const total = rows.filter((q) => q.status !== "draft").length;
      const won = by(["accepted"]).length;
      return {
        columns: [{ key: "metric", label: "Metric" }, { key: "value", label: "Value", num: true }],
        rows: [
          { metric: "Quotations sent", value: total },
          { metric: "Accepted", value: won },
          { metric: "Rejected", value: by(["rejected"]).length },
          { metric: "Expired", value: by(["expired"]).length },
          { metric: "Win rate %", value: total ? r2((won / total) * 100) : 0 },
        ],
      };
    },
  },
  {
    key: "lost-reasons", group: "Sales", title: "Lost reasons",
    run: async (c) => {
      const s = await db();
      const { data } = await s.from("leads").select("lost_reason, updated_at").eq("status", "lost").eq("is_deleted", false);
      const m = sumBy((data ?? []).filter((l) => inRange(l.updated_at, c)), (l) => l.lost_reason ?? "—", () => 1);
      return { columns: [{ key: "reason", label: "Reason" }, { key: "count", label: "Leads", num: true }], rows: [...m].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count) };
    },
  },
  {
    key: "kw-sold", group: "Sales", title: "kW sold by month / district",
    run: async (c) => {
      const s = await db();
      const { data } = await s.from("projects").select("kwp, created_at, district, status").neq("status", "cancelled");
      const rows = (data ?? []).filter((p) => inRange(p.created_at, c));
      const m = new Map<string, { kw: number; projects: number }>();
      rows.forEach((p) => {
        const k = `${p.created_at.slice(0, 7)} · ${p.district ?? "—"}`;
        const v = m.get(k) ?? { kw: 0, projects: 0 };
        v.kw += Number(p.kwp);
        v.projects++;
        m.set(k, v);
      });
      return { columns: [{ key: "k", label: "Month · District" }, { key: "projects", label: "Projects", num: true }, { key: "kw", label: "kW", num: true }], rows: [...m].sort().map(([k, v]) => ({ k, ...v, kw: r2(v.kw) })) };
    },
  },
  // ----------------------------------------------------------------- Operations
  {
    key: "project-ageing", group: "Operations", title: "Project ageing & delays",
    run: async () => {
      const s = await db();
      const today = new Date().toISOString().slice(0, 10);
      const { data } = await s.from("projects").select("project_code, status, created_at, customer:customers(name), project_milestones(name, status, planned_date, sequence)").in("status", ["not_started", "in_progress", "on_hold", "commissioned"]);
      return {
        columns: [{ key: "code", label: "Project" }, { key: "customer", label: "Customer" }, { key: "status", label: "Status" }, { key: "age", label: "Days since order", num: true }, { key: "stage", label: "Current milestone" }, { key: "delayed", label: "Delayed" }],
        rows: ((data ?? []) as unknown as { project_code: string; status: string; created_at: string; customer: { name: string }; project_milestones: { name: string; status: string; planned_date: string | null; sequence: number }[] }[]).map((p) => {
          const ms = [...p.project_milestones].sort((a, b) => a.sequence - b.sequence);
          const cur = ms.find((m) => m.status !== "done");
          return { code: p.project_code, customer: p.customer?.name, status: p.status.replace(/_/g, " "), age: Math.floor((Date.now() - new Date(p.created_at).getTime()) / 86400000), stage: cur?.name ?? "Done", delayed: ms.some((m) => m.status !== "done" && m.planned_date && m.planned_date < today) ? "Yes" : "" };
        }).sort((a, b) => b.age - a.age),
      };
    },
  },
  {
    key: "milestone-bottlenecks", group: "Operations", title: "Milestone bottlenecks",
    run: async () => {
      const s = await db();
      const today = new Date().toISOString().slice(0, 10);
      const { data } = await s.from("project_milestones").select("name, sequence, status, planned_date, project:projects!inner(status)").in("project.status", ["not_started", "in_progress", "on_hold"]);
      const m = new Map<string, { open: number; late: number; seq: number }>();
      (data ?? []).filter((x) => x.status !== "done").forEach((x) => {
        const v = m.get(x.name) ?? { open: 0, late: 0, seq: x.sequence };
        v.open++;
        if (x.planned_date && x.planned_date < today) v.late++;
        m.set(x.name, v);
      });
      return { columns: [{ key: "name", label: "Milestone" }, { key: "open", label: "Open", num: true }, { key: "late", label: "Past planned date", num: true }], rows: [...m].sort((a, b) => a[1].seq - b[1].seq).map(([name, v]) => ({ name, open: v.open, late: v.late })) };
    },
  },
  {
    key: "survey-to-quote", group: "Operations", title: "Survey-to-quote conversion",
    run: async (c) => {
      const s = await db();
      const [{ data: sv }, { data: q }] = await Promise.all([s.from("surveys").select("lead_id, status, scheduled_at"), s.from("quotations").select("lead_id")]);
      const done = (sv ?? []).filter((x) => x.status === "completed" && inRange(x.scheduled_at, c));
      const quoted = new Set((q ?? []).map((x) => x.lead_id));
      const n = done.filter((x) => quoted.has(x.lead_id)).length;
      return { columns: [{ key: "metric", label: "Metric" }, { key: "value", label: "Value", num: true }], rows: [{ metric: "Surveys completed", value: done.length }, { metric: "Quoted after survey", value: n }, { metric: "Conversion %", value: done.length ? r2((n / done.length) * 100) : 0 }] };
    },
  },
  {
    key: "material-variance", group: "Operations", title: "Material variance by project",
    run: async () => {
      const s = await db();
      const [{ data }, { data: items }, { data: projects }] = await Promise.all([s.from("project_material_v").select("*"), s.from("items").select("id, name"), s.from("projects").select("id, project_code")]);
      return {
        columns: [{ key: "project", label: "Project" }, { key: "item", label: "Item" }, { key: "bom", label: "BOM", num: true }, { key: "received", label: "Received", num: true }, { key: "variance", label: "Variance %", num: true }],
        rows: (data ?? []).filter((m) => Number(m.received_qty) > 0).map((m) => ({
          project: (projects ?? []).find((p) => p.id === m.project_id)?.project_code ?? "",
          item: (items ?? []).find((i) => i.id === m.item_id)?.name ?? "",
          bom: Number(m.bom_qty),
          received: Number(m.received_qty),
          variance: Number(m.bom_qty) ? r2(((Number(m.received_qty) - Number(m.bom_qty)) / Number(m.bom_qty)) * 100) : 100,
        })).sort((a, b) => Math.abs(b.variance) - Math.abs(a.variance)),
      };
    },
  },
  // ----------------------------------------------------------------- Procurement
  {
    key: "po-register", group: "Procurement", title: "PO register",
    run: async (c) => {
      const s = await db();
      const { data } = await s.from("purchase_orders").select("po_no, po_date, status, subtotal, tax_total, grand_total, vendor:vendors(name), project:projects(project_code)").order("po_date");
      return {
        columns: [{ key: "po", label: "PO" }, { key: "date", label: "Date" }, { key: "vendor", label: "Vendor" }, { key: "project", label: "Project" }, { key: "status", label: "Status" }, { key: "taxable", label: "Taxable", money: true }, { key: "gst", label: "GST", money: true }, { key: "total", label: "Total", money: true }],
        rows: ((data ?? []) as unknown as { po_no: string; po_date: string; status: string; subtotal: number; tax_total: number; grand_total: number; vendor: { name: string }; project: { project_code: string } }[]).filter((p) => inRange(p.po_date, c)).map((p) => ({ po: p.po_no, date: p.po_date, vendor: p.vendor?.name, project: p.project?.project_code, status: p.status.replace(/_/g, " "), taxable: Number(p.subtotal), gst: Number(p.tax_total), total: Number(p.grand_total) })),
      };
    },
  },
  {
    key: "vendor-purchases", group: "Procurement", title: "Vendor-wise purchases",
    run: async (c) => {
      const s = await db();
      const { data } = await s.from("purchase_orders").select("po_date, grand_total, status, vendor:vendors(name)").not("status", "in", "(draft,cancelled)");
      const m = sumBy(((data ?? []) as unknown as { po_date: string; grand_total: number; vendor: { name: string } }[]).filter((p) => inRange(p.po_date, c)), (p) => p.vendor?.name ?? "—", (p) => Number(p.grand_total));
      return { columns: [{ key: "vendor", label: "Vendor" }, { key: "value", label: "PO value", money: true }], rows: [...m].map(([vendor, value]) => ({ vendor, value })).sort((a, b) => b.value - a.value) };
    },
  },
  {
    key: "pending-deliveries", group: "Procurement", title: "Pending deliveries (PO − GRN)",
    run: async () => {
      const s = await db();
      const { data } = await s.from("po_lines").select("quantity, item:items(name), po:purchase_orders!inner(po_no, status, delivery_date, vendor:vendors(name)), grn_lines(quantity)").in("po.status", ["approved", "sent", "partially_received"]);
      return {
        columns: [{ key: "po", label: "PO" }, { key: "vendor", label: "Vendor" }, { key: "due", label: "Due" }, { key: "item", label: "Item" }, { key: "ordered", label: "Ordered", num: true }, { key: "received", label: "Received", num: true }, { key: "pending", label: "Pending", num: true }],
        rows: ((data ?? []) as unknown as { quantity: number; item: { name: string }; po: { po_no: string; delivery_date: string | null; vendor: { name: string } }; grn_lines: { quantity: number }[] }[]).map((l) => {
          const rec = l.grn_lines.reduce((a, g) => a + Number(g.quantity), 0);
          return { po: l.po.po_no, vendor: l.po.vendor?.name, due: l.po.delivery_date, item: l.item?.name, ordered: Number(l.quantity), received: rec, pending: Number(l.quantity) - rec };
        }).filter((r) => r.pending > 0),
      };
    },
  },
  {
    key: "leftovers", group: "Procurement", title: "Leftover material",
    run: async () => {
      const s = await db();
      const { data } = await s.from("leftovers").select("quantity, action, debit_note_ref, item:items(name), project:projects!leftovers_project_id_fkey(project_code)");
      return { columns: [{ key: "project", label: "Project" }, { key: "item", label: "Item" }, { key: "qty", label: "Qty", num: true }, { key: "action", label: "Action" }], rows: ((data ?? []) as unknown as { quantity: number; action: string | null; item: { name: string }; project: { project_code: string } }[]).map((l) => ({ project: l.project?.project_code, item: l.item?.name, qty: Number(l.quantity), action: (l.action ?? "pending").replace(/_/g, " ") })) };
    },
  },
  {
    key: "serials", group: "Procurement", title: "Serial-number history",
    run: async () => {
      const s = await db();
      const { data } = await s.from("serial_numbers").select("serial, created_at, item:items(name), project:projects(project_code), customer:customers(name)").order("created_at", { ascending: false }).limit(1000);
      return { columns: [{ key: "serial", label: "Serial" }, { key: "item", label: "Item" }, { key: "project", label: "Project" }, { key: "customer", label: "Customer" }, { key: "date", label: "Received" }], rows: ((data ?? []) as unknown as { serial: string; created_at: string; item: { name: string }; project: { project_code: string }; customer: { name: string } | null }[]).map((x) => ({ serial: x.serial, item: x.item?.name, project: x.project?.project_code, customer: x.customer?.name ?? "", date: x.created_at.slice(0, 10) })) };
    },
  },
  // ----------------------------------------------------------------- Money
  {
    key: "receivables", group: "Money", title: "Receivables by payer",
    run: async () => {
      const s = await db();
      const { data } = await s.from("instalments_v").select("description, payer, due_date, balance, status, project:projects(project_code, customer:customers(name))").gt("balance", 0);
      const rows = ((data ?? []) as unknown as { description: string; payer: string; due_date: string | null; balance: number; status: string; project: { project_code: string; customer: { name: string } } }[]).map((i) => ({ project: i.project?.project_code, customer: i.project?.customer?.name, instalment: i.description, payer: i.payer, due: i.due_date, status: i.status.replace(/_/g, " "), balance: Number(i.balance) }));
      return { columns: [{ key: "project", label: "Project" }, { key: "customer", label: "Customer" }, { key: "instalment", label: "Instalment" }, { key: "payer", label: "Payer" }, { key: "due", label: "Due" }, { key: "status", label: "Status" }, { key: "balance", label: "Balance", money: true }], rows, note: "Total equals the sum of open instalments. Subsidy is never included." };
    },
  },
  {
    key: "collections", group: "Money", title: "Collections",
    run: async (c) => {
      const s = await db();
      const { data } = await s.from("receipts").select("receipt_no, receipt_date, mode, reference, amount, project:projects(project_code, customer:customers(name))").eq("is_deleted", false).order("receipt_date");
      return { columns: [{ key: "no", label: "Receipt" }, { key: "date", label: "Date" }, { key: "project", label: "Project" }, { key: "customer", label: "Customer" }, { key: "mode", label: "Mode" }, { key: "amount", label: "Amount", money: true }], rows: ((data ?? []) as unknown as { receipt_no: string; receipt_date: string; mode: string; amount: number; project: { project_code: string; customer: { name: string } } }[]).filter((r) => inRange(r.receipt_date, c)).map((r) => ({ no: r.receipt_no, date: r.receipt_date, project: r.project?.project_code, customer: r.project?.customer?.name, mode: r.mode, amount: Number(r.amount) })) };
    },
  },
  {
    key: "subsidy-pipeline", group: "Money", title: "Subsidy pipeline",
    run: async () => {
      const s = await db();
      const { data } = await s.from("subsidies").select("stage, expected_amount, credited_amount");
      const m = new Map<string, { n: number; expected: number; credited: number }>();
      (data ?? []).forEach((x) => {
        const v = m.get(x.stage) ?? { n: 0, expected: 0, credited: 0 };
        v.n++;
        v.expected += Number(x.expected_amount);
        v.credited += Number(x.credited_amount ?? 0);
        m.set(x.stage, v);
      });
      return { columns: [{ key: "stage", label: "Stage" }, { key: "n", label: "Projects", num: true }, { key: "expected", label: "Expected subsidy", money: true }, { key: "credited", label: "Credited to customers", money: true }], rows: [...m].map(([stage, v]) => ({ stage: stage.replace(/_/g, " "), ...v })), note: "Tracked for customers. Not company money." };
    },
  },
  {
    key: "loan-pipeline", group: "Money", title: "Loan pipeline",
    run: async () => {
      const s = await db();
      const { data } = await s.from("loans").select("status, requested_amount, sanction_amount, tranche1_amount, tranche2_amount");
      const m = new Map<string, Record<string, number>>();
      (data ?? []).forEach((l) => {
        const v = m.get(l.status) ?? { n: 0, requested: 0, sanctioned: 0, t1: 0, t2: 0 };
        v.n++;
        v.requested += Number(l.requested_amount ?? 0);
        v.sanctioned += Number(l.sanction_amount ?? 0);
        v.t1 += Number(l.tranche1_amount ?? 0);
        v.t2 += Number(l.tranche2_amount ?? 0);
        m.set(l.status, v);
      });
      return { columns: [{ key: "status", label: "Status" }, { key: "n", label: "Loans", num: true }, { key: "requested", label: "Requested", money: true }, { key: "sanctioned", label: "Sanctioned", money: true }, { key: "t1", label: "Tranche 1", money: true }, { key: "t2", label: "Tranche 2", money: true }], rows: [...m].map(([status, v]) => ({ status: status.replace(/_/g, " "), ...v })) };
    },
  },
  {
    key: "payables", group: "Money", title: "Vendor payables ageing",
    run: async () => {
      const s = await db();
      const { data } = await s.from("vendor_bills").select("bill_no, bill_date, total_amount, tds_amount, paid_amount, status, vendor:vendors(name)").neq("status", "paid").eq("is_deleted", false);
      return { columns: [{ key: "vendor", label: "Vendor" }, { key: "bill", label: "Bill" }, { key: "date", label: "Bill date" }, { key: "age", label: "Days", num: true }, { key: "balance", label: "Balance", money: true }], rows: ((data ?? []) as unknown as { bill_no: string; bill_date: string; total_amount: number; tds_amount: number; paid_amount: number; vendor: { name: string } }[]).map((b) => ({ vendor: b.vendor?.name, bill: b.bill_no, date: b.bill_date, age: Math.floor((Date.now() - new Date(b.bill_date).getTime()) / 86400000), balance: Number(b.total_amount) - Number(b.tds_amount) - Number(b.paid_amount) })).sort((a, b) => b.age - a.age) };
    },
  },
  {
    key: "gst", group: "Money", title: "GST summary (output and input)",
    run: async (c) => {
      const s = await db();
      const [{ data: inv }, { data: bills }] = await Promise.all([s.from("invoices").select("invoice_date, taxable_value, cgst, sgst, igst"), s.from("vendor_bills").select("bill_date, taxable_amount, gst_amount").eq("is_deleted", false)]);
      const out = (inv ?? []).filter((i) => inRange(i.invoice_date, c));
      const inp = (bills ?? []).filter((b) => inRange(b.bill_date, c));
      const t = (a: Record<string, unknown>[], k: string) => r2(a.reduce((x, r) => x + Number(r[k] ?? 0), 0));
      return {
        columns: [{ key: "k", label: "" }, { key: "taxable", label: "Taxable", money: true }, { key: "cgst", label: "CGST", money: true }, { key: "sgst", label: "SGST", money: true }, { key: "igst", label: "IGST", money: true }, { key: "total", label: "Total GST", money: true }],
        rows: [
          { k: "Output (invoices)", taxable: t(out, "taxable_value"), cgst: t(out, "cgst"), sgst: t(out, "sgst"), igst: t(out, "igst"), total: r2(t(out, "cgst") + t(out, "sgst") + t(out, "igst")) },
          { k: "Input (vendor bills)", taxable: t(inp, "taxable_amount"), cgst: null, sgst: null, igst: null, total: t(inp, "gst_amount") },
        ],
        note: "GST treatment on the final invoice is to be confirmed with the client's CA.",
      };
    },
  },
  {
    key: "project-pl", group: "Money", title: "Project P&L",
    run: async () => {
      const s = await db();
      const { data } = await s.from("project_pl_v").select("*");
      return {
        columns: [{ key: "code", label: "Project" }, { key: "status", label: "Status" }, { key: "revenue", label: "Revenue", money: true }, { key: "material", label: "Material", money: true }, { key: "labour", label: "Labour", money: true }, { key: "transport", label: "Transport", money: true }, { key: "other", label: "Other", money: true }, { key: "margin", label: "Margin", money: true }, { key: "pct", label: "Margin %", num: true }],
        rows: (data ?? []).map((p) => {
          const cost = Number(p.material) + Number(p.labour) + Number(p.transport) + Number(p.other);
          const margin = Number(p.revenue) - cost;
          return { code: p.project_code, status: p.status, revenue: Number(p.revenue), material: Number(p.material), labour: Number(p.labour), transport: Number(p.transport), other: Number(p.other), margin: r2(margin), pct: Number(p.revenue) ? r2((margin / Number(p.revenue)) * 100) : 0 };
        }),
      };
    },
  },
];

export function findReport(key: string) {
  return REPORTS.find((r) => r.key === key) ?? REPORTS[0];
}

export function toCSV(res: ReportResult): string {
  const esc = (v: Cell) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [res.columns.map((c) => esc(c.label)).join(","), ...res.rows.map((r) => res.columns.map((c) => esc(r[c.key])).join(","))].join("\r\n");
}

import type { Tone } from "@/components/ui";

type Map = Record<string, { label: string; tone: Tone }>;

export const SURVEY_STATUS: Map = {
  scheduled: { label: "Scheduled", tone: "blue" },
  in_progress: { label: "In progress", tone: "amber" },
  completed: { label: "Completed", tone: "green" },
  cancelled: { label: "Cancelled", tone: "gray" },
};

export const QUOTE_STATUS: Map = {
  draft: { label: "Draft", tone: "gray" },
  pending_approval: { label: "Pending approval", tone: "amber" },
  sent: { label: "Sent", tone: "blue" },
  negotiation: { label: "Negotiation", tone: "amber" },
  accepted: { label: "Accepted", tone: "green" },
  rejected: { label: "Lost", tone: "red" },
  expired: { label: "Expired", tone: "red" },
  revised: { label: "Revised", tone: "gray" },
};

export const PROJECT_STATUS: Map = {
  not_started: { label: "Not started", tone: "gray" },
  in_progress: { label: "In progress", tone: "amber" },
  on_hold: { label: "On hold", tone: "red" },
  commissioned: { label: "Commissioned", tone: "blue" },
  closed: { label: "Closed", tone: "green" },
  cancelled: { label: "Cancelled", tone: "gray" },
};

export const MILESTONE_STATUS: Map = {
  pending: { label: "Pending", tone: "gray" },
  in_progress: { label: "In progress", tone: "amber" },
  done: { label: "Done", tone: "green" },
};

export const SUBSIDY_STAGE: Map = {
  registered: { label: "Registered", tone: "gray" },
  feasibility_approved: { label: "Feasibility approved", tone: "blue" },
  installation_uploaded: { label: "Installation uploaded", tone: "blue" },
  wcr_submitted: { label: "WCR submitted", tone: "amber" },
  so_issued: { label: "SO issued", tone: "amber" },
  net_metering_done: { label: "Net metering done", tone: "green" },
  credited: { label: "Credited to customer", tone: "green" },
  not_applicable: { label: "Not applicable", tone: "gray" },
  rejected: { label: "Rejected", tone: "red" },
};

export const LOAN_STATUS: Map = {
  to_apply: { label: "To apply", tone: "gray" },
  applied: { label: "Applied", tone: "blue" },
  documents_pending: { label: "Documents pending", tone: "amber" },
  sanctioned: { label: "Sanctioned", tone: "blue" },
  tranche1_received: { label: "Tranche 1 received", tone: "amber" },
  fully_disbursed: { label: "Fully disbursed", tone: "green" },
  rejected: { label: "Rejected", tone: "red" },
};

export const INSTALMENT_STATUS: Map = {
  not_due: { label: "Not due", tone: "gray" },
  due: { label: "Due", tone: "amber" },
  partially_paid: { label: "Partially paid", tone: "amber" },
  paid: { label: "Paid", tone: "green" },
  overdue: { label: "Overdue", tone: "red" },
};

export const PR_STATUS: Map = {
  draft: { label: "Draft", tone: "gray" },
  submitted: { label: "Submitted", tone: "blue" },
  rfq_sent: { label: "RFQ sent", tone: "amber" },
  po_partial: { label: "PO partial", tone: "amber" },
  po_created: { label: "PO created", tone: "green" },
  cancelled: { label: "Cancelled", tone: "gray" },
};

export const PO_STATUS: Map = {
  draft: { label: "Draft", tone: "gray" },
  pending_approval: { label: "Pending approval", tone: "amber" },
  approved: { label: "Approved", tone: "blue" },
  sent: { label: "Sent", tone: "blue" },
  partially_received: { label: "Partially received", tone: "amber" },
  received: { label: "Received", tone: "green" },
  closed: { label: "Closed", tone: "green" },
  cancelled: { label: "Cancelled", tone: "gray" },
};

export const BILL_STATUS: Map = {
  draft: { label: "Draft", tone: "gray" },
  matched: { label: "Matched", tone: "blue" },
  mismatch: { label: "Mismatch", tone: "red" },
  approved: { label: "Approved", tone: "blue" },
  partially_paid: { label: "Partially paid", tone: "amber" },
  paid: { label: "Paid", tone: "green" },
};

export const TICKET_STATUS: Map = {
  open: { label: "Open", tone: "red" },
  in_progress: { label: "In progress", tone: "amber" },
  resolved: { label: "Resolved", tone: "green" },
  closed: { label: "Closed", tone: "gray" },
};

export const ISSUE_TYPE: Record<string, string> = {
  inverter_fault: "Inverter fault",
  panel_output_low: "Panel output low",
  physical_damage: "Physical damage",
  net_meter_issue: "Net meter issue",
  other: "Other",
};

export const CLAIM_STATUS: Map = {
  submitted: { label: "Submitted", tone: "blue" },
  approved: { label: "Approved", tone: "amber" },
  replaced: { label: "Replaced", tone: "green" },
  rejected: { label: "Rejected", tone: "red" },
  closed: { label: "Closed", tone: "gray" },
};

export const REPORT_STATUS: Map = {
  draft: { label: "Draft", tone: "gray" },
  submitted: { label: "Waiting for approval", tone: "amber" },
  approved: { label: "Approved", tone: "green" },
  changes_requested: { label: "Changes needed", tone: "red" },
};

export const PROOF_KINDS: [string, string, boolean][] = [
  ["panels", "Solar panels", true],
  ["inverter", "Inverter", true],
  ["meter", "Net meter", true],
  ["structure", "Mounting structure", false],
  ["acdb_dcdb", "ACDB / DCDB", false],
  ["earthing", "Earthing & lightning arrester", false],
  ["wiring", "Cabling / wiring", false],
  ["site", "Full site view", false],
  ["other", "Other", false],
];

export const PAYMENT_MODE: Record<string, string> = {
  self_funded: "Self-funded",
  bank_loan: "Bank loan",
  loan_margin: "Loan + margin money",
};

export const TRIGGER_LABEL: Record<string, string> = {
  on_order: "On order",
  on_milestone: "On milestone",
  on_loan_sanction: "On loan sanction",
  after_wcr_so: "After WCR & SO / net metering",
  fixed_date: "Fixed date",
};

export const RECEIPT_MODE: Record<string, string> = {
  cash: "Cash",
  upi: "UPI",
  cheque: "Cheque",
  neft_rtgs: "NEFT / RTGS",
  bank_disbursement: "Bank disbursement",
};

export const SYSTEM_TYPE: Record<string, string> = { on_grid: "On-grid", hybrid: "Hybrid", off_grid: "Off-grid" };

export function pill(map: Map, key: string | null | undefined) {
  return map[key ?? ""] ?? { label: key ?? "—", tone: "gray" as Tone };
}

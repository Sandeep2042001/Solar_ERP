import { z } from "zod";
import type { Tone } from "@/components/ui";
import { en } from "@/i18n/en";

export const LEAD_STATUSES = [
  "new",
  "contacted",
  "survey_scheduled",
  "quote_sent",
  "negotiation",
  "won",
  "lost",
  "junk",
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const OPEN_STATUSES: LeadStatus[] = ["new", "contacted", "survey_scheduled", "quote_sent", "negotiation"];
export const CLOSED_STATUSES: LeadStatus[] = ["won", "lost", "junk"];

export const STATUS_RANK: Record<LeadStatus, number> = {
  new: 1,
  contacted: 2,
  survey_scheduled: 3,
  quote_sent: 4,
  negotiation: 5,
  won: 6,
  lost: 0,
  junk: 0,
};

export const STATUS_TONE: Record<LeadStatus, Tone> = {
  new: "blue",
  contacted: "navy",
  survey_scheduled: "amber",
  quote_sent: "amber",
  negotiation: "amber",
  won: "green",
  lost: "red",
  junk: "gray",
};

export const statusLabel = (s: LeadStatus) => en.lead.status[s];

export type LeadRow = {
  id: string;
  customer_name: string;
  mobile: string;
  alt_mobile: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  district: string | null;
  state_code: string;
  pin: string | null;
  source_id: string;
  segment: "residential" | "commercial" | "industrial";
  monthly_bill: number | null;
  sanctioned_load_kw: number | null;
  discom_id: string | null;
  roof_ownership: string | null;
  roof_type: string | null;
  assigned_to: string;
  status: LeadStatus;
  follow_up_date: string | null;
  lost_reason: string | null;
  notes: string | null;
  whatsapp_consent: boolean;
  customer_id: string | null;
  created_at: string;
  created_by: string | null;
  is_deleted: boolean;
};

/** Which status moves a user may make by hand (database enforces the same rules). */
export function allowedNextStatuses(current: LeadStatus, isAdmin: boolean): LeadStatus[] {
  if (current === "won") return [];
  if (current === "lost" || current === "junk") return isAdmin ? ["contacted"] : [];
  const forward = OPEN_STATUSES.filter((s) => STATUS_RANK[s] > STATUS_RANK[current]);
  return [...forward, "lost", "junk"];
}

/** The one obvious next step for a lead (shown as the "next action" button). */
export function nextAction(status: LeadStatus, leadId: string, openQuoteId?: string | null): { label: string; to?: LeadStatus; href?: string } | null {
  // A sent / negotiation quotation can be accepted straight away.
  if ((status === "quote_sent" || status === "negotiation") && openQuoteId) {
    return { label: "Mark accepted", href: `/quotations/${openQuoteId}?accept=1` };
  }
  switch (status) {
    case "new":
      return { label: "Mark contacted", to: "contacted" };
    case "contacted":
      return { label: "Schedule survey", href: `/leads/${leadId}#schedule` };
    case "survey_scheduled":
      return { label: "Create quotation", href: `/quotations/new?lead=${leadId}` };
    case "quote_sent":
      return { label: "Start negotiation", to: "negotiation" };
    case "negotiation":
      return { label: "Open quotations", href: `/quotations?lead=${leadId}` };
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Validation (shared by the form, CSV import and server actions)
// ---------------------------------------------------------------------------
export function normalizeMobile(v: string): string {
  return v.trim().replace(/[\s-]/g, "").replace(/^(\+91|91|0)(?=[6-9]\d{9}$)/, "");
}

const mobile = z
  .string()
  .transform(normalizeMobile)
  .pipe(z.string().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number"));

const optMobile = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? normalizeMobile(v) : null))
  .refine((v) => v === null || /^[6-9]\d{9}$/.test(v), "Enter a valid 10-digit Indian mobile number");

const id = (msg: string) => z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, msg);

const optText = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : null));

const optNumber = z
  .union([z.string(), z.number()])
  .optional()
  .transform((v, ctx) => {
    if (v === undefined || v === "") return null;
    const n = Number(String(v).replace(/[₹,\s]/g, ""));
    if (!Number.isFinite(n) || n < 0) {
      ctx.addIssue({ code: "custom", message: "Enter a number of 0 or more" });
      return z.NEVER;
    }
    return n;
  });

export const leadSchema = z
  .object({
    customer_name: z.string().trim().min(2, "Customer name is required"),
    mobile,
    alt_mobile: optMobile,
    email: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : null))
      .refine((v) => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Enter a valid email"),
    address: optText,
    city: z.string().trim().min(2, "City is required"),
    district: optText,
    state_code: z.string().min(1, "State is required"),
    pin: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : null))
      .refine((v) => v === null || /^[1-9]\d{5}$/.test(v), "PIN must be 6 digits"),
    source_id: id("Lead source is required"),
    segment: z.enum(["residential", "commercial", "industrial"], { message: "Segment is required" }),
    monthly_bill: optNumber,
    sanctioned_load_kw: optNumber,
    discom_id: z
      .string()
      .optional()
      .transform((v) => (v ? v : null)),
    roof_ownership: z
      .enum(["owned", "rented", "shared", ""])
      .optional()
      .transform((v) => (v ? v : null)),
    roof_type: z
      .enum(["rcc", "tin_shed", "asbestos", "ground", "other", ""])
      .optional()
      .transform((v) => (v ? v : null)),
    assigned_to: id("Assign the lead to someone"),
    follow_up_date: z
      .string()
      .optional()
      .transform((v) => (v ? v : null)),
    notes: optText,
    whatsapp_consent: z
      .union([z.literal("on"), z.literal("true"), z.literal(""), z.boolean()])
      .optional()
      .transform((v) => v === "on" || v === "true" || v === true),
  })
  .refine((d) => d.follow_up_date, {
    path: ["follow_up_date"],
    message: "Every open lead needs a follow-up date",
  });

export type LeadInput = z.output<typeof leadSchema>;

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

/** Turns database errors into messages a user can act on. */
export function friendlyDbError(message: string): string {
  if (message.includes("row-level security")) return "You do not have permission to do this.";
  if (message.includes("leads_follow_up_required")) return "Every open lead needs a follow-up date.";
  if (message.includes("leads_lost_reason_required")) return "Enter a reason when marking a lead Lost.";
  if (message.includes("check constraint") && message.includes("mobile")) return "Enter a valid 10-digit mobile number.";
  return message;
}

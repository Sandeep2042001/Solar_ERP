import "server-only";
import { createClient } from "@/lib/supabase/server";

// One-tap WhatsApp messages. Admin edits the text in Settings → WhatsApp / email templates.
// Placeholders: {{customer}}, {{amount}}, {{date}}, {{project}}, {{link}} ... (whatever the caller passes).
export const DEFAULT_TEMPLATES: Record<string, string> = {
  lead_followup: "Namaste {{customer}}, this is {{company}} regarding your rooftop solar enquiry. When is a good time to talk?",
  quote_share: "Dear {{customer}}, your solar quotation {{quote}} for {{kw}} kW: total {{amount}}, expected subsidy {{subsidy}}, effective cost {{net}}. Valid till {{date}}. - {{company}}",
  invoice_share: "Dear {{customer}}, your tax invoice {{invoice}} for {{amount}} is ready. Balance due: {{balance}}. - {{company}}",
  receipt_share: "Dear {{customer}}, we have received {{amount}} (receipt {{receipt}}) on {{date}}. Thank you! - {{company}}",
  milestone_update: "Dear {{customer}}, update on your solar project {{project}}: {{milestone}} is complete. - {{company}}",
  ticket_technician: "Service ticket {{ticket}}: {{issue}}. Customer {{customer}} ({{mobile}}), {{address}}. Visit: {{date}}.",
  payment_reminder: "Dear {{customer}}, a payment of {{amount}} for your solar project {{project}} is due. Please pay at the earliest. - {{company}}",
};

export async function getTemplate(event: string): Promise<string> {
  const supabase = await createClient();
  const [{ data }, { data: c }] = await Promise.all([
    supabase.from("message_templates").select("body").eq("event", event).eq("channel", "whatsapp").eq("is_active", true).maybeSingle(),
    supabase.from("company_profile").select("name").eq("id", 1).maybeSingle(),
  ]);
  return (data?.body ?? DEFAULT_TEMPLATES[event] ?? "").replaceAll("{{company}}", c?.name ?? "");
}

export function fillTemplate(tpl: string, vars: Record<string, string | number | null | undefined>): string {
  return tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (vars[k] === null || vars[k] === undefined ? "" : String(vars[k]))).replace(/\s{2,}/g, " ").trim();
}

-- =====================================================================
-- Solar EPC ERP · 017 Default WhatsApp templates (editable in Settings)
-- Placeholders in {{double_braces}} are filled in by the app.
-- =====================================================================
insert into public.message_templates (event, channel, body) values
  ('lead_followup', 'whatsapp', 'Namaste {{customer}}, this is {{company}} regarding your rooftop solar enquiry. When is a good time to talk?'),
  ('quote_share', 'whatsapp', 'Dear {{customer}}, your solar quotation {{quote}} for {{kw}} kW: total {{amount}}, expected subsidy {{subsidy}}, effective cost {{net}}. Valid till {{date}}. - {{company}}'),
  ('invoice_share', 'whatsapp', 'Dear {{customer}}, your tax invoice {{invoice}} for {{amount}} is ready. Balance due: {{balance}}. - {{company}}'),
  ('receipt_share', 'whatsapp', 'Dear {{customer}}, we have received {{amount}} (receipt {{receipt}}) on {{date}}. Thank you! - {{company}}'),
  ('milestone_update', 'whatsapp', 'Dear {{customer}}, update on your solar project {{project}}: {{milestone}} is complete. - {{company}}'),
  ('ticket_technician', 'whatsapp', 'Service ticket {{ticket}}: {{issue}}. Customer {{customer}} ({{mobile}}), {{address}}. Visit: {{date}}.'),
  ('payment_reminder', 'whatsapp', 'Dear {{customer}}, a payment of {{amount}} for your solar project {{project}} is due. Please pay at the earliest. - {{company}}')
on conflict (event, channel) do nothing;

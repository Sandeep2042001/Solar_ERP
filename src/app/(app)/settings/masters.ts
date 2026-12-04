// Masters editable from Settings, without code changes (spec 12, 16).
export type Col = { key: string; label: string; type?: "text" | "number" | "bool" | "select" | "textarea" | "date"; options?: [string, string][]; width?: string };
export type Master = { table: string; title: string; order: string; cols: Col[]; hint?: string };

const ITEM_CATS: [string, string][] = ["panel", "inverter", "battery", "structure", "dc_cable", "ac_cable", "acdb", "dcdb", "earthing", "lightning_arrestor", "connector", "net_meter", "labour", "transport", "other"].map((c) => [c, c.replace(/_/g, " ")]);

export const MASTERS: Record<string, Master> = {
  items: {
    table: "items", title: "Items", order: "category",
    cols: [
      { key: "code", label: "Code", width: "w-28" }, { key: "name", label: "Name" }, { key: "make", label: "Make", width: "w-28" },
      { key: "category", label: "Category", type: "select", options: ITEM_CATS }, { key: "unit", label: "Unit", width: "w-20" },
      { key: "hsn", label: "HSN", width: "w-24" }, { key: "gst_rate", label: "GST %", type: "number", width: "w-20" },
      { key: "standard_rate", label: "Std rate ₹", type: "number", width: "w-28" }, { key: "is_serialised", label: "Serial no.", type: "bool" },
      { key: "is_dcr", label: "DCR", type: "bool" }, { key: "product_warranty_years", label: "Warranty yrs", type: "number", width: "w-16" },
      { key: "performance_warranty_years", label: "Perf. yrs", type: "number", width: "w-16" }, { key: "reorder_level", label: "Reorder", type: "number", width: "w-16" },
      { key: "is_active", label: "Active", type: "bool" },
    ],
  },
  lead_sources: { table: "lead_sources", title: "Lead sources", order: "sort_order", cols: [{ key: "name", label: "Name" }, { key: "sort_order", label: "Order", type: "number", width: "w-20" }, { key: "is_active", label: "Active", type: "bool" }] },
  financiers: { table: "financiers", title: "Financiers (banks)", order: "name", cols: [{ key: "name", label: "Name" }, { key: "contact_name", label: "Contact" }, { key: "mobile", label: "Mobile" }, { key: "email", label: "Email" }, { key: "is_active", label: "Active", type: "bool" }] },
  states: { table: "states", title: "States", order: "name", hint: "Code = GST state code (Rajasthan 08).", cols: [{ key: "code", label: "GST code", width: "w-20" }, { key: "name", label: "Name" }, { key: "is_active", label: "Active", type: "bool" }] },
  districts: { table: "districts", title: "Districts", order: "name", cols: [{ key: "state_code", label: "State code", width: "w-24" }, { key: "name", label: "Name" }, { key: "is_active", label: "Active", type: "bool" }] },
  discoms: { table: "discoms", title: "DISCOMs", order: "code", cols: [{ key: "state_code", label: "State code", width: "w-24" }, { key: "code", label: "Code", width: "w-28" }, { key: "name", label: "Name" }, { key: "is_active", label: "Active", type: "bool" }] },
  central_subsidy_slabs: {
    table: "central_subsidy_slabs", title: "Central subsidy slabs (PM Surya Ghar)", order: "from_kw",
    hint: "Subsidy = sum over slabs of (kW in slab × rate), capped at the max amount.",
    cols: [{ key: "segment", label: "Segment", width: "w-28" }, { key: "from_kw", label: "From kW", type: "number", width: "w-20" }, { key: "to_kw", label: "To kW", type: "number", width: "w-20" }, { key: "rate_per_kw", label: "₹ per kW", type: "number" }, { key: "max_amount", label: "Max ₹", type: "number" }, { key: "valid_from", label: "Valid from", type: "date" }, { key: "is_active", label: "Active", type: "bool" }],
  },
  state_subsidy_rules: {
    table: "state_subsidy_rules", title: "State subsidy rules", order: "state_code",
    cols: [{ key: "state_code", label: "State code", width: "w-24" }, { key: "segment", label: "Segment", width: "w-28" }, { key: "rate_per_kw", label: "₹ per kW", type: "number" }, { key: "max_amount", label: "Cap ₹", type: "number" }, { key: "valid_from", label: "Valid from", type: "date" }, { key: "is_active", label: "Active", type: "bool" }],
  },
  milestone_template: {
    table: "milestone_template", title: "Milestone template", order: "sequence",
    hint: "Used for new projects. Keep the codes material_received and commissioning: rules depend on them.",
    cols: [{ key: "sequence", label: "#", type: "number", width: "w-16" }, { key: "code", label: "Code", width: "w-40" }, { key: "name", label: "Name" }, { key: "proof_required", label: "Photo needed", type: "bool" }, { key: "is_active", label: "Active", type: "bool" }],
  },
  message_templates: {
    table: "message_templates", title: "WhatsApp / email templates", order: "event",
    hint: "Use {customer}, {amount}, {date}, {link} as placeholders.",
    cols: [{ key: "event", label: "Event", width: "w-40" }, { key: "channel", label: "Channel", type: "select", options: [["whatsapp", "WhatsApp"], ["email", "Email"], ["in_app", "In-app"]] }, { key: "subject", label: "Subject" }, { key: "body", label: "Message", type: "textarea" }, { key: "is_active", label: "Active", type: "bool" }],
  },
  terms_templates: {
    table: "terms_templates", title: "Terms & conditions", order: "kind",
    cols: [{ key: "kind", label: "For", type: "select", options: [["quotation", "Quotation"], ["po", "Purchase order"], ["invoice", "Invoice"], ["warranty", "Warranty"]] }, { key: "name", label: "Name" }, { key: "body", label: "Text", type: "textarea" }, { key: "is_default", label: "Default", type: "bool" }],
  },
  instalment_templates: {
    table: "instalment_templates", title: "Instalment templates", order: "name",
    hint: "Optional shortcuts. Lines as JSON: [{\"name\":\"Advance\",\"payer\":\"customer\",\"mode\":\"percent\",\"value\":30,\"trigger\":\"on_order\"}]",
    cols: [{ key: "name", label: "Name" }, { key: "lines", label: "Lines (JSON)", type: "textarea" }, { key: "is_active", label: "Active", type: "bool" }],
  },
};

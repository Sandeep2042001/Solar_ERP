// All UI labels live here so Hindi (hi.ts) can be added later without code changes.
// Usage: t("nav.leads")

export const en = {
  app: {
    name: "Padmanaabh Solar ERP",
    tagline: "Enquiry to closure, one Project ID",
  },
  nav: {
    dashboard: "Dashboard",
    leads: "Leads",
    surveys: "Surveys & BOM",
    quotations: "Quotations",
    projects: "Projects",
    procurement: "Purchase",
    vendors: "Vendors",
    grn: "Site material",
    subsidy: "Subsidy & DISCOM",
    payments: "Payments & loans",
    vendorBills: "Vendor bills",
    reports: "Reports",
    inventory: "Inventory",
    installation: "Installation proof",
    afterSales: "After-sales",
    attendance: "Attendance",
    help: "User guide",
    notifications: "Notifications",
    settings: "Settings",
    users: "Users",
    roles: "Roles & permissions",
  },
  common: {
    save: "Save",
    saving: "Saving…",
    cancel: "Cancel",
    edit: "Edit",
    search: "Search",
    filter: "Filter",
    clear: "Clear",
    export: "Export CSV",
    import: "Import CSV",
    actions: "Actions",
    noRecords: "No records found",
    comingSoon: "This module is part of Phase 1 and will be built next.",
    signOut: "Sign out",
    all: "All",
  },
  lead: {
    title: "Leads",
    new: "New lead",
    board: "Board",
    list: "List",
    customerName: "Customer name",
    mobile: "Mobile",
    altMobile: "Alternate mobile",
    email: "Email",
    address: "Address",
    city: "City",
    district: "District",
    state: "State",
    pin: "PIN",
    source: "Lead source",
    segment: "Segment",
    monthlyBill: "Monthly electricity bill (₹)",
    sanctionedLoad: "Sanctioned load (kW)",
    discom: "DISCOM",
    roofOwnership: "Roof ownership",
    roofType: "Roof type",
    assignedTo: "Assigned to",
    followUp: "Follow-up date",
    lostReason: "Lost reason",
    notes: "Notes",
    status: {
      new: "New",
      contacted: "Contacted",
      survey_scheduled: "Survey Scheduled",
      quote_sent: "Quote Sent",
      negotiation: "Negotiation",
      won: "Accepted",
      lost: "Lost",
      junk: "Junk",
    },
    segments: { residential: "Residential", commercial: "Commercial", industrial: "Industrial" },
    roofOwnerships: { owned: "Owned", rented: "Rented", shared: "Shared" },
    roofTypes: { rcc: "RCC", tin_shed: "Tin shed", asbestos: "Asbestos", ground: "Ground mount", other: "Other" },
  },
} as const;

type Dict = typeof en;

type Paths<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Paths<T[K], `${P}${K}.`>;
}[keyof T & string];

export type TKey = Paths<Dict>;

export function t(key: TKey): string {
  let cur: unknown = en;
  for (const part of key.split(".")) cur = (cur as Record<string, unknown>)?.[part];
  return typeof cur === "string" ? cur : key;
}

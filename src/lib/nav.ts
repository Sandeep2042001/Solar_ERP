import type { ModuleKey } from "@/lib/permissions";
import type { TKey } from "@/i18n/en";

export type NavItem = {
  href: string;
  label: TKey;
  icon: string; // lucide icon name, resolved in the sidebar
  module?: ModuleKey; // hidden when the user cannot view this module
  adminOnly?: boolean;
  ready?: boolean; // built already (others show a "coming next" page)
};

export const NAV_SECTIONS: { title?: string; items: NavItem[] }[] = [
  {
    items: [{ href: "/", label: "nav.dashboard", icon: "LayoutDashboard", ready: true }],
  },
  {
    title: "Sales",
    items: [
      { href: "/leads", label: "nav.leads", icon: "Users", module: "leads", ready: true },
      { href: "/surveys", label: "nav.surveys", icon: "ClipboardList", module: "survey" },
      { href: "/quotations", label: "nav.quotations", icon: "FileText", module: "quotation" },
    ],
  },
  {
    title: "Execution",
    items: [
      { href: "/projects", label: "nav.projects", icon: "SunMedium", module: "projects" },
      { href: "/purchase", label: "nav.procurement", icon: "ShoppingCart", module: "procurement" },
      { href: "/vendors", label: "nav.vendors", icon: "Building2", module: "procurement" },
      { href: "/site-material", label: "nav.grn", icon: "PackageCheck", module: "grn" },
      { href: "/subsidy", label: "nav.subsidy", icon: "Landmark", module: "subsidy" },
    ],
  },
  {
    title: "Money",
    items: [
      { href: "/payments", label: "nav.payments", icon: "IndianRupee", module: "payments" },
      { href: "/vendor-bills", label: "nav.vendorBills", icon: "Receipt", module: "vendor_bills" },
      { href: "/reports", label: "nav.reports", icon: "BarChart3", module: "reports" },
    ],
  },
  {
    title: "Admin",
    items: [
      { href: "/settings/users", label: "nav.users", icon: "UserCog", adminOnly: true, ready: true },
      { href: "/settings/roles", label: "nav.roles", icon: "ShieldCheck", adminOnly: true, ready: true },
      { href: "/settings", label: "nav.settings", icon: "Settings", module: "settings" },
    ],
  },
];

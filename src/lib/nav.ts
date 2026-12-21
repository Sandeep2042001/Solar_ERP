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
      { href: "/surveys", label: "nav.surveys", icon: "ClipboardList", module: "survey", ready: true },
      { href: "/quotations", label: "nav.quotations", icon: "FileText", module: "quotation", ready: true },
    ],
  },
  {
    title: "Execution",
    items: [
      { href: "/projects", label: "nav.projects", icon: "SunMedium", module: "projects", ready: true },
      { href: "/installation-approvals", label: "nav.installation", icon: "CameraCheck", module: "installation", ready: true },
      { href: "/purchase", label: "nav.procurement", icon: "ShoppingCart", module: "procurement", ready: true },
      { href: "/vendors", label: "nav.vendors", icon: "Building2", module: "procurement", ready: true },
      { href: "/site-material", label: "nav.grn", icon: "PackageCheck", module: "grn", ready: true },
      { href: "/subsidy", label: "nav.subsidy", icon: "Landmark", module: "subsidy", ready: true },
      { href: "/inventory", label: "nav.inventory", icon: "Warehouse", module: "inventory", ready: true },
      { href: "/after-sales", label: "nav.afterSales", icon: "Wrench", module: "after_sales", ready: true },
    ],
  },
  {
    title: "Money",
    items: [
      { href: "/payments", label: "nav.payments", icon: "IndianRupee", module: "payments", ready: true },
      { href: "/vendor-bills", label: "nav.vendorBills", icon: "Receipt", module: "vendor_bills", ready: true },
      { href: "/reports", label: "nav.reports", icon: "BarChart3", module: "reports", ready: true },
    ],
  },
  {
    title: "Team & tools",
    items: [
      { href: "/attendance", label: "nav.attendance", icon: "MapPinCheck", module: "attendance", ready: true },
      { href: "/help", label: "nav.help", icon: "BookOpen", ready: true },
    ],
  },
  {
    title: "Admin",
    items: [
      { href: "/settings/users", label: "nav.users", icon: "UserCog", adminOnly: true, ready: true },
      { href: "/settings/roles", label: "nav.roles", icon: "ShieldCheck", adminOnly: true, ready: true },
      { href: "/settings", label: "nav.settings", icon: "Settings", module: "settings", ready: true },
    ],
  },
];

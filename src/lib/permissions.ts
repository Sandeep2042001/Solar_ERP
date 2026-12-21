// Modules and actions used by the role/permission matrix (spec section 3).
// The same module keys are used in the database (role_permissions.module).

export const MODULES = [
  { key: "leads", label: "Leads" },
  { key: "survey", label: "Survey and BOM" },
  { key: "quotation", label: "Quotation" },
  { key: "projects", label: "Projects and milestones" },
  { key: "procurement", label: "Requisition, RFQ, PO" },
  { key: "grn", label: "GRN and site material" },
  { key: "subsidy", label: "Subsidy and WCR" },
  { key: "payments", label: "Customer payments and loans" },
  { key: "vendor_bills", label: "Vendor bills and payments" },
  { key: "closure", label: "Project closure" },
  { key: "installation", label: "Installation completion proof" },
  { key: "after_sales", label: "After-sales (tickets, AMC, warranty)" },
  { key: "inventory", label: "Inventory (godowns, stock)" },
  { key: "attendance", label: "Attendance" },
  { key: "reports", label: "Reports" },
  { key: "settings", label: "Settings and masters" },
] as const;

export type ModuleKey = (typeof MODULES)[number]["key"];
export type Action = "view" | "create" | "edit" | "approve";
export type Scope = "all" | "own" | "assigned" | "none";

export type ModulePerm = {
  view: boolean;
  create: boolean;
  edit: boolean;
  approve: boolean;
  scope: Scope;
};

export type PermissionMap = Partial<Record<ModuleKey, ModulePerm>>;

export type RolePermissionRow = {
  module: string;
  can_view: boolean;
  can_create: boolean;
  can_edit: boolean;
  can_approve: boolean;
  scope: Scope;
};

const SCOPE_RANK: Record<Scope, number> = { all: 3, own: 2, assigned: 1, none: 0 };

/** Combine permissions from several roles: any role allowing an action allows it; widest scope wins. */
export function mergePermissions(rows: RolePermissionRow[]): PermissionMap {
  const map: PermissionMap = {};
  for (const r of rows) {
    if (r.scope === "none") continue;
    const key = r.module as ModuleKey;
    const cur = map[key] ?? { view: false, create: false, edit: false, approve: false, scope: "none" as Scope };
    map[key] = {
      view: cur.view || r.can_view,
      create: cur.create || r.can_create,
      edit: cur.edit || r.can_edit,
      approve: cur.approve || r.can_approve,
      scope: r.can_view && SCOPE_RANK[r.scope] > SCOPE_RANK[cur.scope] ? r.scope : cur.scope,
    };
  }
  return map;
}

export function allPermissions(): PermissionMap {
  const map: PermissionMap = {};
  for (const m of MODULES) map[m.key] = { view: true, create: true, edit: true, approve: true, scope: "all" };
  return map;
}

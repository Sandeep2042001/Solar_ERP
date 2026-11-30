import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { RolePermissionRow } from "@/lib/permissions";
import { RoleEditor } from "./role-editor";

export const metadata: Metadata = { title: "Roles & permissions" };

export default async function RolesPage() {
  await requireAdmin();
  const supabase = await createClient();
  const [{ data: roles }, { data: links }] = await Promise.all([
    supabase
      .from("roles")
      .select("id, code, name, description, is_system, role_permissions(module, can_view, can_create, can_edit, can_approve, scope)")
      .order("created_at"),
    supabase.from("user_roles").select("role_id"),
  ]);

  return (
    <>
      <PageHeader
        title="Roles & permissions"
        subtitle="V = view, C = create, E = edit, A = approve. Scope: All records, Own (created by / assigned to the user) or Assigned."
      />
      <div className="space-y-4">
        {(roles ?? []).map((r) => (
          <RoleEditor
            key={r.id}
            role={{ id: r.id, code: r.code, name: r.name, description: r.description, isSystem: r.is_system }}
            perms={r.role_permissions as RolePermissionRow[]}
            userCount={(links ?? []).filter((l) => l.role_id === r.id).length}
          />
        ))}
        <RoleEditor role={null} perms={[]} userCount={0} />
      </div>
    </>
  );
}

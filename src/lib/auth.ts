import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  allPermissions,
  mergePermissions,
  type Action,
  type ModuleKey,
  type PermissionMap,
  type RolePermissionRow,
} from "@/lib/permissions";

export type CurrentUser = {
  id: string;
  fullName: string;
  email: string | null;
  isAdmin: boolean;
  roles: { code: string; name: string }[];
  permissions: PermissionMap;
};

/**
 * Data Access Layer: the one place that reads the session and the user's roles.
 * Cached per request. Redirects to /login when signed out.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser> => {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) redirect("/login");

  const [{ data: profile }, { data: roleRows }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email, is_active").eq("id", userId).single(),
    supabase
      .from("user_roles")
      .select("roles(id, code, name, role_permissions(module, can_view, can_create, can_edit, can_approve, scope))")
      .eq("user_id", userId),
  ]);

  if (!profile || !profile.is_active) {
    await supabase.auth.signOut();
    redirect("/login?error=inactive");
  }

  type RoleJoin = {
    id: string;
    code: string;
    name: string;
    role_permissions: RolePermissionRow[];
  };
  const roles = (roleRows ?? [])
    .map((r) => r.roles as unknown as RoleJoin | null)
    .filter((r): r is RoleJoin => Boolean(r));

  const isAdmin = roles.some((r) => r.code === "admin");
  const permissions = isAdmin ? allPermissions() : mergePermissions(roles.flatMap((r) => r.role_permissions));

  return {
    id: profile.id,
    fullName: profile.full_name || profile.email || "User",
    email: profile.email,
    isAdmin,
    roles: roles.map((r) => ({ code: r.code, name: r.name })),
    permissions,
  };
});

export function can(user: CurrentUser, module: ModuleKey, action: Action = "view"): boolean {
  if (user.isAdmin) return true;
  const p = user.permissions[module];
  return Boolean(p && p[action]);
}

/** Use at the top of a page or server action. Sends the user away if not allowed. */
export async function requirePermission(module: ModuleKey, action: Action = "view") {
  const user = await getCurrentUser();
  if (!can(user, module, action)) redirect("/no-access");
  return user;
}

export async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user.isAdmin) redirect("/no-access");
  return user;
}

import type { Metadata } from "next";
import { PageHeader, StatusPill, buttonClass } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatMobile } from "@/lib/format";
import { setUserActive, updateUserRoles } from "../actions";
import { NewUserForm } from "./new-user-form";

export const metadata: Metadata = { title: "Users" };

export default async function UsersPage() {
  const me = await requireAdmin();
  const supabase = await createClient();
  const [{ data: users }, { data: roles }, { data: links }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email, mobile, is_active").order("full_name"),
    supabase.from("roles").select("id, code, name").order("created_at"),
    supabase.from("user_roles").select("user_id, role_id"),
  ]);
  const roleList = roles ?? [];
  const hasRole = (u: string, r: string) => (links ?? []).some((l) => l.user_id === u && l.role_id === r);

  return (
    <>
      <PageHeader title="Users" subtitle="Staff logins. One person can hold several roles; their permissions combine." />

      <NewUserForm roles={roleList} />

      <div className="card mt-5 overflow-x-auto">
        <table className="w-full min-w-[800px] text-left text-[13px]">
          <thead className="border-b border-line bg-muted/60 text-[11px] uppercase tracking-wide text-subtle">
            <tr>
              <th className="px-4 py-2.5">Name</th>
              <th className="px-4 py-2.5">Login</th>
              <th className="px-4 py-2.5">Roles</th>
              <th className="px-4 py-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {(users ?? []).map((u) => (
              <tr key={u.id} className="align-top">
                <td className="px-4 py-3 font-semibold text-ink">
                  {u.full_name}
                  {u.id === me.id && <span className="ml-1 text-[11px] font-normal text-subtle">(you)</span>}
                </td>
                <td className="px-4 py-3 text-subtle">
                  {u.email}
                  <div className="tabular">{u.mobile ? formatMobile(u.mobile) : ""}</div>
                </td>
                <td className="px-4 py-3">
                  <form action={updateUserRoles} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <input type="hidden" name="user_id" value={u.id} />
                    {roleList.map((r) => (
                      <label key={r.id} className="flex items-center gap-1 text-[12px]">
                        <input type="checkbox" name="role_ids" value={r.id} defaultChecked={hasRole(u.id, r.id)} />
                        {r.name}
                      </label>
                    ))}
                    <button className={buttonClass("ghost", "sm", "h-7")}>Save</button>
                  </form>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <StatusPill tone={u.is_active ? "green" : "gray"}>{u.is_active ? "Active" : "Inactive"}</StatusPill>
                    {u.id !== me.id && (
                      <form action={setUserActive}>
                        <input type="hidden" name="user_id" value={u.id} />
                        <input type="hidden" name="active" value={u.is_active ? "0" : "1"} />
                        <button className="text-[12px] text-primary hover:underline">
                          {u.is_active ? "Deactivate" : "Activate"}
                        </button>
                      </form>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

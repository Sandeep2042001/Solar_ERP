"use client";

import { useActionState, useState } from "react";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui";
import { MODULES, type RolePermissionRow } from "@/lib/permissions";
import { deleteRole, saveRole, type ActionState } from "../actions";

type Role = { id: string; code: string; name: string; description: string | null; isSystem: boolean };

export function RoleEditor({ role, perms, userCount }: { role: Role | null; perms: RolePermissionRow[]; userCount: number }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveRole, {});
  const [open, setOpen] = useState(false);
  const isAdmin = role?.code === "admin";
  const p = (m: string) => perms.find((x) => x.module === m);

  return (
    <div className="card">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 px-5 py-3 text-left"
      >
        {open ? <ChevronDown size={16} /> : role ? <ChevronRight size={16} /> : <Plus size={16} />}
        <span className="text-[14px] font-semibold text-ink">{role ? role.name : "Add a new role"}</span>
        {role && <span className="text-[12px] text-subtle">· {userCount} user{userCount === 1 ? "" : "s"}</span>}
        {isAdmin && <span className="text-[12px] text-subtle">· full access, cannot be changed</span>}
      </button>

      {open && !isAdmin && (
        <form action={action} className="border-t border-line p-5">
          {role && <input type="hidden" name="role_id" value={role.id} />}
          <div className="mb-4 grid gap-3 md:grid-cols-2">
            <div>
              <label className="label">Role name *</label>
              <input name="name" defaultValue={role?.name ?? ""} className="input" required />
            </div>
            <div>
              <label className="label">Description</label>
              <input name="description" defaultValue={role?.description ?? ""} className="input" />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-[13px]">
              <thead className="text-[11px] uppercase text-subtle">
                <tr>
                  <th className="py-2 text-left">Module</th>
                  {["V", "C", "E", "A"].map((h) => (
                    <th key={h} className="w-12 py-2 text-center">
                      {h}
                    </th>
                  ))}
                  <th className="w-36 py-2 text-left">Scope</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {MODULES.map((m) => {
                  const cur = p(m.key);
                  return (
                    <tr key={m.key}>
                      <td className="py-2">{m.label}</td>
                      {(["view", "create", "edit", "approve"] as const).map((a) => (
                        <td key={a} className="py-2 text-center">
                          <input
                            type="checkbox"
                            name={`${m.key}.${a}`}
                            defaultChecked={Boolean(cur && cur[`can_${a}` as keyof RolePermissionRow])}
                          />
                        </td>
                      ))}
                      <td className="py-2">
                        <select name={`${m.key}.scope`} defaultValue={cur?.scope ?? "all"} className="input h-7 py-0">
                          <option value="all">All</option>
                          <option value="own">Own</option>
                          <option value="assigned">Assigned</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {state.error && <p className="mt-3 text-[13px] text-danger">{state.error}</p>}
          {state.ok && <p className="mt-3 text-[13px] text-cta">{state.ok}</p>}
          <div className="mt-4 flex items-center gap-2">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Saving…" : role ? "Save role" : "Create role"}
            </Button>
            {role && !role.isSystem && userCount === 0 && (
              <Button type="submit" size="sm" variant="secondary" formAction={deleteRole}>
                Delete role
              </Button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}

"use client";

import { useActionState, useState } from "react";
import { UserPlus } from "lucide-react";
import { Button, Field } from "@/components/ui";
import { createUser, type ActionState } from "../actions";

export function NewUserForm({ roles }: { roles: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(createUser, {});
  const [open, setOpen] = useState(false);

  if (!open)
    return (
      <Button size="sm" onClick={() => setOpen(true)}>
        <UserPlus size={14} /> Add user
      </Button>
    );

  return (
    <form action={action} className="card space-y-4 p-5">
      <h2 className="text-[14px] font-semibold text-ink">Add user</h2>
      <div className="grid gap-4 md:grid-cols-4">
        <Field label="Full name" required>
          <input name="full_name" className="input" required />
        </Field>
        <Field label="Email (login)" required>
          <input name="email" type="email" className="input" required />
        </Field>
        <Field label="Mobile" hint="Also works as login">
          <input name="mobile" inputMode="numeric" className="input" />
        </Field>
        <Field label="Temporary password" required hint="At least 8 characters">
          <input name="password" type="text" className="input" required minLength={8} autoComplete="new-password" />
        </Field>
      </div>
      <div>
        <div className="label">Roles *</div>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {roles.map((r) => (
            <label key={r.id} className="flex items-center gap-1.5 text-[13px]">
              <input type="checkbox" name="role_ids" value={r.id} /> {r.name}
            </label>
          ))}
        </div>
      </div>
      {state.error && <p className="text-[13px] text-danger">{state.error}</p>}
      {state.ok && <p className="text-[13px] text-cta">{state.ok}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Creating…" : "Create user"}
        </Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
          Close
        </Button>
      </div>
    </form>
  );
}

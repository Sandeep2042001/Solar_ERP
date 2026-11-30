"use client";

import { useActionState } from "react";
import { signIn, type LoginState } from "@/app/auth-actions";
import { Button } from "@/components/ui";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {});

  return (
    <form action={action} className="mt-6 space-y-4">
      <input type="hidden" name="next" value={next} />
      <div>
        <label className="label" htmlFor="login">
          Email or mobile
        </label>
        <input id="login" name="login" className="input h-10" autoComplete="username" required autoFocus />
      </div>
      <div>
        <label className="label" htmlFor="password">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          className="input h-10"
          autoComplete="current-password"
          required
        />
      </div>
      {state.error && <p className="text-[13px] text-danger">{state.error}</p>}
      <Button type="submit" className="h-10 w-full" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
      <p className="text-center text-[12px] text-subtle">OTP login will be added with the SMS / WhatsApp setup.</p>
    </form>
  );
}

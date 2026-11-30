"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useFormStatus } from "react-dom";
import clsx from "clsx";
import type { ComponentProps, ReactNode } from "react";
import { buttonClass } from "./index";

/** Submit button that asks for confirmation first (spec: every irreversible action). */
export function ConfirmSubmit({
  message,
  children,
  variant = "primary",
  size = "sm",
  className,
  ...props
}: ComponentProps<"button"> & {
  message: string;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending || props.disabled}
      className={buttonClass(variant, size, className)}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
      {...props}
    >
      {pending ? "Working…" : children}
    </button>
  );
}

export function SubmitButton({
  children,
  variant = "primary",
  size = "sm",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md" }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending || props.disabled} className={buttonClass(variant, size, className)} {...props}>
      {pending ? "Saving…" : children}
    </button>
  );
}

/** Tabs driven by ?tab= so each tab is linkable. */
export function Tabs({ tabs, param = "tab" }: { tabs: { key: string; label: ReactNode }[]; param?: string }) {
  const sp = useSearchParams();
  const pathname = usePathname();
  const active = sp.get(param) ?? tabs[0].key;
  return (
    <div className="mb-5 flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => {
        const p = new URLSearchParams(sp.toString());
        p.set(param, t.key);
        return (
          <Link
            key={t.key}
            href={`${pathname}?${p.toString()}`}
            scroll={false}
            className={clsx(
              "-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-[13px] font-medium",
              active === t.key ? "border-primary text-primary" : "border-transparent text-subtle hover:text-ink",
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}

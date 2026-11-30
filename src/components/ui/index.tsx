import Link from "next/link";
import clsx from "clsx";
import type { ComponentProps, ReactNode } from "react";

// ---------------------------------------------------------------------------
// Button / ButtonLink
// ---------------------------------------------------------------------------
type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

const base =
  "inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap";
const variants: Record<Variant, string> = {
  primary: "bg-cta text-white hover:bg-cta/90",
  secondary: "border border-line bg-surface text-ink hover:bg-muted",
  ghost: "text-primary hover:bg-muted",
  danger: "bg-danger text-white hover:bg-danger/90",
};
const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[12px]",
  md: "h-9 px-4 text-[13px]",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra?: string) {
  return clsx(base, variants[variant], sizes[size], extra);
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: Size }) {
  return <button className={buttonClass(variant, size, className)} {...props} />;
}

export function ButtonLink({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}

// ---------------------------------------------------------------------------
// Status pill: green = done, amber = pending, red = overdue / stuck
// ---------------------------------------------------------------------------
export type Tone = "green" | "amber" | "red" | "blue" | "gray" | "navy";

const tones: Record<Tone, string> = {
  green: "bg-solar/10 text-cta ring-solar/25",
  amber: "bg-warning/10 text-warning ring-warning/25",
  red: "bg-danger/10 text-danger ring-danger/25",
  blue: "bg-info/10 text-info ring-info/25",
  gray: "bg-muted text-subtle ring-line",
  navy: "bg-primary/10 text-primary ring-primary/20",
};

export function StatusPill({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset whitespace-nowrap",
        tones[tone],
        className,
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Layout helpers
// ---------------------------------------------------------------------------
export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-[22px] font-semibold leading-tight text-ink md:text-[26px]">{title}</h1>
        {subtitle && <p className="mt-1 text-[13px] text-subtle">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatTile({
  label,
  value,
  hint,
  tone,
  href,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: Tone;
  href?: string;
}) {
  const body = (
    <>
      <div className="text-[12px] font-medium text-subtle">{label}</div>
      <div className="tabular mt-1 text-[26px] font-semibold leading-none text-ink md:text-[32px]">{value}</div>
      {hint && (
        <div className="mt-2">{tone ? <StatusPill tone={tone}>{hint}</StatusPill> : <span className="text-[12px] text-subtle">{hint}</span>}</div>
      )}
    </>
  );
  const cls = "card block p-4 transition-shadow";
  return href ? (
    <Link href={href} className={clsx(cls, "hover:shadow-md")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="text-[15px] font-semibold text-ink">{title}</div>
      {children && <div className="mt-1 max-w-md text-[13px] text-subtle">{children}</div>}
    </div>
  );
}

export function Field({
  label,
  required,
  error,
  hint,
  children,
  className,
}: {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className="label">
        {label}
        {required && <span className="text-danger"> *</span>}
      </label>
      {children}
      {error ? (
        <p className="mt-1 text-[12px] text-danger">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-[12px] text-subtle">{hint}</p>
      ) : null}
    </div>
  );
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={clsx("font-mono text-[13px]", className)}>{children}</span>;
}

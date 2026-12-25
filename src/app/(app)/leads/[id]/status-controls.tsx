"use client";

import { useState, useTransition } from "react";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { Button, buttonClass } from "@/components/ui";
import { statusLabel, type LeadStatus } from "@/lib/leads";
import { changeLeadStatus } from "../actions";
import { StatusDialog } from "../status-dialog";

export function StatusControls({
  leadId,
  leadName,
  current,
  moves,
  next,
  acceptHref = null,
}: {
  leadId: string;
  leadName: string;
  current: LeadStatus;
  moves: LeadStatus[];
  next: { label: string; to?: LeadStatus; href?: string } | null;
  acceptHref?: string | null;
}) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<LeadStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  function go(to: LeadStatus, extra: { lostReason?: string; followUpDate?: string } = {}) {
    setOpen(false);
    if (!extra.lostReason && !extra.followUpDate && (to === "lost" || (current === "lost" || current === "junk"))) {
      setDialog(to);
      return;
    }
    start(async () => {
      const res = await changeLeadStatus({ id: leadId, status: to, ...extra });
      setError(res.ok ? null : res.error);
    });
  }

  if (moves.length === 0 && !next) return null;

  return (
    <div className="relative flex items-center gap-2">
      {next?.href && (
        <Link href={next.href} className={buttonClass("primary", "sm")}>
          {next.label}
        </Link>
      )}
      {next?.to && moves.includes(next.to) && (
        <Button size="sm" disabled={pending} onClick={() => go(next.to!)}>
          {next.label}
        </Button>
      )}
      {moves.length > 0 && (
        <Button size="sm" variant="secondary" disabled={pending} onClick={() => setOpen((o) => !o)}>
          Change status <ChevronDown size={14} />
        </Button>
      )}
      {open && (
        <div className="card absolute right-0 top-10 z-20 w-48 py-1 shadow-lg">
          {acceptHref && (
            <Link href={acceptHref} className="block w-full px-3 py-1.5 text-left text-[13px] font-medium text-cta hover:bg-muted">
              Accepted (start project)
            </Link>
          )}
          {moves.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => go(s)}
              className={`block w-full px-3 py-1.5 text-left text-[13px] hover:bg-muted ${s === "lost" ? "text-danger" : "text-ink"}`}
            >
              {statusLabel(s)}
            </button>
          ))}
        </div>
      )}
      {error && <div className="absolute right-0 top-10 w-64 rounded-md bg-danger px-3 py-2 text-[12px] text-white">{error}</div>}
      {dialog && (
        <StatusDialog
          to={dialog}
          leadName={leadName}
          onCancel={() => setDialog(null)}
          onConfirm={(extra) => {
            const to = dialog;
            setDialog(null);
            go(to, extra);
          }}
        />
      )}
    </div>
  );
}

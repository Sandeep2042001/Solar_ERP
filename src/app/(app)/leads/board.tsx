"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import clsx from "clsx";
import { MapPin, MessageCircle, Phone } from "lucide-react";
import { allowedNextStatuses, LEAD_STATUSES, OPEN_STATUSES, statusLabel, type LeadStatus } from "@/lib/leads";
import { formatDate, formatDateTime, formatINR, whatsappLink } from "@/lib/format";
import { changeLeadStatus } from "./actions";
import { StatusDialog } from "./status-dialog";

export type BoardLead = {
  id: string;
  name: string;
  mobile: string;
  city: string | null;
  status: LeadStatus;
  followUp: string | null;
  bill: number | null;
  assignee: string;
  createdAt: string;
};

const COLUMN_ACCENT: Record<LeadStatus, string> = {
  new: "border-t-info",
  contacted: "border-t-primary",
  survey_scheduled: "border-t-warning",
  quote_sent: "border-t-warning",
  negotiation: "border-t-sun",
  won: "border-t-solar",
  lost: "border-t-danger",
  junk: "border-t-subtle",
};

export function LeadBoard({
  leads,
  today,
  canEdit,
  isAdmin,
  waTemplate = "",
}: {
  waTemplate?: string;
  leads: BoardLead[];
  today: string;
  canEdit: boolean;
  isAdmin: boolean;
}) {
  const [optimistic, moveLead] = useOptimistic(leads, (state, m: { id: string; status: LeadStatus }) =>
    state.map((l) => (l.id === m.id ? { ...l, status: m.status } : l)),
  );
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState<BoardLead | null>(null);
  const [pending, setPending] = useState<{ lead: BoardLead; to: LeadStatus } | null>(null);

  function drop(lead: BoardLead, to: LeadStatus) {
    setError(null);
    if (lead.status === to) return;
    if (to === "won") {
      // Accepting needs the quotation's order details (payment mode, advance), so open the lead.
      router.push(`/leads/${lead.id}`);
      return;
    }
    if (!allowedNextStatuses(lead.status, isAdmin).includes(to)) {
      setError(`${statusLabel(lead.status)} → ${statusLabel(to)} is not allowed. Leads only move forward.`);
      return;
    }
    // Lost needs a reason; reopening needs a follow-up date.
    if (to === "lost" || (to === "contacted" && (lead.status === "lost" || lead.status === "junk"))) {
      setPending({ lead, to });
      return;
    }
    submit(lead.id, to);
  }

  function submit(id: string, to: LeadStatus, extra: { lostReason?: string; followUpDate?: string } = {}) {
    startTransition(async () => {
      moveLead({ id, status: to });
      const res = await changeLeadStatus({ id, status: to, ...extra });
      if (!res.ok) setError(res.error);
    });
  }

  return (
    <>
      {error && (
        <div className="mb-3 rounded-md border border-danger/30 bg-danger/5 px-3 py-2 text-[13px] text-danger">{error}</div>
      )}
      <div className="flex gap-3 overflow-x-auto pb-4">
        {LEAD_STATUSES.map((status) => {
          const items = optimistic.filter((l) => l.status === status);
          return (
            <div
              key={status}
              onDragOver={(e) => canEdit && e.preventDefault()}
              onDrop={() => dragging && drop(dragging, status)}
              className={clsx(
                "flex w-64 shrink-0 flex-col rounded-lg border border-t-4 border-line bg-muted/60",
                COLUMN_ACCENT[status],
              )}
            >
              <div className="flex items-center justify-between px-3 py-2">
                <span className="text-[12px] font-semibold text-ink">{statusLabel(status)}</span>
                <span className="rounded-full bg-surface px-2 text-[11px] font-semibold text-subtle">{items.length}</span>
              </div>
              <div className="flex min-h-24 flex-1 flex-col gap-2 px-2 pb-2">
                {items.map((l) => {
                  const overdue = OPEN_STATUSES.includes(l.status) && l.followUp && l.followUp < today;
                  return (
                    <div
                      key={l.id}
                      draggable={canEdit}
                      onDragStart={() => setDragging(l)}
                      onDragEnd={() => setDragging(null)}
                      className="card cursor-grab p-3 shadow-sm active:cursor-grabbing"
                    >
                      <Link href={`/leads/${l.id}`} className="block text-[13px] font-semibold text-ink hover:text-primary">
                        {l.name}
                      </Link>
                      <div className="mt-1 flex items-center gap-1 text-[12px] font-medium text-ink">
                        <MapPin size={12} className="shrink-0 text-solar" />
                        <span className="truncate">{l.city || "City not added"}</span>
                      </div>
                      {l.bill ? <div className="mt-0.5 text-[12px] text-subtle">Bill {formatINR(l.bill)}/mo</div> : null}
                      <div className="mt-0.5 text-[11px] text-subtle" title="Lead created">
                        Added {formatDateTime(l.createdAt)}
                      </div>
                      <div className="mt-2 flex items-center justify-between">
                        {OPEN_STATUSES.includes(l.status) ? (
                          <span className={clsx("tabular text-[11px]", overdue ? "font-semibold text-danger" : "text-subtle")}>
                            {overdue ? "Overdue · " : "Follow-up · "}
                            {formatDate(l.followUp)}
                          </span>
                        ) : (
                          <span className="text-[11px] text-subtle">{l.assignee}</span>
                        )}
                        <span className="flex gap-1">
                          <a href={`tel:+91${l.mobile}`} className="rounded p-1 text-subtle hover:bg-muted" aria-label="Call">
                            <Phone size={13} />
                          </a>
                          <a
                            href={whatsappLink(l.mobile, waTemplate.replaceAll("{{customer}}", l.name))}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded p-1 text-solar hover:bg-muted"
                            aria-label="WhatsApp"
                          >
                            <MessageCircle size={13} />
                          </a>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {pending && (
        <StatusDialog
          to={pending.to}
          leadName={pending.lead.name}
          onCancel={() => setPending(null)}
          onConfirm={(extra) => {
            submit(pending.lead.id, pending.to, extra);
            setPending(null);
          }}
        />
      )}
    </>
  );
}

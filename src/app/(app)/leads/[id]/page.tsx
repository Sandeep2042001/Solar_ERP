import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MessageCircle, Pencil, Phone } from "lucide-react";
import { ButtonLink, Mono, StatusPill, buttonClass } from "@/components/ui";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { en } from "@/i18n/en";
import {
  allowedNextStatuses,
  nextAction,
  OPEN_STATUSES,
  STATUS_TONE,
  statusLabel,
  type LeadRow,
  type LeadStatus,
} from "@/lib/leads";
import { formatDate, formatDateTime, formatINR, formatMobile, formatNumber, todayIST, whatsappLink } from "@/lib/format";
import { addLeadNote, mergeLead } from "../actions";
import { StatusControls } from "./status-controls";
import { fillTemplate, getTemplate } from "@/lib/wa";
import { ScheduleSurvey } from "./schedule-survey";
import { pill, QUOTE_STATUS, SURVEY_STATUS } from "@/lib/status";
import { usersWithRole } from "@/lib/masters";

export const metadata: Metadata = { title: "Lead" };

type Activity = {
  id: string;
  kind: string;
  body: string | null;
  from_status: LeadStatus | null;
  to_status: LeadStatus | null;
  created_at: string;
  author: { full_name: string } | null;
};

export default async function LeadDetailPage({ params, searchParams }: PageProps<"/leads/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requirePermission("leads");
  const supabase = await createClient();

  const { data } = await supabase
    .from("leads")
    .select(
      "*, assignee:profiles!leads_assigned_to_fkey(full_name), source:lead_sources(name), discom:discoms(code), state:states(name)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const lead = data as LeadRow & {
    assignee: { full_name: string } | null;
    source: { name: string } | null;
    discom: { code: string } | null;
    state: { name: string } | null;
  };

  const [activities, surveys, quotes, project, dups] = await Promise.all([
    supabase
      .from("lead_activities")
      .select("id, kind, body, from_status, to_status, created_at, author:profiles!lead_activities_created_by_fkey(full_name)")
      .eq("lead_id", id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("surveys").select("id, scheduled_at, status").eq("lead_id", id).order("scheduled_at", { ascending: false }),
    supabase
      .from("quotations")
      .select("id, quote_no, version, grand_total, status, quote_date")
      .eq("lead_id", id)
      .order("created_at", { ascending: false }),
    supabase.from("projects").select("id, project_code, status").eq("lead_id", id).maybeSingle(),
    user.isAdmin
      ? supabase
          .from("leads")
          .select("id, customer_name, status, created_at")
          .eq("mobile", lead.mobile)
          .eq("is_deleted", false)
          .neq("id", id)
      : Promise.resolve({ data: [] as { id: string; customer_name: string; status: string; created_at: string }[] }),
  ]);

  const [engineers, waTpl] = await Promise.all([usersWithRole("survey"), getTemplate("lead_followup")]);
  const waText = fillTemplate(waTpl, { customer: lead.customer_name });
  const today = todayIST();
  const isOpen = OPEN_STATUSES.includes(lead.status);
  const overdue = isOpen && lead.follow_up_date && lead.follow_up_date < today;
  const canEdit = can(user, "leads", "edit");
  const openQuote = (quotes.data ?? []).find((q) => q.status === "sent" || q.status === "negotiation");
  const next = nextAction(lead.status, id, openQuote?.id);
  const moves = canEdit ? allowedNextStatuses(lead.status, user.isAdmin) : [];

  const info: [string, React.ReactNode][] = [
    [en.lead.mobile, <span key="m"><Mono>{formatMobile(lead.mobile)}</Mono> <span className="text-[11px] text-subtle">· WhatsApp {lead.whatsapp_consent ? "agreed" : "not agreed"}</span></span>],
    [en.lead.altMobile, lead.alt_mobile ? <Mono key="a">{formatMobile(lead.alt_mobile)}</Mono> : "—"],
    [en.lead.email, lead.email ?? "—"],
    [
      en.lead.address,
      <span key="ad">
        {[lead.address, lead.city, lead.district, lead.state?.name, lead.pin].filter(Boolean).join(", ") || "—"}{" "}
        {(lead.address || lead.city) && (
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([lead.address, lead.city, lead.state?.name, lead.pin].filter(Boolean).join(", "))}`}
            target="_blank"
            rel="noreferrer"
            className="text-[12px] text-primary hover:underline"
          >
            Open in Maps
          </a>
        )}
      </span>,
    ],
    [en.lead.city, lead.city ?? "—"],
    [en.lead.state, lead.state?.name ?? "—"],
    [en.lead.source, lead.source?.name ?? "—"],
    [en.lead.segment, en.lead.segments[lead.segment]],
    [en.lead.monthlyBill, formatINR(lead.monthly_bill)],
    [en.lead.sanctionedLoad, lead.sanctioned_load_kw != null ? `${formatNumber(lead.sanctioned_load_kw)} kW` : "—"],
    [en.lead.discom, lead.discom?.code ?? "—"],
    [en.lead.roofOwnership, lead.roof_ownership ? en.lead.roofOwnerships[lead.roof_ownership as keyof typeof en.lead.roofOwnerships] : "—"],
    [en.lead.roofType, lead.roof_type ? en.lead.roofTypes[lead.roof_type as keyof typeof en.lead.roofTypes] : "—"],
    [en.lead.assignedTo, lead.assignee?.full_name ?? "—"],
  ];

  return (
    <>
      <Link href="/leads" className="mb-3 inline-flex items-center gap-1 text-[12px] text-subtle hover:text-primary">
        <ArrowLeft size={14} /> All leads
      </Link>

      {sp.error === "merge_blocked" && (
        <div className="mb-4 rounded-md border border-danger/30 bg-danger/5 px-3 py-2 text-[13px] text-danger">
          That lead already has quotations or a project, so it cannot be merged.
        </div>
      )}

      {/* Status header */}
      <div className="card mb-5 flex flex-wrap items-center gap-4 p-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-semibold text-ink">{lead.customer_name}</h1>
            <StatusPill tone={STATUS_TONE[lead.status]}>{statusLabel(lead.status)}</StatusPill>
            {lead.is_deleted && <StatusPill tone="gray">Merged</StatusPill>}
          </div>
          <div className="mt-1 text-[13px] text-subtle">
            {[lead.city, lead.discom?.code, en.lead.segments[lead.segment]].filter(Boolean).join(" · ")}
          </div>
          {isOpen && (
            <div className={`mt-2 text-[13px] ${overdue ? "font-semibold text-danger" : "text-ink"}`}>
              {overdue ? "Follow-up overdue since " : "Next follow-up: "}
              {formatDate(lead.follow_up_date)}
            </div>
          )}
          {lead.status === "lost" && lead.lost_reason && (
            <div className="mt-2 text-[13px] text-danger">Lost reason: {lead.lost_reason}</div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={`tel:+91${lead.mobile}`} className={buttonClass("secondary", "sm")}>
            <Phone size={14} /> Call
          </a>
          <a href={whatsappLink(lead.mobile, waText)} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}>
            <MessageCircle size={14} className="text-solar" /> WhatsApp
          </a>
          {canEdit && (
            <ButtonLink href={`/leads/${id}/edit`} variant="secondary" size="sm">
              <Pencil size={14} /> Edit
            </ButtonLink>
          )}
          {project.data && (
            <ButtonLink href={`/projects/${project.data.id}`} size="sm">
              Open project {project.data.project_code}
            </ButtonLink>
          )}
          {canEdit && (
            <StatusControls
              leadId={id}
              leadName={lead.customer_name}
              current={lead.status}
              moves={moves}
              next={next}
              acceptHref={openQuote ? `/quotations/${openQuote.id}?accept=1` : null}
            />
          )}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card p-5">
            <h2 className="mb-4 text-[14px] font-semibold text-ink">Details</h2>
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {info.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[12px] text-subtle">{k}</dt>
                  <dd className="text-[13px] text-ink">{v}</dd>
                </div>
              ))}
            </dl>
            {lead.notes && (
              <div className="mt-4 rounded-md bg-muted p-3 text-[13px] text-ink whitespace-pre-wrap">{lead.notes}</div>
            )}
          </section>

          <section className="grid gap-5 md:grid-cols-2">
            <div className="card p-5" id="schedule">
              <h2 className="mb-3 text-[14px] font-semibold text-ink">Surveys</h2>
              {(surveys.data ?? []).length === 0 ? (
                <p className="mb-3 text-[13px] text-subtle">No survey yet.</p>
              ) : (
                <ul className="mb-3 space-y-2 text-[13px]">
                  {surveys.data!.map((s) => {
                    const sp = pill(SURVEY_STATUS, s.status);
                    return (
                      <li key={s.id} className="flex items-center justify-between gap-2">
                        <Link href={`/surveys/${s.id}`} className="text-primary hover:underline">
                          {formatDateTime(s.scheduled_at)}
                        </Link>
                        <StatusPill tone={sp.tone}>{sp.label}</StatusPill>
                      </li>
                    );
                  })}
                </ul>
              )}
              {isOpen && canEdit && <ScheduleSurvey leadId={id} engineers={engineers} />}
            </div>
            <div className="card p-5">
              <h2 className="mb-3 text-[14px] font-semibold text-ink">Quotations</h2>
              {can(user, "quotation", "create") && isOpen && (
                <Link href={`/quotations/new?lead=${id}`} className={buttonClass("secondary", "sm", "mb-3")}>
                  New quotation
                </Link>
              )}
              {(quotes.data ?? []).length === 0 ? (
                <p className="text-[13px] text-subtle">No quotation yet.</p>
              ) : (
                <ul className="space-y-2 text-[13px]">
                  {quotes.data!.map((q) => (
                    <li key={q.id} className="flex justify-between gap-2">
                      <Link href={`/quotations/${q.id}`} className="text-primary hover:underline">
                        <Mono>
                          {q.quote_no}-R{q.version}
                        </Mono>
                      </Link>
                      <span className="tabular">{formatINR(q.grand_total)}</span>
                      <StatusPill tone={pill(QUOTE_STATUS, q.status).tone}>{pill(QUOTE_STATUS, q.status).label}</StatusPill>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {user.isAdmin && (dups.data ?? []).length > 0 && (
            <section className="card border-warning/40 p-5">
              <h2 className="mb-1 text-[14px] font-semibold text-warning">Possible duplicates (same mobile)</h2>
              <p className="mb-3 text-[12px] text-subtle">
                Merging moves the other lead&apos;s notes here and hides the other lead.
              </p>
              <ul className="space-y-2">
                {dups.data!.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    <Link href={`/leads/${d.id}`} className="text-primary hover:underline">
                      {d.customer_name} · {statusLabel(d.status as LeadStatus)} · {formatDate(d.created_at)}
                    </Link>
                    <form action={mergeLead}>
                      <input type="hidden" name="keep_id" value={id} />
                      <input type="hidden" name="drop_id" value={d.id} />
                      <button className={buttonClass("secondary", "sm")}>Merge into this lead</button>
                    </form>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* Timeline */}
        <section className="card p-5">
          <h2 className="mb-3 text-[14px] font-semibold text-ink">Activity</h2>
          {canEdit && (
            <form action={addLeadNote} className="mb-4 space-y-2 rounded-md bg-muted/60 p-3">
              <input type="hidden" name="lead_id" value={id} />
              <textarea name="body" rows={2} placeholder="Add a note or call summary…" className="input" />
              <div className="flex flex-wrap items-center gap-2">
                <select name="kind" className="input h-8 w-auto py-0">
                  <option value="note">Note</option>
                  <option value="call">Call</option>
                  <option value="whatsapp">WhatsApp</option>
                </select>
                {isOpen && (
                  <input
                    type="date"
                    name="follow_up_date"
                    className="input h-8 w-auto py-0"
                    aria-label="Next follow-up date"
                    title="Next follow-up date (optional)"
                  />
                )}
                <button className={buttonClass("primary", "sm", "ml-auto")}>Add</button>
              </div>
            </form>
          )}
          <ol className="relative space-y-4 border-l border-line pl-4">
            {((activities.data ?? []) as unknown as Activity[]).map((a) => (
              <li key={a.id} className="relative">
                <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-surface bg-primary" />
                <div className="text-[13px] text-ink">
                  {a.kind === "status" && a.to_status ? (
                    <>
                      Status {a.from_status ? `${statusLabel(a.from_status)} → ` : ""}
                      <b>{statusLabel(a.to_status)}</b>
                      {a.body ? <div className="text-subtle">{a.body}</div> : null}
                    </>
                  ) : (
                    <>
                      {a.kind !== "note" && a.kind !== "system" && (
                        <span className="mr-1 rounded bg-muted px-1 text-[11px] uppercase text-subtle">{a.kind}</span>
                      )}
                      <span className="whitespace-pre-wrap">{a.body}</span>
                    </>
                  )}
                </div>
                <div className="mt-0.5 text-[11px] text-subtle">
                  {a.author?.full_name ?? "System"} · {formatDateTime(a.created_at)}
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}

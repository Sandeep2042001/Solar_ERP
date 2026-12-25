import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MapPin, Phone } from "lucide-react";
import { ButtonLink, StatusPill, buttonClass } from "@/components/ui";
import { ConfirmSubmit } from "@/components/ui/extra";
import { Alert, Section } from "@/components/ui/table";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { signedUrls } from "@/lib/files";
import { getSetting } from "@/lib/masters";
import { formatDateTime, formatMobile } from "@/lib/format";
import { pill, SURVEY_STATUS } from "@/lib/status";
import { cancelSurvey } from "../actions";
import { SurveyForm } from "./survey-form";
import { SurveyPhotos } from "./survey-photos";

export const metadata: Metadata = { title: "Survey" };

export default async function SurveyPage({ params }: PageProps<"/surveys/[id]">) {
  const { id } = await params;
  const user = await requirePermission("survey");
  const supabase = await createClient();
  const { data: s } = await supabase
    .from("surveys")
    .select("*, lead:leads(id, customer_name, mobile, address, city, sanctioned_load_kw, monthly_bill), engineer:profiles!surveys_engineer_id_fkey(full_name)")
    .eq("id", id)
    .maybeSingle();
  if (!s) notFound();
  const [{ data: photos }, { data: bom }, unitsPerKw] = await Promise.all([
    supabase.from("survey_photos").select("id, kind, file_path").eq("survey_id", id).order("created_at"),
    supabase.from("boms").select("id, kwp").eq("lead_id", s.lead.id).eq("is_deleted", false).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    getSetting("units_per_kw_month", 120),
  ]);
  const urls = await signedUrls([...(photos ?? []).map((p) => p.file_path), s.customer_signature_path]);
  const p = pill(SURVEY_STATUS, s.status);
  const editable = can(user, "survey", "edit") && s.status !== "cancelled";

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/surveys" className="mb-3 inline-flex items-center gap-1 text-[12px] text-subtle hover:text-primary">
        <ArrowLeft size={14} /> Surveys
      </Link>
      <div className="card mb-5 flex flex-wrap items-start gap-3 p-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[20px] font-semibold text-ink">{s.lead.customer_name}</h1>
            <StatusPill tone={p.tone}>{p.label}</StatusPill>
          </div>
          <div className="mt-1 text-[13px] text-subtle">
            {formatDateTime(s.scheduled_at)} · {s.engineer?.full_name}
          </div>
          <div className="mt-1 text-[13px] text-ink">{[s.lead.address, s.lead.city].filter(Boolean).join(", ")}</div>
          {s.cancel_reason && <div className="mt-1 text-[13px] text-danger">Cancelled: {s.cancel_reason}</div>}
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`tel:+91${s.lead.mobile}`} className={buttonClass("secondary", "sm")}>
            <Phone size={14} /> {formatMobile(s.lead.mobile)}
          </a>
          {s.gps_lat && (
            <a href={`https://maps.google.com/?q=${s.gps_lat},${s.gps_lng}`} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}>
              <MapPin size={14} /> Map
            </a>
          )}
          <Link href={`/leads/${s.lead.id}`} className={buttonClass("secondary", "sm")}>
            Lead
          </Link>
          {s.status !== "cancelled" && can(user, "survey", "edit") && (
            <ButtonLink href={`/surveys/${id}/bom`} size="sm">
              {bom ? `Edit BOM (${bom.kwp} kWp)` : "Design & BOM"}
            </ButtonLink>
          )}
        </div>
      </div>

      {s.status === "completed" && !bom && can(user, "survey", "edit") && (
        <Alert tone="amber">
          Survey is completed but the BOM is not saved yet. Make the BOM next: its items and quantities go into the quotation automatically.{" "}
          <Link href={`/surveys/${id}/bom`} className="font-semibold underline">
            Make BOM now
          </Link>
        </Alert>
      )}
      <div className="space-y-5">
        <SurveyPhotos
          surveyId={id}
          photos={(photos ?? []).map((ph) => ({ ...ph, url: urls[ph.file_path] }))}
          signatureUrl={s.customer_signature_path ? urls[s.customer_signature_path] : null}
          editable={editable}
        />
        <SurveyForm
          survey={s}
          editable={editable}
          unitsPerKw={unitsPerKw}
          photoCount={(photos ?? []).length}
        />
        {editable && s.status !== "completed" && (
          <Section title="Cancel survey">
            <form action={cancelSurvey} className="flex flex-wrap gap-2">
              <input type="hidden" name="id" value={id} />
              <input name="reason" placeholder="Reason" className="input max-w-xs" required />
              <ConfirmSubmit message="Cancel this survey?" variant="secondary">
                Cancel survey
              </ConfirmSubmit>
            </form>
          </Section>
        )}
      </div>
    </div>
  );
}

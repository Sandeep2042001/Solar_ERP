import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { requirePermission } from "@/lib/auth";
import { getLeadMasters } from "@/lib/masters";
import { createClient } from "@/lib/supabase/server";
import { LeadForm } from "../../lead-form";

export const metadata: Metadata = { title: "Edit lead" };

export default async function EditLeadPage({ params }: PageProps<"/leads/[id]/edit">) {
  const { id } = await params;
  const user = await requirePermission("leads", "edit");
  const supabase = await createClient();
  const [{ data: lead }, masters] = await Promise.all([
    supabase.from("leads").select("*").eq("id", id).maybeSingle(),
    getLeadMasters(),
  ]);
  if (!lead) notFound();
  const canAssign = user.isAdmin || user.permissions.leads?.scope === "all";

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={`Edit ${lead.customer_name}`} />
      <LeadForm masters={masters} defaults={lead} leadId={id} canAssign={canAssign} currentUserId={lead.assigned_to} />
    </div>
  );
}

import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { requirePermission } from "@/lib/auth";
import { getLeadMasters } from "@/lib/masters";
import { LeadForm } from "../lead-form";

export const metadata: Metadata = { title: "New lead" };

export default async function NewLeadPage() {
  const user = await requirePermission("leads", "create");
  const masters = await getLeadMasters();
  const canAssign = user.isAdmin || user.permissions.leads?.scope === "all";

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="New lead" subtitle="Fields marked * are required." />
      <LeadForm masters={masters} canAssign={canAssign} currentUserId={user.id} />
    </div>
  );
}

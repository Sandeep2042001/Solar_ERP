import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: 'Projects' };

export default async function Page() {
  await requirePermission('projects');
  return <ComingSoon title={'Projects'} points={['Project list (cards and table) with delayed flag', 'Project detail tabs: Overview, Milestones, Materials, Subsidy, Payments, Documents, Costs, Activity', '7 milestones in order with proof photos, closure with Owner approval and P&L']} />;
}

import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: 'Subsidy & DISCOM' };

export default async function Page() {
  await requirePermission('subsidy');
  return <ComingSoon title={'Subsidy & DISCOM'} points={['Subsidy tracker: Registered → Feasibility → WCR → SO → Net metering → Credited', 'Document checklist with verification', 'Stuck records and Pending subsidy credit list']} />;
}

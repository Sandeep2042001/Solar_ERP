import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: 'Purchase' };

export default async function Page() {
  await requirePermission('procurement');
  return <ComingSoon title={'Purchase'} points={['Purchase requisition from BOM', 'RFQ with vendor comparison (lowest landed cost)', 'Purchase orders with Owner approval above limit, PDF to vendor']} />;
}

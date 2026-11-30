import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: 'Reports' };

export default async function Page() {
  await requirePermission('reports');
  return <ComingSoon title={'Reports'} points={['Sales, Operations, Procurement and Money reports', 'Date range filter, Excel and PDF export, Tally XML export']} />;
}

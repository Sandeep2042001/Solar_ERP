import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: 'Site material' };

export default async function Page() {
  await requirePermission('grn');
  return <ComingSoon title={'Site material'} points={['GRN at site on mobile with challan photo', 'Serial number scan / bulk paste, unique across projects', 'Leftover material: move to another project or return to vendor', 'Serial number search']} />;
}

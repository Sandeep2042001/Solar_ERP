import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: 'Surveys & BOM' };

export default async function Page() {
  await requirePermission('survey');
  return <ComingSoon title={'Surveys & BOM'} points={["Survey schedule from the lead page and engineer's “My surveys” list (mobile)", 'Mobile survey form with GPS, 4+ photos, signature, offline draft', 'Design & BOM from admin templates (On-grid / Hybrid / Off-grid, DCR)']} />;
}

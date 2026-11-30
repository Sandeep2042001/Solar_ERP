import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: 'Settings' };

export default async function Page() {
  await requirePermission('settings');
  return <ComingSoon title={'Settings'} points={['Company profile, approval limits and thresholds', 'Masters: items, BOM templates, subsidy rules, financiers, DISCOMs', 'WhatsApp / email templates, milestone template']} />;
}

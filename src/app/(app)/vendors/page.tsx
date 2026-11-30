import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: 'Vendors' };

export default async function Page() {
  await requirePermission('procurement');
  return <ComingSoon title={'Vendors'} points={['Vendor master with GSTIN/PAN validation, ALMM/DCR flag, rating', 'Vendor-wise purchases and payables']} />;
}

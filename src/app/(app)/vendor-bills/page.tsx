import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: 'Vendor bills' };

export default async function Page() {
  await requirePermission('vendor_bills');
  return <ComingSoon title={'Vendor bills'} points={['Vendor bill against PO and GRN with 3-way match', 'Vendor payments and ageing (0–30, 31–60, 61–90, 90+)']} />;
}

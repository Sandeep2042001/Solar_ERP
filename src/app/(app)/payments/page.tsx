import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: 'Payments & loans' };

export default async function Page() {
  await requirePermission('payments');
  return <ComingSoon title={'Payments & loans'} points={['Payment schedule per project with Due / Partially Paid / Overdue', 'Receipts with PDF and WhatsApp share', 'Bank loan tracker with tranche 1 / tranche 2', 'Final GST invoice with serial numbers']} />;
}

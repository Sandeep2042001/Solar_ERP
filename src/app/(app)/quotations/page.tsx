import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: 'Quotations' };

export default async function Page() {
  await requirePermission('quotation');
  return <ComingSoon title={'Quotations'} points={['Quotation list with filters', 'Quotation builder from BOM with GST, discount (₹ or %) and subsidy', 'User-defined instalments, versions R1/R2, Owner approval over discount limit', 'PDF preview, share on WhatsApp / email, convert to order']} />;
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { requirePermission } from "@/lib/auth";
import { loadQuoteContext } from "../data";
import { QuoteBuilder } from "../builder";

export const metadata: Metadata = { title: "New quotation" };

export default async function NewQuotationPage({ searchParams }: PageProps<"/quotations/new">) {
  await requirePermission("quotation", "create");
  const sp = await searchParams;
  const leadId = typeof sp.lead === "string" ? sp.lead : "";
  const ctx = leadId ? await loadQuoteContext(leadId) : null;
  if (!ctx) notFound();
  return (
    <>
      <PageHeader title={`New quotation · ${ctx.lead.customer_name}`} subtitle="Lines come from the approved BOM. Edit rates, add discount and payment terms." />
      <QuoteBuilder ctx={ctx} />
    </>
  );
}

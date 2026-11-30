import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { requirePermission } from "@/lib/auth";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Import leads" };

export default async function ImportLeadsPage() {
  await requirePermission("leads", "create");
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Import leads from CSV" subtitle="Rows with a mobile number that already exists are skipped." />
      <ImportForm />
    </div>
  );
}

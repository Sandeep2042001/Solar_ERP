import { PageHeader } from "@/components/ui";
import { Alert } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth";
import { PaymentsPanel } from "@/components/modules/payments-panel";

export default async function Page({ params, searchParams }: PageProps<"/payments/[projectId]">) {
  const { projectId } = await params;
  const sp = await searchParams;
  await requirePermission("payments");
  return (
    <>
      {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}
      <PageHeader title="Payments" />
      <PaymentsPanel projectId={projectId} back={`/payments/${projectId}`} />
    </>
  );
}

import { ButtonLink, EmptyState } from "@/components/ui";

export default function NoAccessPage() {
  return (
    <EmptyState title="You don't have access to this page">
      Ask the Owner to give your role permission for this module.
      <div className="mt-4">
        <ButtonLink href="/" size="sm">
          Back to dashboard
        </ButtonLink>
      </div>
    </EmptyState>
  );
}

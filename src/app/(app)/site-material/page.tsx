import { ComingSoon } from "@/components/layout/coming-soon";
import { requirePermission } from "@/lib/auth";

export default async function Page() {
  await requirePermission("grn");
  return <ComingSoon title="Site material" points={["Screens are being built next. Database rules are ready and tested."]} />;
}

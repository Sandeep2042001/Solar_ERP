import { ComingSoon } from "@/components/layout/coming-soon";
import { requirePermission } from "@/lib/auth";

export default async function Page() {
  await requirePermission("reports");
  return <ComingSoon title="Reports" points={["Screens are being built next. Database rules are ready and tested."]} />;
}

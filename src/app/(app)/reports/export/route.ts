import { NextResponse, type NextRequest } from "next/server";
import { can, getCurrentUser } from "@/lib/auth";
import { findReport, toCSV } from "@/lib/reports";
import { todayIST } from "@/lib/format";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!can(user, "reports")) return new NextResponse("Forbidden", { status: 403 });
  const sp = req.nextUrl.searchParams;
  const r = findReport(sp.get("r") ?? "");
  const res = await r.run({ from: sp.get("from") || "2000-01-01", to: sp.get("to") || todayIST() });
  return new NextResponse(toCSV(res), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${r.key}-${todayIST()}.csv"` },
  });
}

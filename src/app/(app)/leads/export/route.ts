import { NextResponse, type NextRequest } from "next/server";
import { can, getCurrentUser } from "@/lib/auth";
import { leadsQuery, readFilters, type LeadListRow } from "@/lib/leads-query";
import { statusLabel } from "@/lib/leads";
import { todayIST } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

const HEADERS = [
  "customer_name",
  "mobile",
  "email",
  "address",
  "city",
  "district",
  "pin",
  "source",
  "segment",
  "monthly_bill",
  "sanctioned_load_kw",
  "status",
  "follow_up_date",
  "assigned_to",
  "lost_reason",
  "notes",
  "created_at",
];

function cell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!can(user, "leads")) return new NextResponse("Forbidden", { status: 403 });

  const filters = readFilters(Object.fromEntries(request.nextUrl.searchParams));
  // Supabase returns at most 1,000 rows per request, so read in pages.
  const supabase = await createClient();
  const rows: LeadListRow[] = [];
  for (let from = 0; from < 50_000; from += 1000) {
    const { data, error } = await leadsQuery(supabase, filters)
      .order("created_at", { ascending: false })
      .range(from, from + 999);
    if (error) return new NextResponse(error.message, { status: 500 });
    rows.push(...((data ?? []) as unknown as LeadListRow[]));
    if (!data || data.length < 1000) break;
  }
  const lines = [HEADERS.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.customer_name,
        r.mobile,
        r.email,
        r.address,
        r.city,
        r.district,
        r.pin,
        r.source?.name,
        r.segment,
        r.monthly_bill,
        r.sanctioned_load_kw,
        statusLabel(r.status),
        r.follow_up_date,
        r.assignee?.full_name,
        r.lost_reason,
        r.notes,
        r.created_at.slice(0, 10),
      ]
        .map(cell)
        .join(","),
    );
  }

  // BOM so Excel opens ₹ and Hindi names correctly.
  return new NextResponse("﻿" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads-${todayIST()}.csv"`,
    },
  });
}

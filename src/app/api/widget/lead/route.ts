import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabase/env";

// Public endpoint for the website solar calculator. The widget key identifies the company;
// the database function validates everything and creates the lead.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400, headers: CORS });
  }
  const str = (k: string, max = 120) => String(body[k] ?? "").slice(0, max);
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await supabase.rpc("widget_create_lead", {
    p_key: str("key", 40),
    p_name: str("name"),
    p_mobile: str("mobile", 20),
    p_email: str("email"),
    p_city: str("city"),
    p_pin: str("pin", 6),
    p_monthly_bill: Number(body.bill) || null,
    p_kw: Number(body.kw) || null,
    p_note: str("note", 300),
  });
  if (error) {
    const msg = /mobile|name/i.test(error.message) ? error.message : "Could not submit. Please try again.";
    return NextResponse.json({ error: msg }, { status: 400, headers: CORS });
  }
  return NextResponse.json({ ok: true }, { headers: CORS });
}

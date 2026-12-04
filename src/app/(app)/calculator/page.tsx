import type { Metadata } from "next";
import { headers } from "next/headers";
import { PageHeader } from "@/components/ui";
import { Section } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getSetting } from "@/lib/masters";
import { CopyBox, LivePreview } from "./client";

export const metadata: Metadata = { title: "Solar calculator" };

export default async function CalculatorPage() {
  await requirePermission("settings");
  const supabase = await createClient();
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const [{ data: c }, price, tariff] = await Promise.all([
    supabase.from("company_profile").select("widget_key").eq("id", 1).single(),
    getSetting("default_price_per_kw", 55000),
    getSetting("tariff_per_kwh", 7),
  ]);
  const code = `<div id="solar-calculator"></div>\n<script src="${origin}/widget.js" data-key="${c?.widget_key}" data-price-per-kw="${price}" data-tariff="${tariff}" async></script>`;
  return (
    <>
      <PageHeader title="Solar calculator for your website" subtitle="Visitors estimate their system size, subsidy and savings. Their details come into Leads with source “Website Solar Calculator”." />
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <Section title="1. Copy the embed code">
            <CopyBox text={code} />
            <p className="mt-2 text-[12px] text-subtle">This code is unique to your company. Price per kW and tariff come from Settings → Limits.</p>
          </Section>
          <Section title="2. Paste it on your website">
            <ul className="list-disc space-y-1 pl-5 text-[13px]">
              <li><b>WordPress:</b> edit the page → add a “Custom HTML” block → paste → Publish. (Elementor: HTML widget. Divi: Code module.)</li>
              <li><b>Wix:</b> Add → Embed code → Embed HTML → paste.</li>
              <li><b>Webflow:</b> add an Embed element → paste → Publish.</li>
              <li><b>Plain HTML:</b> paste where the calculator should appear.</li>
            </ul>
            <p className="mt-2 text-[12px] text-subtle">The calculator runs inside its own Shadow DOM, so your website&apos;s design is not affected. It works on mobile too.</p>
          </Section>
          <Section title="Note">
            <p className="text-[13px] text-subtle">The ERP must be live on the internet (not localhost) for visitors to reach it. After you deploy, open this page on the live address and copy the code again.</p>
          </Section>
        </div>
        <Section title="Live preview">
          <LivePreview src={`${origin}/widget.js`} widgetKey={c?.widget_key ?? ""} price={price} tariff={tariff} />
          <p className="mt-2 text-[12px] text-subtle">Submitting here creates a real lead.</p>
        </Section>
      </div>
    </>
  );
}

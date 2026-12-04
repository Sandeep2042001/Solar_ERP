import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { ConfirmSubmit } from "@/components/ui/extra";
import { Section } from "@/components/ui/table";
import { FileUpload } from "@/components/upload";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { signedUrls } from "@/lib/files";
import { addQuotationAsset, deleteQuotationAsset } from "../actions";

export const metadata: Metadata = { title: "Quotation images" };

const KINDS: [string, string, string][] = [
  ["stamp", "Company stamp", "Printed next to the signature on every quotation"],
  ["signature", "Authorised signature", "Printed at the bottom of every quotation"],
  ["photo", "Installation photos", "Up to 4 shown on the last page of quotations"],
  ["structure", "Mounting structure photos", "Matched to the lead's roof type (RCC, tin shed, ground)"],
  ["product", "Product photos", "Panels, inverters you sell"],
];

export default async function QuotationImagesPage() {
  await requirePermission("settings", "edit");
  const supabase = await createClient();
  const { data } = await supabase.from("quotation_assets").select("id, kind, roof_type, file_path, caption").order("created_at", { ascending: false });
  const rows = data ?? [];
  const urls = await signedUrls(rows.map((r) => r.file_path));
  return (
    <>
      <Link href="/settings" className="mb-3 inline-flex items-center gap-1 text-[12px] text-subtle hover:text-primary"><ArrowLeft size={14} /> Settings</Link>
      <PageHeader title="Quotation images" subtitle="Stamp, signature and photos that quotations can carry. PNG or JPG; photos are compressed to under 1 MB." />
      <div className="space-y-5">
        {KINDS.map(([kind, title, hint]) => (
          <Section key={kind} title={title} actions={
            kind === "structure" ? (
              <div className="flex gap-2">
                {[["rcc", "RCC"], ["tin_shed", "Tin shed"], ["ground", "Ground"]].map(([r, l]) => (
                  <FileUpload key={r} folder={`quotation-assets/${kind}`} label={`Add (${l})`} camera={false} onSaved={addQuotationAsset.bind(null, kind, r)} />
                ))}
              </div>
            ) : (
              <FileUpload folder={`quotation-assets/${kind}`} label="Upload" camera={false} multiple={!["stamp", "signature"].includes(kind)} onSaved={addQuotationAsset.bind(null, kind, null)} />
            )
          }>
            <p className="mb-3 text-[12px] text-subtle">{hint}</p>
            <div className="flex flex-wrap gap-3">
              {rows.filter((r) => r.kind === kind).map((r) => (
                <div key={r.id} className="w-32">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {urls[r.file_path] && <img src={urls[r.file_path]} alt={title} className="h-24 w-32 rounded border border-line bg-white object-contain" />}
                  <div className="mt-1 flex items-center justify-between text-[11px] text-subtle">
                    <span>{r.roof_type?.replace("_", " ") ?? ""}</span>
                    <form action={deleteQuotationAsset}><input type="hidden" name="id" value={r.id} /><ConfirmSubmit message="Remove this image?" variant="ghost" className="h-6 px-1 text-danger">Remove</ConfirmSubmit></form>
                  </div>
                </div>
              ))}
              {!rows.some((r) => r.kind === kind) && <span className="text-[13px] text-subtle">None yet.</span>}
            </div>
          </Section>
        ))}
      </div>
    </>
  );
}

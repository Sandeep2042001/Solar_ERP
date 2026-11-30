import { Check } from "lucide-react";
import { StatusPill } from "@/components/ui";
import { SubmitButton } from "@/components/ui/extra";
import { FileUpload } from "@/components/upload";
import { createClient } from "@/lib/supabase/server";
import { signedUrls } from "@/lib/files";
import { formatDate } from "@/lib/format";
import { addProjectDocument, verifyDocument } from "../actions";

export const DOC_TYPES = [
  ["aadhaar", "Aadhaar"],
  ["electricity_bill", "Electricity bill"],
  ["property_proof", "Property proof"],
  ["bank_passbook", "Bank passbook / cancelled cheque"],
  ["site_photos", "Site photos"],
  ["wcr", "WCR"],
  ["service_order", "Service Order"],
  ["net_meter_photo", "Net meter photo"],
  ["other", "Other"],
] as const;

export async function DocumentsTab({ projectId, canEdit, tab = "documents" }: { projectId: string; canEdit: boolean; tab?: string }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("project_documents")
    .select("id, doc_type, file_path, is_verified, verified_at, created_at")
    .eq("project_id", projectId)
    .order("created_at");
  const docs = data ?? [];
  const urls = await signedUrls(docs.map((d) => d.file_path));

  return (
    <div className="card divide-y divide-line">
      {DOC_TYPES.map(([key, label]) => {
        const list = docs.filter((d) => d.doc_type === key);
        const verified = list.some((d) => d.is_verified);
        return (
          <div key={key} className="flex flex-wrap items-start gap-3 px-5 py-3">
            <div className="w-56">
              <div className="text-[13px] font-medium text-ink">{label}</div>
              {list.length === 0 ? (
                <StatusPill tone="gray">Missing</StatusPill>
              ) : verified ? (
                <StatusPill tone="green">Verified</StatusPill>
              ) : (
                <StatusPill tone="amber">Uploaded</StatusPill>
              )}
            </div>
            <div className="flex flex-1 flex-wrap gap-3">
              {list.map((d) => (
                <div key={d.id} className="flex items-center gap-2 rounded bg-muted px-2 py-1 text-[12px]">
                  <a href={urls[d.file_path]} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                    {d.file_path.split("/").pop()}
                  </a>
                  <span className="text-subtle">{formatDate(d.created_at)}</span>
                  {d.is_verified ? (
                    <Check size={13} className="text-solar" />
                  ) : (
                    canEdit && (
                      <form action={verifyDocument}>
                        <input type="hidden" name="project_id" value={projectId} />
                        <input type="hidden" name="document_id" value={d.id} />
                        <input type="hidden" name="tab" value={tab} />
                        <SubmitButton variant="ghost" className="h-6 px-2">
                          Mark verified
                        </SubmitButton>
                      </form>
                    )
                  )}
                </div>
              ))}
            </div>
            {canEdit && (
              <FileUpload
                folder={`projects/${projectId}/documents/${key}`}
                accept="image/*,application/pdf"
                label="Upload"
                camera={false}
                onSaved={addProjectDocument.bind(null, projectId, key)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

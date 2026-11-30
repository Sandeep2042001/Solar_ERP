"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Button } from "@/components/ui";
import { FileUpload, BUCKET } from "@/components/upload";
import { createClient } from "@/lib/supabase/client";
import { addSurveyPhoto, saveSignature } from "../actions";

const KINDS = [
  { key: "roof", label: "Roof" },
  { key: "meter", label: "Meter" },
  { key: "db", label: "DB" },
  { key: "inverter_wall", label: "Inverter wall" },
  { key: "other", label: "Other" },
];

type Photo = { id: string; kind: string; file_path: string; url?: string };

export function SurveyPhotos({
  surveyId,
  photos,
  signatureUrl,
  editable,
}: {
  surveyId: string;
  photos: Photo[];
  signatureUrl: string | null;
  editable: boolean;
}) {
  return (
    <section className="card p-5">
      <h2 className="text-[14px] font-semibold text-ink">Photos</h2>
      <p className="mb-4 text-[12px] text-subtle">Minimum 4: roof, meter, DB and inverter wall. Photos are compressed to under 1 MB.</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {KINDS.map((k) => {
          const list = photos.filter((p) => p.kind === k.key);
          return (
            <div key={k.key} className="rounded-md border border-line p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[13px] font-medium text-ink">
                  {k.label} {list.length > 0 && <Check size={14} className="inline text-solar" />}
                </span>
                {editable && (
                  <FileUpload
                    folder={`surveys/${surveyId}`}
                    label="Add"
                    onSaved={(path) => addSurveyPhoto(surveyId, k.key, path)}
                  />
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {list.map((p) =>
                  p.url ? (
                    <a key={p.id} href={p.url} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.url} alt={k.label} className="h-20 w-20 rounded object-cover" />
                    </a>
                  ) : null,
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-5">
        <h3 className="mb-2 text-[13px] font-medium text-ink">Customer signature</h3>
        {signatureUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={signatureUrl} alt="Customer signature" className="h-24 rounded border border-line bg-white" />
        ) : editable ? (
          <SignaturePad surveyId={surveyId} />
        ) : (
          <p className="text-[13px] text-subtle">Not signed yet.</p>
        )}
      </div>
    </section>
  );
}

function SignaturePad({ surveyId }: { surveyId: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * e.currentTarget.width, ((e.clientY - r.top) / r.height) * e.currentTarget.height];
  };

  async function save() {
    const c = canvas.current!;
    setBusy(true);
    setError(null);
    const blob: Blob = await new Promise((res) => c.toBlob((b) => res(b!), "image/png"));
    const path = `surveys/${surveyId}/signature-${Date.now()}.png`;
    const { error: e } = await createClient().storage.from(BUCKET).upload(path, blob, { contentType: "image/png" });
    if (e) {
      setError(e.message);
      setBusy(false);
      return;
    }
    const res = await saveSignature(surveyId, path);
    if (res?.error) setError(res.error);
    setBusy(false);
    router.refresh();
  }

  return (
    <div>
      <canvas
        ref={canvas}
        width={600}
        height={180}
        className="w-full max-w-md touch-none rounded border border-dashed border-line bg-white"
        onPointerDown={(e) => {
          drawing.current = true;
          const ctx = e.currentTarget.getContext("2d")!;
          const [x, y] = pos(e);
          ctx.beginPath();
          ctx.moveTo(x, y);
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const ctx = e.currentTarget.getContext("2d")!;
          ctx.lineWidth = 2.5;
          ctx.lineCap = "round";
          ctx.strokeStyle = "#172B4D";
          const [x, y] = pos(e);
          ctx.lineTo(x, y);
          ctx.stroke();
        }}
        onPointerUp={() => (drawing.current = false)}
        onPointerLeave={() => (drawing.current = false)}
      />
      <div className="mt-2 flex gap-2">
        <Button size="sm" variant="secondary" type="button" onClick={() => canvas.current!.getContext("2d")!.clearRect(0, 0, 600, 180)}>
          Clear
        </Button>
        <Button size="sm" type="button" disabled={busy} onClick={save}>
          {busy ? "Saving…" : "Save signature"}
        </Button>
      </div>
      {error && <p className="mt-1 text-[12px] text-danger">{error}</p>}
    </div>
  );
}

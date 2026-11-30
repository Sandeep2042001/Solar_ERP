"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { buttonClass } from "@/components/ui";

export const BUCKET = "erp-files";

/** Compress photos to at most ~1 MB (spec 16: photos compressed on upload). */
async function compressImage(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/") || file.size <= 1_000_000) return file;
  const bitmap = await createImageBitmap(file);
  let scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
  let quality = 0.82;
  for (let i = 0; i < 6; i++) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob: Blob = await new Promise((res) => canvas.toBlob((b) => res(b!), "image/jpeg", quality));
    if (blob.size <= 1_000_000) return blob;
    quality -= 0.1;
    scale *= 0.85;
  }
  return file;
}

/**
 * Uploads files to Supabase Storage, then calls `onSaved(path)` (a server action)
 * to record them against the right record.
 */
export function FileUpload({
  folder,
  onSaved,
  accept = "image/*",
  label = "Upload photo",
  multiple = true,
  camera = true,
}: {
  folder: string;
  onSaved: (path: string, name: string) => Promise<{ error?: string } | void>;
  accept?: string;
  label?: string;
  multiple?: boolean;
  camera?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function handle(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setError(null);
    const supabase = createClient();
    try {
      for (const file of Array.from(files)) {
        if (file.size > 10_485_760 && !file.type.startsWith("image/")) throw new Error(`${file.name} is larger than 10 MB.`);
        const body = await compressImage(file);
        const ext = body === file ? (file.name.split(".").pop() ?? "bin") : "jpg";
        const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext.toLowerCase()}`;
        const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, body, {
          contentType: body === file ? file.type : "image/jpeg",
        });
        if (upErr) throw new Error(upErr.message);
        const res = await onSaved(path, file.name);
        if (res && "error" in res && res.error) throw new Error(res.error);
      }
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        capture={camera && accept.startsWith("image") ? "environment" : undefined}
        className="hidden"
        onChange={(e) => handle(e.target.files)}
      />
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className={buttonClass("secondary", "sm")}>
        {accept.startsWith("image") ? <Camera size={14} /> : <Upload size={14} />}
        {busy ? "Uploading…" : label}
      </button>
      {error && <p className="mt-1 text-[12px] text-danger">{error}</p>}
    </div>
  );
}

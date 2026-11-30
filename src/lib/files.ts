import "server-only";
import { createClient } from "@/lib/supabase/server";

const BUCKET = "erp-files";

/** Short-lived signed URLs for private files (access control stays with Supabase). */
export async function signedUrls(paths: (string | null | undefined)[]): Promise<Record<string, string>> {
  const list = paths.filter((p): p is string => Boolean(p));
  if (!list.length) return {};
  const supabase = await createClient();
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(list, 60 * 60);
  const out: Record<string, string> = {};
  (data ?? []).forEach((d) => {
    if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  });
  return out;
}

export function isImage(path: string) {
  return /\.(jpe?g|png|webp|gif|heic)$/i.test(path);
}

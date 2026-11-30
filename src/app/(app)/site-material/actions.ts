"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const dbError = (m: string) => (m.includes("row-level security") ? "You do not have permission to do this." : m);

export type GrnInput = {
  poId: string;
  date: string;
  challanNo: string;
  challanDate: string;
  photoPath: string | null;
  lines: { po_line_id: string; quantity: number; serials: string[] }[];
};

export async function postGrn(input: GrnInput): Promise<{ error?: string; id?: string }> {
  await getCurrentUser();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("post_grn", {
    p_po: input.poId,
    p_date: input.date || null,
    p_challan_no: input.challanNo || null,
    p_challan_date: input.challanDate || null,
    p_photo: input.photoPath,
    p_lines: input.lines.filter((l) => l.quantity > 0),
  });
  if (error) return { error: dbError(error.message) };
  revalidatePath("/site-material");
  revalidatePath("/purchase");
  return { id: data as string };
}

export async function reverseGrn(formData: FormData) {
  await getCurrentUser();
  const id = String(formData.get("grn_id"));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reverse_grn", { p_grn: id, p_reason: String(formData.get("reason") ?? "") });
  revalidatePath("/site-material");
  if (error) redirect(`/site-material/${id}?error=${encodeURIComponent(dbError(error.message))}`);
  redirect(`/site-material/${data}`);
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const go = (tab: string, error?: string | null): never =>
  redirect(`/inventory?tab=${tab}${error ? `&error=${encodeURIComponent(error.includes("row-level") ? "You do not have permission to do this." : error)}` : ""}`);

/** kind: opening | purchase | issue | adjustment | return */
export async function addMovement(formData: FormData) {
  await getCurrentUser();
  const kind = String(formData.get("kind"));
  const tab = String(formData.get("tab") ?? "stock");
  let qty = Number(formData.get("quantity"));
  if (!qty) go(tab, "Enter a quantity.");
  if (kind === "issue") qty = -Math.abs(qty);
  if (["opening", "purchase", "return"].includes(kind)) qty = Math.abs(qty);
  const reason = String(formData.get("reason") ?? "").trim() || null;
  if (kind === "adjustment" && !reason) go(tab, "Enter a reason for the adjustment.");
  const supabase = await createClient();
  const { error } = await supabase.from("stock_movements").insert({
    item_id: String(formData.get("item_id")),
    godown_id: String(formData.get("godown_id")),
    kind,
    quantity: qty,
    rate: Number(formData.get("rate")) || null,
    project_id: String(formData.get("project_id") ?? "") || null,
    reference: String(formData.get("reference") ?? "").trim() || null,
    reason,
    moved_on: String(formData.get("moved_on") ?? "") || undefined,
  });
  revalidatePath("/inventory");
  go(tab, error?.message);
}

export async function saveGodown(formData: FormData) {
  await getCurrentUser();
  const supabase = await createClient();
  const id = String(formData.get("id") ?? "");
  const row = { name: String(formData.get("name") ?? "").trim(), address: String(formData.get("address") ?? "").trim() || null, is_active: formData.get("is_active") !== null || !id };
  const { error } = id ? await supabase.from("godowns").update(row).eq("id", id) : await supabase.from("godowns").insert(row);
  revalidatePath("/inventory");
  go("godowns", error?.message);
}

export async function setReorder(formData: FormData) {
  await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase.from("items").update({ reorder_level: Number(formData.get("reorder_level")) || 0 }).eq("id", String(formData.get("item_id")));
  revalidatePath("/inventory");
  go("stock", error?.message);
}

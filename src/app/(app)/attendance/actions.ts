"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function punch(input: { kind: "in" | "out"; lat: number | null; lng: number | null; accuracy: number | null; selfie: string | null; projectId: string | null; note: string | null }) {
  const user = await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase.from("attendance_punches").insert({
    user_id: user.id,
    kind: input.kind,
    lat: input.lat,
    lng: input.lng,
    accuracy_m: input.accuracy,
    selfie_path: input.selfie,
    project_id: input.projectId,
    note: input.note,
  });
  revalidatePath("/attendance");
  return error ? { error: error.message.includes("row-level") ? "You do not have permission to punch attendance." : error.message } : { ok: true };
}

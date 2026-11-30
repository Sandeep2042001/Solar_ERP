"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type LoginState = { error?: string };

export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const login = String(formData.get("login") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = String(formData.get("next") ?? "/");

  if (!login || !password) return { error: "Enter your email and password." };

  const supabase = await createClient();
  let email = login;

  // Mobile number login: look up the email for that mobile.
  if (/^[6-9]\d{9}$/.test(login)) {
    const { data } = await supabase.rpc("email_for_mobile", { p_mobile: login });
    if (!data) return { error: "No active user with this mobile number." };
    email = data as string;
  }

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "Wrong email/mobile or password." };

  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

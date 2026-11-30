import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata: Metadata = { title: "Connect database" };

export default function SetupPage() {
  if (isSupabaseConfigured) redirect("/login");

  return (
    <div className="mx-auto max-w-2xl p-6 py-16">
      <div className="card p-8">
        <h1 className="text-[22px] font-semibold text-ink">Connect Supabase to start</h1>
        <p className="mt-2 text-[14px] text-subtle">
          The app is running, but it is not connected to a database yet. Follow these steps once:
        </p>
        <ol className="mt-6 list-decimal space-y-3 pl-5 text-[14px] text-ink">
          <li>
            Create a free project at <b>supabase.com</b> (region: Mumbai / ap-south-1).
          </li>
          <li>
            In the project folder, copy <code className="rounded bg-muted px-1 font-mono">.env.example</code> to{" "}
            <code className="rounded bg-muted px-1 font-mono">.env.local</code>.
          </li>
          <li>
            From Supabase → <b>Project Settings → API</b>, paste the Project URL, the publishable (anon) key and the
            secret (service role) key into <code className="rounded bg-muted px-1 font-mono">.env.local</code>.
          </li>
          <li>
            Create the tables: <code className="rounded bg-muted px-1 font-mono">npx supabase link</code> then{" "}
            <code className="rounded bg-muted px-1 font-mono">npx supabase db push</code>.
          </li>
          <li>
            Restart <code className="rounded bg-muted px-1 font-mono">npm run dev</code> and refresh this page.
          </li>
        </ol>
        <p className="mt-6 text-[13px] text-subtle">Full steps are in README.md.</p>
      </div>
    </div>
  );
}

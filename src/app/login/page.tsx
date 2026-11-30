import type { Metadata } from "next";
import { SunMedium } from "lucide-react";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const MESSAGES: Record<string, string> = {
  idle: "You were signed out after 30 minutes without activity.",
  inactive: "Your account is inactive. Ask the Owner to enable it.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : "/";
  const notice = typeof sp.error === "string" ? MESSAGES[sp.error] : undefined;

  return (
    <div className="flex min-h-screen">
      <div className="hidden w-[44%] flex-col justify-between bg-navy p-10 text-white lg:flex">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-sun text-navy">
            <SunMedium size={22} />
          </div>
          <span className="text-[17px] font-semibold">Solar EPC ERP</span>
        </div>
        <div>
          <h1 className="text-[30px] font-semibold leading-tight">
            From first enquiry to net metering,
            <br />
            one Project ID.
          </h1>
          <p className="mt-3 max-w-sm text-[14px] text-white/60">
            Leads, surveys, quotations with subsidy, projects, purchase, DISCOM tracking and payments in one place.
          </p>
        </div>
        <div className="text-[12px] text-white/40">Phase 1</div>
      </div>

      <div className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <h2 className="text-[22px] font-semibold text-ink">Sign in</h2>
          <p className="mt-1 text-[13px] text-subtle">Use your email or 10-digit mobile number.</p>
          {notice && (
            <div className="mt-4 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-[13px] text-warning">
              {notice}
            </div>
          )}
          <LoginForm next={next} />
        </div>
      </div>
    </div>
  );
}

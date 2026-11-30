import Image from "next/image";
import { createClient } from "@/lib/supabase/server";

export async function DocHeader({ title, number, date, extra }: { title: string; number: string; date: string; extra?: React.ReactNode }) {
  const supabase = await createClient();
  const { data: c } = await supabase.from("company_profile").select("*").eq("id", 1).single();
  return (
    <div className="mb-6 flex items-start justify-between gap-6 border-b-2 border-navy pb-4">
      <div>
        <Image src="/logo.png" alt={c?.name ?? "Company"} width={1200} height={276} className="mb-2 h-auto w-[200px]" priority />
        <div className="text-[11px] leading-snug text-subtle">
          {[c?.address, c?.city, c?.pin].filter(Boolean).join(", ")}
          <br />
          {c?.phone && <>Ph: {c.phone} · </>}
          {c?.email}
          {c?.gstin && (
            <>
              <br />
              GSTIN: {c.gstin}
            </>
          )}
        </div>
      </div>
      <div className="text-right">
        <div className="text-[18px] font-bold uppercase tracking-wide text-navy">{title}</div>
        <div className="mt-1 font-mono text-[13px]">{number}</div>
        <div className="text-[12px] text-subtle">{date}</div>
        {extra}
      </div>
    </div>
  );
}

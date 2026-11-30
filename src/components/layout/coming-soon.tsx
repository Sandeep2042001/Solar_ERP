import { Construction } from "lucide-react";
import { PageHeader } from "@/components/ui";

export function ComingSoon({ title, points }: { title: string; points: string[] }) {
  return (
    <>
      <PageHeader title={title} subtitle="Part of Phase 1 · being built module by module" />
      <div className="card p-6">
        <div className="flex items-center gap-2 text-[15px] font-semibold text-ink">
          <Construction size={18} className="text-warning" /> Coming next
        </div>
        <p className="mt-1 text-[13px] text-subtle">The database tables for this module are ready. Screens planned:</p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-[13px] text-ink">
          {points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </div>
    </>
  );
}

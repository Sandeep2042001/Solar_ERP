import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Mono, PageHeader } from "@/components/ui";
import { Alert } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { SubsidyPanel } from "@/components/modules/subsidy-panel";

export const metadata: Metadata = { title: "Subsidy" };

export default async function SubsidyPage({ params, searchParams }: PageProps<"/subsidy/[projectId]">) {
  const { projectId } = await params;
  const sp = await searchParams;
  await requirePermission("subsidy");
  const supabase = await createClient();
  const { data: p } = await supabase.from("projects").select("project_code, kwp, customer:customers(name)").eq("id", projectId).maybeSingle();
  if (!p) notFound();
  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/subsidy" className="mb-3 inline-flex items-center gap-1 text-[12px] text-subtle hover:text-primary">
        <ArrowLeft size={14} /> Subsidy tracker
      </Link>
      {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}
      <PageHeader
        title={(p.customer as unknown as { name: string })?.name ?? "Subsidy"}
        subtitle={
          <>
            <Link href={`/projects/${projectId}`} className="text-primary hover:underline">
              <Mono>{p.project_code}</Mono>
            </Link>{" "}
            · {p.kwp} kWp
          </>
        }
      />
      <SubsidyPanel projectId={projectId} back={`/subsidy/${projectId}`} />
    </div>
  );
}

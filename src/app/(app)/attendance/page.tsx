import type { Metadata } from "next";
import { Mono, PageHeader, StatusPill } from "@/components/ui";
import { EmptyRow, Section, Table, Td } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { signedUrls } from "@/lib/files";
import { formatDate, todayIST } from "@/lib/format";
import { PunchCard } from "./punch";

export const metadata: Metadata = { title: "Attendance" };

type P = { id: string; user_id: string; kind: "in" | "out"; punched_at: string; lat: number | null; lng: number | null; accuracy_m: number | null; selfie_path: string | null; note: string | null; project: { project_code: string } | null; user: { full_name: string } | null };

const ist = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(iso));
const time = (iso: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)).toUpperCase();

export default async function AttendancePage({ searchParams }: PageProps<"/attendance">) {
  const user = await requirePermission("attendance");
  const sp = await searchParams;
  const month = typeof sp.month === "string" ? sp.month : todayIST().slice(0, 7);
  const supabase = await createClient();
  const today = todayIST();
  const from = `${month}-01T00:00:00+05:30`;
  const [{ data }, { data: projects }] = await Promise.all([
    supabase.from("attendance_punches").select("id, user_id, kind, punched_at, lat, lng, accuracy_m, selfie_path, note, project:projects(project_code), user:profiles!attendance_punches_user_id_fkey(full_name)").gte("punched_at", from).order("punched_at", { ascending: false }).limit(3000),
    supabase.from("projects").select("id, project_code").in("status", ["not_started", "in_progress", "commissioned"]).order("project_code"),
  ]);
  const all = ((data ?? []) as unknown as P[]).filter((p) => ist(p.punched_at).slice(0, 7) === month);
  const mine = all.filter((p) => p.user_id === user.id);
  const myToday = mine.filter((p) => ist(p.punched_at) === today);
  const next = myToday[0]?.kind === "in" ? "out" : "in";
  const team = user.isAdmin || user.permissions.attendance?.scope === "all";
  const urls = await signedUrls(all.filter((p) => ist(p.punched_at) === today).map((p) => p.selfie_path));

  // Monthly summary per person: days present, total hours (first in → last out per day).
  const byUser = new Map<string, { name: string; days: Map<string, P[]> }>();
  for (const p of all) {
    const u = byUser.get(p.user_id) ?? { name: p.user?.full_name ?? "—", days: new Map() };
    const d = ist(p.punched_at);
    u.days.set(d, [...(u.days.get(d) ?? []), p]);
    byUser.set(p.user_id, u);
  }
  const summary = [...byUser].map(([id, u]) => {
    let hours = 0;
    let missingOut = 0;
    for (const list of u.days.values()) {
      const ins = list.filter((x) => x.kind === "in").map((x) => Date.parse(x.punched_at));
      const outs = list.filter((x) => x.kind === "out").map((x) => Date.parse(x.punched_at));
      if (ins.length && outs.length) hours += (Math.max(...outs) - Math.min(...ins)) / 3600000;
      else missingOut++;
    }
    return { id, name: u.name, days: u.days.size, hours: Math.round(hours * 10) / 10, missingOut };
  });

  return (
    <>
      <PageHeader title="Attendance" subtitle="Punch in and out from your phone with location and an optional selfie." />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5">
          <PunchCard next={next} projects={(projects ?? []).map((p) => ({ id: p.id, code: p.project_code }))} userId={user.id} />
          <Section title="My punches today">
            <ul className="text-[13px]">
              {myToday.map((p) => <li key={p.id} className="flex justify-between border-b border-line py-1.5"><span><StatusPill tone={p.kind === "in" ? "green" : "gray"}>{p.kind === "in" ? "In" : "Out"}</StatusPill> {p.project ? <Mono>{p.project.project_code}</Mono> : null}</span><span className="tabular">{time(p.punched_at)}</span></li>)}
              {!myToday.length && <li className="text-subtle">Not punched in yet.</li>}
            </ul>
          </Section>
        </div>
        <div className="space-y-5 lg:col-span-2">
          {team && (
            <Section title={`Team today · ${formatDate(today)}`}>
              <Table head={["Person", "Punch", "Time", "Site", "Location", "Selfie"]} minWidth={640}>
                {all.filter((p) => ist(p.punched_at) === today).map((p) => (
                  <tr key={p.id}>
                    <Td>{p.user?.full_name}</Td>
                    <Td><StatusPill tone={p.kind === "in" ? "green" : "gray"}>{p.kind === "in" ? "In" : "Out"}</StatusPill></Td>
                    <Td className="tabular">{time(p.punched_at)}</Td>
                    <Td>{p.project?.project_code ?? "Office"}</Td>
                    <Td>{p.lat ? <a href={`https://maps.google.com/?q=${p.lat},${p.lng}`} target="_blank" rel="noreferrer" className="text-primary hover:underline">Map{p.accuracy_m ? ` (±${p.accuracy_m} m)` : ""}</a> : <span className="text-warning">Not shared</span>}</Td>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <Td>{p.selfie_path && urls[p.selfie_path] ? <a href={urls[p.selfie_path]} target="_blank" rel="noreferrer"><img src={urls[p.selfie_path]} alt="Selfie" className="h-10 w-10 rounded-full object-cover" /></a> : "—"}</Td>
                  </tr>
                ))}
                {!all.some((p) => ist(p.punched_at) === today) && <EmptyRow cols={6} text="Nobody has punched in today." />}
              </Table>
            </Section>
          )}
          <Section title="Monthly summary" actions={<form action="/attendance" className="flex gap-1"><input type="month" name="month" defaultValue={month} className="input h-8 py-0" /><button className="h-8 rounded-md bg-primary px-3 text-[12px] text-white">Show</button></form>}>
            <Table head={["Person", "Days present", "Hours", "Days without punch-out"]} minWidth={520}>
              {(team ? summary : summary.filter((s) => s.id === user.id)).map((s) => (
                <tr key={s.id}><Td>{s.name}</Td><Td right>{s.days}</Td><Td right>{s.hours}</Td><Td right className={s.missingOut ? "text-warning" : ""}>{s.missingOut}</Td></tr>
              ))}
              {!summary.length && <EmptyRow cols={4} />}
            </Table>
          </Section>
        </div>
      </div>
    </>
  );
}

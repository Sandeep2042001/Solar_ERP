"use client";

import { useState, useTransition } from "react";
import { Camera, LogIn, LogOut, MapPin } from "lucide-react";
import { Button } from "@/components/ui";
import { BUCKET } from "@/components/upload";
import { createClient } from "@/lib/supabase/client";
import { punch } from "./actions";

export function PunchCard({ next, projects, userId }: { next: "in" | "out"; projects: { id: string; code: string }[]; userId: string }) {
  const [pending, start] = useTransition();
  const [selfie, setSelfie] = useState<File | null>(null);
  const [project, setProject] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  function go() {
    setMsg("Getting location…");
    const done = (lat: number | null, lng: number | null, acc: number | null) =>
      start(async () => {
        let path: string | null = null;
        if (selfie) {
          path = `attendance/${userId}/${Date.now()}.jpg`;
          const { error } = await createClient().storage.from(BUCKET).upload(path, selfie, { contentType: selfie.type });
          if (error) return setMsg(error.message);
        }
        const res = await punch({ kind: next, lat, lng, accuracy: acc, selfie: path, projectId: project || null, note: note || null });
        setMsg(res.error ?? `Punched ${next} at ${new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}${lat ? "" : " (location not shared)"}`);
        setSelfie(null);
      });
    if (!navigator.geolocation) return done(null, null, null);
    navigator.geolocation.getCurrentPosition(
      (p) => done(p.coords.latitude, p.coords.longitude, Math.round(p.coords.accuracy)),
      () => done(null, null, null),
      { enableHighAccuracy: true, timeout: 12000 },
    );
  }

  return (
    <div className="card space-y-3 p-5">
      <div className="flex items-center gap-2 text-[15px] font-semibold text-ink">
        <MapPin size={18} className="text-solar" /> {next === "in" ? "Start your day" : "End your day"}
      </div>
      <select value={project} onChange={(e) => setProject(e.target.value)} className="input">
        <option value="">Office / no specific site</option>
        {projects.map((p) => <option key={p.id} value={p.id}>At site: {p.code}</option>)}
      </select>
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" className="input" />
      <label className="flex cursor-pointer items-center gap-2 text-[13px] text-subtle">
        <Camera size={16} /> {selfie ? "Selfie added" : "Add selfie (optional)"}
        <input type="file" accept="image/*" capture="user" className="hidden" onChange={(e) => setSelfie(e.target.files?.[0] ?? null)} />
      </label>
      <Button className="h-11 w-full" disabled={pending} onClick={go} variant={next === "in" ? "primary" : "danger"}>
        {next === "in" ? <LogIn size={16} /> : <LogOut size={16} />} {pending ? "Saving…" : next === "in" ? "Punch in" : "Punch out"}
      </Button>
      {msg && <p className="text-[12px] text-subtle">{msg}</p>}
    </div>
  );
}

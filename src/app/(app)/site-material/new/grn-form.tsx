"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ScanLine, WifiOff } from "lucide-react";
import { Button, Field } from "@/components/ui";
import { BUCKET } from "@/components/upload";
import { createClient } from "@/lib/supabase/client";
import { postGrn } from "../actions";

export type GrnLine = { id: string; name: string; unit: string; serialised: boolean; pending: number };

type BarcodeDetectorLike = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };

export function GrnForm({ poId, projectId, lines }: { poId: string; projectId?: string; lines: GrnLine[] }) {
  const key = `grn-draft-${poId}`;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [date, setDate] = useState(() => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10));
  const [challanNo, setChallanNo] = useState("");
  const [challanDate, setChallanDate] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [qty, setQty] = useState<Record<string, string>>(Object.fromEntries(lines.map((l) => [l.id, String(l.pending)])));
  const [serials, setSerials] = useState<Record<string, string>>({});
  const [scanFor, setScanFor] = useState<string | null>(null);

  // Offline-safe draft on the phone.
  useEffect(() => {
    const raw = localStorage.getItem(key);
    if (raw) {
      const d = JSON.parse(raw);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restore an offline draft once on mount
      setQty(d.qty ?? {});
      setSerials(d.serials ?? {});
      setChallanNo(d.challanNo ?? "");
      setChallanDate(d.challanDate ?? "");
    }
    const on = () => setOffline(!navigator.onLine);
    on();
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", on);
    };
  }, [key]);
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify({ qty, serials, challanNo, challanDate }));
  }, [key, qty, serials, challanNo, challanDate]);

  const parse = (s: string | undefined) => (s ?? "").split(/[\s,;]+/).map((x) => x.trim().toUpperCase()).filter(Boolean);

  function submit() {
    setError(null);
    for (const l of lines) {
      const q = Number(qty[l.id] || 0);
      if (q > l.pending) return setError(`${l.name}: only ${l.pending} pending.`);
      if (l.serialised && q > 0 && parse(serials[l.id]).length !== q) return setError(`${l.name}: enter exactly ${q} serial numbers (have ${parse(serials[l.id]).length}).`);
    }
    start(async () => {
      let photoPath: string | null = null;
      if (photo) {
        photoPath = `grn/${poId}/${Date.now()}-${photo.name.replace(/[^a-z0-9.]/gi, "")}`;
        const { error: e } = await createClient().storage.from(BUCKET).upload(photoPath, photo, { contentType: photo.type });
        if (e) return setError(e.message);
      }
      const res = await postGrn({
        poId,
        date,
        challanNo,
        challanDate,
        photoPath,
        lines: lines.map((l) => ({ po_line_id: l.id, quantity: Number(qty[l.id] || 0), serials: l.serialised ? parse(serials[l.id]) : [] })),
      });
      if (res.error) return setError(res.error);
      localStorage.removeItem(key);
      router.push(`/site-material/${res.id}`);
    });
  }

  return (
    <div className="space-y-5">
      {offline && (
        <p className="flex items-center gap-1 rounded bg-warning/10 px-3 py-2 text-[13px] text-warning">
          <WifiOff size={14} /> You are offline. Entries are kept on this phone; save when the network is back.
        </p>
      )}
      <section className="card grid gap-3 p-5 sm:grid-cols-2">
        <Field label="Received on">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input" />
        </Field>
        <Field label="Vendor invoice / challan no.">
          <input value={challanNo} onChange={(e) => setChallanNo(e.target.value)} className="input" />
        </Field>
        <Field label="Challan date">
          <input type="date" value={challanDate} onChange={(e) => setChallanDate(e.target.value)} className="input" />
        </Field>
        <Field label="Photo of challan">
          <input type="file" accept="image/*" capture="environment" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} className="text-[13px]" />
        </Field>
      </section>

      {lines.map((l) => {
        const q = Number(qty[l.id] || 0);
        const count = parse(serials[l.id]).length;
        return (
          <section key={l.id} className="card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[14px] font-semibold text-ink">{l.name}</div>
                <div className="text-[12px] text-subtle">
                  Pending {l.pending} {l.unit}
                  {l.serialised && " · serial numbers required"}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-[12px] text-subtle">Received</label>
                <input value={qty[l.id] ?? ""} onChange={(e) => setQty({ ...qty, [l.id]: e.target.value })} inputMode="decimal" className="input h-9 w-24 text-right tabular" />
              </div>
            </div>
            {l.serialised && q > 0 && (
              <div className="mt-3">
                <div className="mb-1 flex items-center justify-between">
                  <span className={`text-[12px] ${count === q ? "text-cta" : "text-warning"}`}>
                    {count} of {q} serial numbers
                  </span>
                  <Button type="button" size="sm" variant="secondary" onClick={() => setScanFor(l.id)}>
                    <ScanLine size={14} /> Scan barcode
                  </Button>
                </div>
                <textarea
                  rows={3}
                  value={serials[l.id] ?? ""}
                  onChange={(e) => setSerials({ ...serials, [l.id]: e.target.value })}
                  placeholder="Scan or paste serial numbers, one per line"
                  className="input font-mono"
                />
              </div>
            )}
          </section>
        );
      })}

      {error && <p className="text-[13px] text-danger">{error}</p>}
      <div className="flex justify-end">
        <Button
          disabled={pending || offline}
          onClick={() => {
            if (window.confirm("Record this GRN? It cannot be deleted later, only reversed by the Owner.")) submit();
          }}
        >
          {pending ? "Saving…" : "Record GRN"}
        </Button>
      </div>
      {projectId && <input type="hidden" value={projectId} />}

      {scanFor && (
        <Scanner
          onClose={() => setScanFor(null)}
          onCode={(code) => {
            const cur = parse(serials[scanFor]);
            if (!cur.includes(code.toUpperCase())) setSerials({ ...serials, [scanFor]: [...cur, code.toUpperCase()].join("\n") });
          }}
        />
      )}
    </div>
  );
}

/** Camera barcode scanner using the browser's BarcodeDetector (Chrome / Android). */
function Scanner({ onCode, onClose }: { onCode: (c: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [msg, setMsg] = useState("Point the camera at the serial number barcode");
  const [last, setLast] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval>;
    const Detector = (window as unknown as { BarcodeDetector?: new (o?: unknown) => BarcodeDetectorLike }).BarcodeDetector;
    if (!Detector) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- browser capability is only known after mount
      setMsg("Barcode scanning is not supported in this browser. Use a scanner app or type / paste the serials.");
      return;
    }
    const detector = new Detector();
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" } })
      .then((s) => {
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          video.current.play();
        }
        timer = setInterval(async () => {
          if (!video.current || video.current.readyState < 2) return;
          const codes = await detector.detect(video.current).catch(() => []);
          if (codes[0]?.rawValue) {
            onCode(codes[0].rawValue);
            setLast(codes[0].rawValue);
          }
        }, 500);
      })
      .catch((e) => setMsg(e.message));
    return () => {
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onCode]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/80 p-4">
      <video ref={video} className="w-full max-w-md rounded" muted playsInline />
      <p className="mt-3 text-center text-[13px] text-white">{last ? `Added ${last}` : msg}</p>
      <Button className="mt-3" variant="secondary" onClick={onClose}>
        Done
      </Button>
    </div>
  );
}

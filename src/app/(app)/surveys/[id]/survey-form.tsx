"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { Crosshair, WifiOff } from "lucide-react";
import { Button, Field } from "@/components/ui";
import { saveSurvey } from "../actions";

type Survey = Record<string, unknown> & { id: string; status: string };

const FIELDS: { name: string; label: string; type?: "number" | "select"; options?: [string, string][] }[] = [
  { name: "roof_type", label: "Roof type", type: "select", options: [["rcc", "RCC"], ["tin_shed", "Tin shed"], ["asbestos", "Asbestos"], ["ground", "Ground mount"], ["other", "Other"]] },
  { name: "usable_area_sqft", label: "Usable roof area (sq ft)", type: "number" },
  { name: "roof_height_floors", label: "Roof height / floors" },
  { name: "shading", label: "Shading", type: "select", options: [["none", "None"], ["partial", "Partial"], ["heavy", "Heavy"]] },
  { name: "orientation", label: "Orientation", type: "select", options: [["south", "South"], ["east_west", "East-West"], ["north", "North"], ["flat", "Flat"]] },
  { name: "structure_type", label: "Structure type needed", type: "select", options: [["standard", "Standard GI"], ["elevated", "Elevated"], ["tin_shed", "Tin shed mount"], ["ground", "Ground mount"]] },
  { name: "connection_type", label: "Connection", type: "select", options: [["single_phase", "Single phase"], ["three_phase", "Three phase"]] },
  { name: "sanctioned_load_kw", label: "Sanctioned load (kW)", type: "number" },
  { name: "avg_monthly_units", label: "Avg monthly units (kWh)", type: "number" },
  { name: "earthing_condition", label: "Earthing condition", type: "select", options: [["good", "Good"], ["needs_new", "Needs new earthing"], ["none", "None"]] },
  { name: "dc_cable_m", label: "DC cable run (m)", type: "number" },
  { name: "ac_cable_m", label: "AC cable run (m)", type: "number" },
  { name: "inverter_location", label: "Inverter location" },
];

export function SurveyForm({
  survey,
  editable,
  unitsPerKw,
  photoCount,
}: {
  survey: Survey;
  editable: boolean;
  unitsPerKw: number;
  photoCount: number;
}) {
  const [state, action, pending] = useActionState(saveSurvey, {});
  const form = useRef<HTMLFormElement>(null);
  const key = `survey-draft-${survey.id}`;
  const [offline, setOffline] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [units, setUnits] = useState(String(survey.avg_monthly_units ?? ""));
  const [gps, setGps] = useState({ lat: String(survey.gps_lat ?? ""), lng: String(survey.gps_lng ?? "") });
  const [gpsMsg, setGpsMsg] = useState<string | null>(null);

  const suggested = Number(units) > 0 ? Math.max(1, Math.round((Number(units) / unitsPerKw) * 2) / 2) : null;

  // Offline-safe draft: keep every change in this phone until it is saved to the server.
  useEffect(() => {
    const raw = localStorage.getItem(key);
    if (raw && form.current) {
      const data = JSON.parse(raw) as Record<string, string>;
      for (const [k, v] of Object.entries(data)) {
        const el = form.current.elements.namedItem(k) as HTMLInputElement | null;
        if (el && "value" in el) el.value = v;
      }
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restore an offline draft once on mount
      if (data.avg_monthly_units) setUnits(data.avg_monthly_units);
      setDraftRestored(true);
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
    if (state.ok) localStorage.removeItem(key);
  }, [state, key]);

  function saveDraft() {
    if (!form.current) return;
    const data: Record<string, string> = {};
    new FormData(form.current).forEach((v, k) => typeof v === "string" && (data[k] = v));
    localStorage.setItem(key, JSON.stringify(data));
  }

  function captureGps() {
    if (!navigator.geolocation) return setGpsMsg("GPS not available on this device.");
    setGpsMsg("Getting location…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setGps({ lat: p.coords.latitude.toFixed(7), lng: p.coords.longitude.toFixed(7) });
        setGpsMsg(`Location captured (±${Math.round(p.coords.accuracy)} m)`);
        setTimeout(saveDraft, 0);
      },
      (e) => setGpsMsg(e.message),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  const v = (k: string) => (survey[k] == null ? "" : String(survey[k]));

  return (
    <form
      ref={form}
      onChange={saveDraft}
      onSubmit={(e) => {
        // Submit without React's automatic form reset, so typed values stay on screen.
        e.preventDefault();
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => action(fd));
      }}
      className="card space-y-5 p-5"
    >
      <input type="hidden" name="id" value={survey.id} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[14px] font-semibold text-ink">Site details</h2>
        {offline && (
          <span className="flex items-center gap-1 rounded bg-warning/10 px-2 py-1 text-[12px] text-warning">
            <WifiOff size={13} /> Offline: changes are kept on this phone
          </span>
        )}
        {draftRestored && !offline && <span className="text-[12px] text-info">Unsaved draft restored from this device</span>}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <Field label="GPS location">
          <div className="flex gap-2">
            <input name="gps_lat" value={gps.lat} onChange={(e) => setGps({ ...gps, lat: e.target.value })} className="input w-32 tabular" placeholder="Lat" disabled={!editable} />
            <input name="gps_lng" value={gps.lng} onChange={(e) => setGps({ ...gps, lng: e.target.value })} className="input w-32 tabular" placeholder="Lng" disabled={!editable} />
          </div>
        </Field>
        {editable && (
          <Button type="button" size="sm" variant="secondary" onClick={captureGps}>
            <Crosshair size={14} /> Use my location
          </Button>
        )}
        {gpsMsg && <span className="text-[12px] text-subtle">{gpsMsg}</span>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {FIELDS.map((f) => (
          <Field key={f.name} label={f.label}>
            {f.type === "select" ? (
              <select name={f.name} defaultValue={v(f.name)} className="input" disabled={!editable}>
                <option value="">Select</option>
                {f.options!.map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                name={f.name}
                defaultValue={v(f.name)}
                inputMode={f.type === "number" ? "decimal" : undefined}
                className="input"
                disabled={!editable}
                onChange={f.name === "avg_monthly_units" ? (e) => setUnits(e.target.value) : undefined}
              />
            )}
          </Field>
        ))}
        <Field label="Recommended system size (kWp)" hint={suggested ? `Suggested ${suggested} kWp from ${units} units/month` : "Enter monthly units to get a suggestion"}>
          <div className="flex gap-2">
            <input name="recommended_kwp" defaultValue={v("recommended_kwp")} inputMode="decimal" className="input" disabled={!editable} />
            {editable && suggested && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  const el = form.current?.elements.namedItem("recommended_kwp") as HTMLInputElement;
                  el.value = String(suggested);
                  saveDraft();
                }}
              >
                Use
              </Button>
            )}
          </div>
        </Field>
      </div>
      <Field label="Notes">
        <textarea name="notes" rows={3} defaultValue={v("notes")} className="input" disabled={!editable} />
      </Field>

      {state.error && <p className="text-[13px] text-danger">{state.error}</p>}
      {state.ok && <p className="text-[13px] text-cta">{state.ok}</p>}
      {editable && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" name="intent" value="save" disabled={pending || offline} variant="secondary">
            {pending ? "Saving…" : "Save"}
          </Button>
          {survey.status !== "completed" && (
            <Button type="submit" name="intent" value="complete" disabled={pending || offline}>
              Mark completed
            </Button>
          )}
          <span className="text-[12px] text-subtle">{photoCount} photo(s) added · completing needs 4 photos and a recommended size</span>
        </div>
      )}
    </form>
  );
}

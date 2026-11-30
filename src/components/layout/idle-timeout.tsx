"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

/** Signs the user out after `minutes` without any activity (spec: 30 min, configurable). */
export function IdleTimeout({ minutes }: { minutes: number }) {
  useEffect(() => {
    const limit = Math.max(1, minutes) * 60_000;
    let timer: ReturnType<typeof setTimeout>;

    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        await createClient().auth.signOut();
        // Full reload on purpose: clears all in-memory data after sign-out.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.href = "/login?error=idle";
      }, limit);
    };

    const events = ["mousemove", "keydown", "click", "touchstart", "scroll"] as const;
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [minutes]);

  return null;
}

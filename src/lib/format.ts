// Indian formats everywhere: ₹ with lakh grouping (₹2,21,100), dates as DD MMM YYYY.

const inr0 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

/** ₹2,21,100 (paise shown only when present, or when `paise` is true). */
export function formatINR(value: number | string | null | undefined, opts: { paise?: boolean } = {}): string {
  if (value === null || value === undefined || value === "") return "—";
  const n = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(n)) return "—";
  const hasPaise = Math.round(n * 100) % 100 !== 0;
  const s = opts.paise || hasPaise ? inr2.format(Math.abs(n)) : inr0.format(Math.abs(n));
  return `${n < 0 ? "-" : ""}₹${s}`;
}

/** Short form for tiles: ₹14.8 L, ₹1.2 Cr. */
export function formatINRShort(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  const abs = Math.abs(value);
  if (abs >= 1e7) return `₹${(value / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `₹${(value / 1e5).toFixed(2)} L`;
  return formatINR(value);
}

export function formatNumber(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  return num.format(Number(value));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** 25 Nov 2026. Accepts Date, ISO string or YYYY-MM-DD (treated as a calendar date, no timezone shift). */
export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "—";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split("-").map(Number);
    return `${String(d).padStart(2, "0")} ${MONTHS[m - 1]} ${y}`;
  }
  const dt = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(dt.getTime())) return "—";
  const parts = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).formatToParts(dt);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("day")} ${get("month")} ${get("year")}`;
}

/** 25 Nov 2026, 4:05 PM (IST). */
export function formatDateTime(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const dt = typeof value === "string" ? new Date(value) : value;
  const time = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(dt);
  return `${formatDate(dt)}, ${time.toUpperCase()}`;
}

/** Today's date in India as YYYY-MM-DD. */
export function todayIST(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

/** 98290 12345 */
export function formatMobile(m: string | null | undefined): string {
  if (!m) return "—";
  return m.length === 10 ? `${m.slice(0, 5)} ${m.slice(5)}` : m;
}

export function whatsappLink(mobile: string, text?: string): string {
  const q = text ? `?text=${encodeURIComponent(text)}` : "";
  return `https://wa.me/91${mobile}${q}`;
}

/** Current time in ms (server components render once per request). */
export function nowMs(): number {
  return Date.now();
}

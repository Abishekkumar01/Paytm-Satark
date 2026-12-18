// Small, pure time helpers for the Trust area (IST-aware, drift-corrected against the server's `now`).
import * as React from "react";

export const IST_OFFSET_MS = 330 * 60 * 1000;
export const DAY_MS = 86_400_000;

/** Server-anchored clock: starts at `serverNow` and advances with the local clock, re-rendering every `everyMs`. */
export function useServerNow(serverNow: string | undefined, everyMs = 30_000): number {
  const drift = React.useMemo(() => (serverNow ? new Date(serverNow).getTime() - Date.now() : 0), [serverNow]);
  const [now, setNow] = React.useState(() => Date.now() + drift);
  React.useEffect(() => {
    setNow(Date.now() + drift);
    const t = setInterval(() => setNow(Date.now() + drift), everyMs);
    return () => clearInterval(t);
  }, [drift, everyMs]);
  return now;
}

/** The next midnight in IST after `ms` (epoch ms). */
export function nextIstMidnight(ms: number): number {
  const ist = ms + IST_OFFSET_MS;
  return Math.floor(ist / DAY_MS) * DAY_MS + DAY_MS - IST_OFFSET_MS;
}

/** How many IST midnights lie in (a, b]. */
export function istMidnightsBetween(a: number, b: number): number {
  if (b <= a) return 0;
  return Math.floor((b + IST_OFFSET_MS) / DAY_MS) - Math.floor((a + IST_OFFSET_MS) / DAY_MS);
}

/** "2d 4h" / "6h 12m" / "12m" for a duration in ms (sign ignored). */
export function shortDur(ms: number): string {
  const m = Math.max(0, Math.round(Math.abs(ms) / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${mm}m`;
  return `${mm}m`;
}

export const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

export function fmtIst(ms: number, opts: Intl.DateTimeFormatOptions): string {
  return new Date(ms).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", ...opts });
}

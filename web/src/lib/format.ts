import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...v: ClassValue[]) => twMerge(clsx(v));

/** ₹1,23,456 (Indian grouping). `compact` → ₹1.2L / ₹4.5K. */
export function inr(n: number | null | undefined, opts: { compact?: boolean; decimals?: number } = {}): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  const sign = n < 0 ? "−" : "";
  const a = Math.abs(n);
  if (opts.compact) {
    if (a >= 1e7) return `${sign}₹${(a / 1e7).toFixed(1).replace(/\.0$/, "")}Cr`;
    if (a >= 1e5) return `${sign}₹${(a / 1e5).toFixed(1).replace(/\.0$/, "")}L`;
    if (a >= 1e3) return `${sign}₹${(a / 1e3).toFixed(1).replace(/\.0$/, "")}K`;
  }
  return sign + "₹" + a.toLocaleString("en-IN", { maximumFractionDigits: opts.decimals ?? 0, minimumFractionDigits: opts.decimals ?? 0 });
}

export function fmtDate(iso: string, withTime = false): string {
  const d = new Date(iso);
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}), timeZone: "Asia/Kolkata" });
}
export function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
}
export function timeAgo(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
/** "1d 4h 12m" for a duration in hours (negative allowed → "overdue by …" handled by caller). */
export function dur(hours: number): string {
  const m = Math.round(Math.abs(hours) * 60);
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  return [d && `${d}d`, h && `${h}h`, `${mm}m`].filter(Boolean).join(" ");
}

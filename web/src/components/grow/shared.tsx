"use client";
// Small helpers shared inside the Grow area: a fetch-with-state hook that refetches on `version`, error toasts that
// always carry the error id, and the chart tooltip shell.
import * as React from "react";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { useApp } from "@/components/providers";
import { cn } from "@/lib/format";

export function errInfo(e: unknown): { message: string; errorId?: string } {
  if (e instanceof ApiError) return { message: e.message, errorId: e.errorId };
  return { message: e instanceof Error ? e.message : String(e) };
}

export function toastError(title: string, e: unknown) {
  const { message, errorId } = errInfo(e);
  toast.error(title, { description: errorId ? `${message} · Error ID: ${errorId}` : message });
}

export function useLoad<T>(fn: () => Promise<T>) {
  const { version } = useApp();
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<{ message: string; errorId?: string } | null>(null);
  const [loading, setLoading] = React.useState(true);
  const fnRef = React.useRef(fn);
  fnRef.current = fn;
  const [tick, setTick] = React.useState(0);

  React.useEffect(() => {
    let alive = true;
    setLoading(true);
    fnRef.current()
      .then((d) => { if (alive) { setData(d); setError(null); } })
      .catch((e) => { if (alive) setError(errInfo(e)); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [version, tick]);

  return { data, setData, error, loading, reload: () => setTick((x) => x + 1) };
}

/** Matte tooltip card used by every Grow chart. */
export function ChartTip({ title, rows, className }: { title: React.ReactNode; rows: { label: React.ReactNode; value: React.ReactNode; color?: string }[]; className?: string }) {
  return (
    <div className={cn("min-w-[150px] rounded-2xl border border-line bg-surface/95 px-3 py-2.5 text-[12px] shadow-pop backdrop-blur-sm", className)}>
      <p className="mb-1.5 font-bold text-ink">{title}</p>
      <div className="space-y-1">
        {rows.map((r, i) => (
          <div key={i} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-ink-2">
              {r.color && <span className="h-2 w-2 rounded-full" style={{ background: r.color }} aria-hidden />}
              {r.label}
            </span>
            <span className="tnum font-semibold text-ink">{r.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export const C = {
  brand: "#00A3E0",
  deep: "#0A2A66",
  ok: "#1F9D6B",
  warn: "#D98E04",
  danger: "#D64545",
  violet: "#6B5BD6",
  muted: "#8A93A3",
  line: "#E7E5DE",
  ink: "#0E1A2B",
};

/** Respect prefers-reduced-motion for Recharts animations. */
export function useReducedMotion(): boolean {
  const [r, setR] = React.useState(false);
  React.useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setR(m.matches);
    const on = () => setR(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return r;
}

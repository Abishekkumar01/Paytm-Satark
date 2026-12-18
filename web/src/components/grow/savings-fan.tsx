"use client";
// The Galla fan chart: the p10–p90 band of cumulative savings as a soft area, the p50 path as a line, the goal as a
// dashed reference, and today's saved amount as the starting dot. Shared: Meera's goal card renders this too.
import * as React from "react";
import { Area, ComposedChart, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CalendarClock, CloudRain, Info, TrendingUp } from "lucide-react";
import type { SavingsSim } from "@/lib/types";
import { fmtDate, inr } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { growDict } from "./i18n";
import { C, ChartTip, useReducedMotion } from "./shared";

type Row = { week: number; p10: number; p50: number; p90: number; band: [number, number] };

export function SavingsFan({ sim, target, saved }: { sim: SavingsSim; target: number; saved: number }) {
  const t = useT(growDict);
  const reduced = useReducedMotion();
  const gid = React.useId().replace(/:/g, "");

  const fast = Math.min(sim.weeks_p10, sim.weeks_p90);
  const slow = Math.max(sim.weeks_p10, sim.weeks_p90);
  const done = saved >= target;

  const rows = React.useMemo<Row[]>(() => {
    const fan = [...sim.fan].sort((a, b) => a.week - b.week);
    const out: Row[] = [];
    if (!fan.length || fan[0].week > 0) out.push({ week: 0, p10: saved, p50: saved, p90: saved, band: [saved, saved] });
    for (const f of fan) out.push({ ...f, band: [Math.min(f.p10, f.p90), Math.max(f.p10, f.p90)] });
    // Show a little past the slow case so the story ends where the goal is met, not on a long flat tail.
    const horizon = Math.min(out[out.length - 1]?.week ?? 52, Math.max(8, Math.ceil(slow * 1.15) + 1));
    return out.filter((r) => r.week <= horizon);
  }, [sim.fan, saved, slow]);

  const yMax = Math.max(target * 1.08, ...rows.map((r) => r.p90));
  const lastWeek = rows[rows.length - 1]?.week ?? 0;

  return (
    <div className="space-y-4">
      <div>
        <p className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-muted">
          <CalendarClock className="h-3.5 w-3.5" aria-hidden />
          {done ? t("reached") : t("weeks_approx", { n: Math.round(sim.weeks_p50) })}
        </p>
        <p className="mt-1 text-[22px] font-bold leading-tight tracking-tight text-ink sm:text-[26px]">
          {t("most_likely", { date: fmtDate(sim.eta_p50) })}
        </p>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-ok/10 px-2 py-0.5 font-semibold text-ok">{t("fast_case", { n: Math.round(fast) })}</span>
          <span aria-hidden className="text-muted">·</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-warn/12 px-2 py-0.5 font-semibold text-[#a86e00]">{t("slow_case", { n: Math.round(slow) })}</span>
        </p>
      </div>

      <div className="relative -mx-1 h-[220px] sm:h-[250px]" role="img" aria-label={t("chart_aria")}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 14, right: 12, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={`band-${gid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={C.brand} stopOpacity={0.26} />
                <stop offset="100%" stopColor={C.brand} stopOpacity={0.08} />
              </linearGradient>
            </defs>
            <XAxis
              dataKey="week" type="number" domain={[0, lastWeek]} tickLine={false} axisLine={false}
              tick={{ fontSize: 11, fill: C.muted }} tickMargin={8} allowDecimals={false}
              tickFormatter={(w: number) => (w === 0 ? t("start") : t("wk", { n: w }))}
            />
            <YAxis
              domain={[0, Math.ceil(yMax / 500) * 500]} tickLine={false} axisLine={false} width={48}
              tick={{ fontSize: 11, fill: C.muted }} tickFormatter={(v: number) => inr(v, { compact: true })} tickCount={4}
            />
            <Tooltip
              cursor={{ stroke: C.line, strokeWidth: 1.5 }}
              content={({ active, payload }) => {
                const r = active && payload?.[0]?.payload as Row | undefined;
                if (!r) return null;
                return (
                  <ChartTip
                    title={r.week === 0 ? t("start") : t("week_n", { n: r.week })}
                    rows={[
                      { label: t("likely"), value: inr(r.p50), color: C.deep },
                      { label: t("range"), value: `${inr(r.band[0], { compact: true })} – ${inr(r.band[1], { compact: true })}`, color: C.brand },
                    ]}
                  />
                );
              }}
            />
            <Area
              type="monotone" dataKey="band" stroke="none" fill={`url(#band-${gid})`} name={t("range")}
              isAnimationActive={!reduced} animationDuration={900} animationEasing="ease-out"
            />
            <ReferenceLine
              y={target} stroke={C.ok} strokeDasharray="5 5" strokeWidth={1.5} ifOverflow="extendDomain"
              label={{ value: t("goal_line", { amt: inr(target, { compact: true }) }), position: "insideTopLeft", fill: C.ok, fontSize: 11, fontWeight: 700 }}
            />
            <Line
              type="monotone" dataKey="p50" stroke={C.deep} strokeWidth={2.5} dot={false} name={t("likely")}
              activeDot={{ r: 5, fill: C.deep, stroke: "#fff", strokeWidth: 2 }}
              isAnimationActive={!reduced} animationDuration={1100} animationEasing="ease-out"
            />
            <ReferenceDot x={0} y={saved} r={5} fill="#fff" stroke={C.deep} strokeWidth={2.5} />
            {!done && sim.weeks_p50 <= lastWeek && (
              <ReferenceDot x={Math.round(sim.weeks_p50)} y={target} r={6} fill={C.ok} stroke="#fff" strokeWidth={2.5} />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] text-muted" aria-hidden>
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-brand-deep" />{t("likely")}</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded bg-brand/20" />{t("range")}</span>
        <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-ok" />{t("goal_line", { amt: "" }).trim()}</span>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div className="flex items-start gap-2.5 rounded-2xl bg-ok/[.07] px-3.5 py-3">
          <CloudRain className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden />
          <p className="text-[13px] font-semibold text-ink">{t("lean_save", { amt: inr(sim.lean_week_saving) })}</p>
        </div>
        <div className="flex items-start gap-2.5 rounded-2xl bg-brand/[.07] px-3.5 py-3">
          <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
          <p className="text-[13px] font-semibold text-ink">{t("typical_week", { amt: inr(sim.per_week_p50) })}</p>
        </div>
      </div>
      {sim.note && (
        <p className="flex items-start gap-2 text-[12.5px] leading-relaxed text-ink-2">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" aria-hidden />
          {sim.note}
        </p>
      )}
    </div>
  );
}

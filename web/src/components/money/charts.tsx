"use client";
// Money charts (Recharts): weekly earned-vs-spent bars, daily earnings area, category spend donut.
// Calm by design: no gridlines, brand colours, custom tooltips, tabular numbers.
import * as React from "react";
import {
  Area, AreaChart, Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { inr, fmtDate, cn } from "@/lib/format";

const BRAND = "#00A3E0";
const DEEP = "#0A2A66";
const INK_SOFT = "rgba(14,26,43,.14)";
export const CAT_COLORS = ["#0A2A66", "#00A3E0", "#6B5BD6", "#1F9D6B", "#D98E04", "#D64545", "#8A93A3"];

type TipRow = { name: string; value: number; color: string };
export function ChartTip({ title, rows }: { title: string; rows: TipRow[] }) {
  return (
    <div className="min-w-[140px] rounded-2xl border border-line bg-surface px-3.5 py-2.5 text-[12.5px] shadow-pop">
      <p className="mb-1.5 font-semibold text-ink">{title}</p>
      {rows.map((r) => (
        <div key={r.name} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-ink-2"><span className="h-2 w-2 rounded-full" style={{ background: r.color }} />{r.name}</span>
          <span className="tnum font-semibold text-ink">{inr(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

const axis = { tick: { fill: "#8A93A3", fontSize: 11 }, tickLine: false, axisLine: false } as const;

function weekLabel(w: string) {
  // "2026-W48" or an ISO date; show something short either way.
  const d = new Date(w);
  if (!Number.isNaN(d.getTime())) return fmtDate(w);
  const m = /W(\d+)/.exec(w);
  return m ? `W${m[1]}` : w;
}

export function WeeklyBars({ data, labels }: { data: { week: string; earned: number; spent: number }[]; labels: { earned: string; spent: string } }) {
  const rows = data.map((d) => ({ ...d, label: weekLabel(d.week) }));
  return (
    <div className="h-56 w-full" role="img" aria-label={`${labels.earned} / ${labels.spent}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} barGap={3} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
          <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={14} />
          <YAxis {...axis} width={48} tickFormatter={(v: number) => inr(v, { compact: true })} />
          <Tooltip cursor={{ fill: "rgba(14,26,43,.04)", radius: 10 }}
            content={({ active, payload, label }) => active && payload?.length ? (
              <ChartTip title={String(label)} rows={[
                { name: labels.earned, value: Number(payload[0]?.payload.earned), color: DEEP },
                { name: labels.spent, value: Number(payload[0]?.payload.spent), color: BRAND },
              ]} />
            ) : null} />
          <Bar dataKey="earned" fill={DEEP} radius={[6, 6, 6, 6]} maxBarSize={14} animationDuration={700} />
          <Bar dataKey="spent" fill={BRAND} fillOpacity={0.55} radius={[6, 6, 6, 6]} maxBarSize={14} animationDuration={700} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function DailyArea({ data, label }: { data: { date: string; earned: number; spent: number }[]; label: string }) {
  const id = React.useId().replace(/:/g, "");
  const rows = data.map((d) => ({ ...d, label: fmtDate(d.date) }));
  const avg = data.length ? data.reduce((s, d) => s + d.earned, 0) / data.length : 0;
  return (
    <div className="h-48 w-full" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
          <defs>
            <linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={BRAND} stopOpacity={0.28} />
              <stop offset="100%" stopColor={BRAND} stopOpacity={0} />
            </linearGradient>
          </defs>
          <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={24} />
          <YAxis {...axis} width={48} tickFormatter={(v: number) => inr(v, { compact: true })} domain={[0, "auto"]} />
          <Tooltip cursor={{ stroke: INK_SOFT, strokeDasharray: "3 3" }}
            content={({ active, payload, label: l }) => active && payload?.length ? (
              <ChartTip title={String(l)} rows={[{ name: label, value: Number(payload[0]?.payload.earned), color: BRAND }]} />
            ) : null} />
          <Area type="monotone" dataKey="earned" stroke={BRAND} strokeWidth={2.25} fill={`url(#g${id})`} animationDuration={800}
            activeDot={{ r: 4.5, fill: BRAND, stroke: "#fff", strokeWidth: 2 }} />
          {avg > 0 && (
            <Area type="monotone" dataKey={() => avg} stroke={INK_SOFT} strokeDasharray="4 4" strokeWidth={1.25} fill="none" isAnimationActive={false} activeDot={false} />
          )}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CategoryDonut({ data, totalLabel, className }: { data: { category: string; amount: number }[]; totalLabel: string; className?: string }) {
  const total = data.reduce((s, d) => s + d.amount, 0);
  const [active, setActive] = React.useState<number | null>(null);
  const shown = active !== null ? data[active] : null;
  return (
    <div className={cn("flex flex-col items-center gap-5 sm:flex-row", className)}>
      <div className="relative h-44 w-44 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="amount" nameKey="category" innerRadius="68%" outerRadius="100%" paddingAngle={2} cornerRadius={6}
              stroke="none" animationDuration={800} onMouseLeave={() => setActive(null)} onMouseEnter={(_, i) => setActive(i)}>
              {data.map((d, i) => <Cell key={d.category} fill={CAT_COLORS[i % CAT_COLORS.length]} fillOpacity={active === null || active === i ? 1 : 0.35} />)}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="text-[11px] font-medium text-muted">{shown ? shown.category : totalLabel}</p>
            <p className="tnum text-[17px] font-bold text-ink">{inr(shown ? shown.amount : total)}</p>
          </div>
        </div>
      </div>
      <ul className="w-full space-y-2">
        {data.map((d, i) => (
          <li key={d.category} onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)}
            className={cn("flex items-center justify-between gap-3 rounded-xl px-2 py-1 text-[13px] transition-colors", active === i && "bg-ink/[.04]")}>
            <span className="flex items-center gap-2 text-ink-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: CAT_COLORS[i % CAT_COLORS.length] }} />{d.category}
            </span>
            <span className="tnum font-semibold text-ink">{inr(d.amount)} <span className="ml-1 text-[11px] font-medium text-muted">{total ? Math.round((d.amount / total) * 100) : 0}%</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

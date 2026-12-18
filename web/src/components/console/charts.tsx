"use client";
// Trust Pulse charts (Recharts): calm brand palette, no grid clutter, custom tooltips.
import * as React from "react";
import { Area, AreaChart, Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { AgentMetrics, Case } from "@/lib/types";
import { CATEGORY_COLOR, CATEGORY_LABEL } from "./common";

const C = { brand: "#00A3E0", deep: "#0A2A66", ok: "#1F9D6B", violet: "#6B5BD6", muted: "#8A93A3", line: "#E7E5DE", ink2: "#4A5568" };

type TipPayload = { name?: string | number; value?: number | string; color?: string; payload?: Record<string, unknown> };
function ChartTip({ active, payload, label, labelFmt }: { active?: boolean; payload?: ReadonlyArray<TipPayload>; label?: string | number; labelFmt?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  const title = label !== undefined && label !== "" ? (labelFmt ? labelFmt(String(label)) : String(label)) : undefined;
  return (
    <div className="min-w-[140px] rounded-2xl border border-line bg-surface px-3.5 py-2.5 shadow-pop">
      {title && <div className="mb-1.5 text-[11.5px] font-semibold text-muted">{title}</div>}
      {payload.map((p, i) => (
        <div key={i} className="flex items-center justify-between gap-4 text-[12.5px]">
          <span className="flex items-center gap-1.5 text-ink-2">
            <span className="h-2 w-2 rounded-full" style={{ background: p.color || (p.payload?.fill as string) }} />
            {String(p.name)}
          </span>
          <span className="font-semibold tnum text-ink">{Number(p.value).toLocaleString("en-IN")}</span>
        </div>
      ))}
    </div>
  );
}

const dayLabel = (d: string) => {
  const dt = new Date(d.length <= 10 ? d + "T00:00:00+05:30" : d);
  return Number.isNaN(dt.getTime()) ? d : dt.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
};

export function DailyCasesChart({ data }: { data: AgentMetrics["daily_cases"] }) {
  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="gOpened" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={C.brand} stopOpacity={0.22} />
              <stop offset="100%" stopColor={C.brand} stopOpacity={0} />
            </linearGradient>
            <linearGradient id="gResolved" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={C.ok} stopOpacity={0.18} />
              <stop offset="100%" stopColor={C.ok} stopOpacity={0} />
            </linearGradient>
          </defs>
          <XAxis dataKey="date" tickFormatter={dayLabel} tick={{ fontSize: 11, fill: C.muted }} axisLine={false} tickLine={false} minTickGap={24} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: C.muted }} axisLine={false} tickLine={false} width={40} />
          <Tooltip content={<ChartTip labelFmt={dayLabel} />} cursor={{ stroke: C.line, strokeWidth: 1 }} />
          <Area type="monotone" dataKey="opened" name="Opened" stroke={C.brand} strokeWidth={2} fill="url(#gOpened)" dot={false} activeDot={{ r: 4, strokeWidth: 0 }} />
          <Area type="monotone" dataKey="resolved" name="Resolved" stroke={C.ok} strokeWidth={2} fill="url(#gResolved)" dot={false} activeDot={{ r: 4, strokeWidth: 0 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CategoryBars({ data }: { data: Record<string, number> }) {
  const rows = Object.entries(data)
    .map(([k, n]) => ({ key: k, name: CATEGORY_LABEL[k as Case["category"]] || k, value: n, fill: CATEGORY_COLOR[k as Case["category"]] || C.muted }))
    .sort((a, b) => b.value - a.value);
  return (
    <div className="w-full" style={{ height: Math.max(160, rows.length * 38) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 24, left: 0, bottom: 0 }} barCategoryGap={10}>
          <XAxis type="number" hide allowDecimals={false} />
          <YAxis type="category" dataKey="name" width={118} tick={{ fontSize: 12, fill: C.ink2 }} axisLine={false} tickLine={false} />
          <Tooltip content={<ChartTip />} cursor={{ fill: "rgba(14,26,43,.03)" }} />
          <Bar dataKey="value" name="Cases" radius={[0, 8, 8, 0]} label={{ position: "right", fontSize: 11.5, fill: C.ink2 }}>
            {rows.map((r) => <Cell key={r.key} fill={r.fill} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const CHANNEL_COLOR: Record<string, string> = { voice: C.violet, chat: C.brand, app: C.deep };
const CHANNEL_NAME: Record<string, string> = { voice: "Voice", chat: "Chat", app: "App" };

export function ChannelDonut({ data }: { data: Record<string, number> }) {
  const rows = Object.entries(data).map(([k, v]) => ({ key: k, name: CHANNEL_NAME[k] || k, value: v, fill: CHANNEL_COLOR[k] || C.muted }));
  const total = rows.reduce((s, r) => s + r.value, 0);
  return (
    <div className="flex items-center gap-5">
      <div className="relative h-[170px] w-[170px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Tooltip content={<ChartTip />} />
            <Pie data={rows} dataKey="value" nameKey="name" innerRadius={56} outerRadius={80} paddingAngle={3} stroke="none" cornerRadius={6}>
              {rows.map((r) => <Cell key={r.key} fill={r.fill} />)}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="text-[22px] font-bold tnum leading-none">{total}</div>
            <div className="mt-1 text-[11px] text-muted">cases</div>
          </div>
        </div>
      </div>
      <ul className="flex min-w-0 flex-1 flex-col gap-2.5">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center justify-between gap-3 text-[13px]">
            <span className="flex items-center gap-2 text-ink-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: r.fill }} />{r.name}</span>
            <span className="font-semibold tnum">{total ? Math.round((r.value / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Tiny inline sparkline for KPI tiles (pure SVG, no axes). */
export function Spark({ values, color = C.brand, className }: { values: number[]; color?: string; className?: string }) {
  const id = React.useId();
  if (values.length < 2) return null;
  const w = 96, h = 28, max = Math.max(...values, 1), min = Math.min(...values, 0);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 2 - ((v - min) / (max - min || 1)) * (h - 4)]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={className} width="100%" height={h} preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.2} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={`${d} L${w},${h} L0,${h} Z`} fill={`url(#${id})`} />
      <path d={d} fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

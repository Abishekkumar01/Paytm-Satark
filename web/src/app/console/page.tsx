"use client";
// Trust Pulse: trust as a measurable business metric (RBI TAT compliance, compensation, deflection, fraud response).
import * as React from "react";
import Link from "next/link";
import {
  AlarmClock, ArrowRight, BadgeIndianRupee, CheckCircle2, Clock3, Gauge, Hourglass, Inbox, MessagesSquare, PiggyBank,
  ShieldAlert, Siren, TrendingDown, TrendingUp, Zap,
} from "lucide-react";
import { api } from "@/lib/api";
import type { AgentMetrics } from "@/lib/types";
import { cn, inr, timeAgo } from "@/lib/format";
import { Card, CountUp, Item, SectionTitle, Skeleton, Stagger } from "@/components/ui/primitives";
import { useConsole, useLoad } from "@/components/console/console-context";
import { ApiErrorView, byBreachRisk, CategoryChip, ChannelIcon, isOpen, PageHeader, PriorityBadge, SlaCell, StatusBadge } from "@/components/console/common";
import { CategoryBars, ChannelDonut, DailyCasesChart, Spark } from "@/components/console/charts";

type Tone = "brand" | "ok" | "warn" | "danger" | "violet" | "neutral";
const TONE: Record<Tone, { icon: string; spark: string; text: string }> = {
  brand: { icon: "bg-brand/10 text-brand", spark: "#00A3E0", text: "text-ink" },
  ok: { icon: "bg-ok/10 text-ok", spark: "#1F9D6B", text: "text-ink" },
  warn: { icon: "bg-warn/12 text-warn", spark: "#D98E04", text: "text-ink" },
  danger: { icon: "bg-danger/10 text-danger", spark: "#D64545", text: "text-danger" },
  violet: { icon: "bg-violet/10 text-violet", spark: "#6B5BD6", text: "text-ink" },
  neutral: { icon: "bg-ink/[.05] text-ink-2", spark: "#8A93A3", text: "text-ink" },
};

function Trend({ delta, goodWhenUp, suffix = "vs prev 7d" }: { delta: number | null; goodWhenUp: boolean; suffix?: string }) {
  if (delta === null || !Number.isFinite(delta)) return null;
  const up = delta >= 0;
  const good = up === goodWhenUp || delta === 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span className={cn("inline-flex items-center gap-1 text-[11.5px] font-semibold", good ? "text-ok" : "text-danger")}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {up ? "+" : "−"}{Math.abs(Math.round(delta))}% <span className="font-medium text-muted">{suffix}</span>
    </span>
  );
}

function Kpi({ label, value, sub, icon: Icon, tone = "neutral", spark, trend, hero, className }: {
  label: string; value: React.ReactNode; sub?: React.ReactNode; icon: React.ElementType; tone?: Tone; spark?: number[];
  trend?: React.ReactNode; hero?: boolean; className?: string;
}) {
  const t = TONE[tone];
  return (
    <Card className={cn("flex h-full min-w-0 flex-col justify-between gap-3 overflow-hidden", hero ? "p-5" : "p-4", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className={cn("grid shrink-0 place-items-center rounded-xl", hero ? "h-9 w-9" : "h-8 w-8", t.icon)}><Icon className="h-4 w-4" aria-hidden /></span>
          <span className="text-[12.5px] font-semibold leading-tight text-ink-2">{label}</span>
        </div>
      </div>
      <div>
        {spark && <Spark values={spark} color={t.spark} className="mb-2 block opacity-90" />}
        <div className={cn("font-bold tracking-tight tnum", hero ? "text-[30px] leading-none" : "text-[24px] leading-none", t.text)}>{value}</div>
        {(sub || trend) && (
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
            {trend}
            {sub && <span>{sub}</span>}
          </div>
        )}
      </div>
    </Card>
  );
}

function weekDelta(series: number[]): number | null {
  if (series.length < 14) return null;
  const last = series.slice(-7).reduce((a, b) => a + b, 0);
  const prev = series.slice(-14, -7).reduce((a, b) => a + b, 0);
  if (!prev) return last ? 100 : 0;
  return ((last - prev) / prev) * 100;
}

function PulseSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[142px] rounded-[24px]" />)}</div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-[112px] rounded-[24px]" />)}</div>
      <div className="grid gap-4 xl:grid-cols-3"><Skeleton className="h-[320px] rounded-[24px] xl:col-span-2" /><Skeleton className="h-[320px] rounded-[24px]" /></div>
    </div>
  );
}

export default function PulsePage() {
  const { version } = useConsole();
  const m = useLoad(() => api.metrics(), [version]);
  const q = useLoad(() => api.agentCases(), [version]);

  return (
    <div>
      <PageHeader
        title="Trust Pulse"
        sub="Trust as a measurable business metric: RBI turnaround compliance, compensation exposure and fraud response, live."
        actions={<Link href="/console/cases" className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand-deep px-3.5 text-[13px] font-semibold text-white hover:bg-[#0d3580]"><Inbox className="h-4 w-4" aria-hidden />Open queue</Link>}
      />
      {m.loading && !m.data ? <PulseSkeleton /> : m.error && !m.data ? <ApiErrorView error={m.error} onRetry={() => m.reload()} /> : m.data ? <Pulse m={m.data} queue={q} /> : null}
    </div>
  );
}

function Pulse({ m, queue }: { m: AgentMetrics; queue: ReturnType<typeof useLoad<Awaited<ReturnType<typeof api.agentCases>>>> }) {
  const opened = m.daily_cases.map((d) => d.opened);
  const resolved = m.daily_cases.map((d) => d.resolved);
  const tatTone: Tone = m.tat_compliance_pct >= 95 ? "ok" : m.tat_compliance_pct >= 85 ? "warn" : "danger";

  return (
    <Stagger className="flex flex-col gap-5">
      {/* Hero KPIs: the four numbers that tie trust to money */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Item><Kpi hero label="Breached RBI TAT" icon={Siren} tone={m.breached ? "danger" : "ok"}
          value={<CountUp value={m.breached} money={false} />}
          sub={m.breached ? "open cases past the legal deadline" : "no case past its legal deadline"} /></Item>
        <Item><Kpi hero label="TAT compliance" icon={Gauge} tone={tatTone}
          value={<><CountUp value={Math.round(m.tat_compliance_pct)} money={false} />%</>}
          sub="resolved within the RBI turnaround time" /></Item>
        <Item><Kpi hero label="Compensation accrued" icon={BadgeIndianRupee} tone={m.compensation_accrued_total ? "danger" : "ok"}
          value={<CountUp value={m.compensation_accrued_total} />}
          sub="what late resolution is costing (₹100/day/case)" /></Item>
        <Item><Kpi hero label="Compensation avoidable" icon={PiggyBank} tone="ok"
          value={<CountUp value={m.compensation_avoided_est} />}
          sub={<>Resolve the at-risk queue today to avoid <b className="text-ink-2">{inr(m.compensation_avoided_est)}</b></>} /></Item>
      </div>

      {/* Operational KPIs */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <Item><Kpi label="Open cases" icon={Inbox} tone="brand" spark={opened.slice(-14)} value={<CountUp value={m.open} money={false} />}
          trend={<Trend delta={weekDelta(opened)} goodWhenUp={false} suffix="opened" />} /></Item>
        <Item><Kpi label="At risk (next 6h)" icon={AlarmClock} tone={m.at_risk ? "warn" : "neutral"} value={<CountUp value={m.at_risk} money={false} />} sub="deadline within 6 hours" /></Item>
        <Item><Kpi label="Scams flagged (7d)" icon={ShieldAlert} tone="violet" value={<CountUp value={m.scams_flagged_7d} money={false} />} sub="by Scam X-Ray" /></Item>
        <Item><Kpi label="Golden-hour cases" icon={Zap} tone="danger" value={<CountUp value={m.golden_hour_cases} money={false} />} sub="fraud reported ≤2h" /></Item>
        <Item><Kpi label="Self-serve deflection" icon={MessagesSquare} tone="ok" value={<><CountUp value={Math.round(m.deflection_rate_pct)} money={false} />%</>} sub="resolved without a ticket" /></Item>
        <Item><Kpi label="Median resolution" icon={Clock3} tone="neutral" spark={resolved.slice(-14)}
          value={<span>{m.median_resolution_hours.toFixed(1)}<span className="ml-0.5 text-[15px] font-semibold text-muted">h</span></span>}
          trend={<Trend delta={weekDelta(resolved)} goodWhenUp suffix="resolved" />} /></Item>
      </div>

      {/* Why this matters */}
      <Item>
        <Card className="grid gap-0 overflow-hidden p-0 md:grid-cols-3">
          {[
            { icon: MessagesSquare, tone: "text-brand bg-brand/10", title: "Fewer repeat calls",
              text: <>{Math.round(m.deflection_rate_pct)}% of conversations end without a ticket. Every visible deadline is one less &ldquo;where is my money?&rdquo; call.</> },
            { icon: PiggyBank, tone: "text-ok bg-ok/10", title: "Compensation avoided",
              text: <>Closing at-risk cases inside TAT keeps {inr(m.compensation_avoided_est)} off the books; {inr(m.compensation_accrued_total)} is already owed.</> },
            { icon: ShieldAlert, tone: "text-danger bg-danger/10", title: "Fraud loss prevented",
              text: <>Reports inside the golden hour carry a 70–80% recovery chance vs 15–20% later. {m.golden_hour_cases} such cases this period.</> },
          ].map((w, i) => (
            <div key={w.title} className={cn("flex gap-3.5 p-5", i > 0 && "border-t border-line md:border-l md:border-t-0")}>
              <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl", w.tone)}><w.icon className="h-4 w-4" aria-hidden /></span>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[.08em] text-muted">Why this matters</div>
                <div className="mt-0.5 text-[14px] font-bold text-ink">{w.title}</div>
                <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{w.text}</p>
              </div>
            </div>
          ))}
        </Card>
      </Item>

      {/* Charts */}
      <div className="grid gap-4 xl:grid-cols-3">
        <Item className="xl:col-span-2">
          <Card className="h-full p-5">
            <SectionTitle title="Cases opened vs resolved" sub="Per day, all channels"
              action={<div className="flex items-center gap-4 text-[12px] text-ink-2">
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-brand" />Opened</span>
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-ok" />Resolved</span>
              </div>} />
            <DailyCasesChart data={m.daily_cases} />
          </Card>
        </Item>
        <Item>
          <Card className="h-full p-5">
            <SectionTitle title="By channel" sub="Voice is how Lakshmi talks to us" />
            <ChannelDonut data={m.by_channel} />
          </Card>
        </Item>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Item>
          <Card className="h-full p-5">
            <SectionTitle title="By category" sub={`${m.resolved_7d} resolved in the last 7 days`} />
            <CategoryBars data={m.by_category} />
          </Card>
        </Item>
        <Item className="xl:col-span-2">
          <Card className="h-full p-5">
            <SectionTitle title="Highest breach risk" sub="Top 5 open cases, most urgent first"
              action={<Link href="/console/cases" className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-brand hover:underline">Full queue <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>} />
            <QueuePreview queue={queue} />
          </Card>
        </Item>
      </div>
    </Stagger>
  );
}

function QueuePreview({ queue }: { queue: ReturnType<typeof useLoad<Awaited<ReturnType<typeof api.agentCases>>>> }) {
  if (queue.loading && !queue.data) return <div className="flex flex-col gap-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>;
  if (queue.error && !queue.data) return <ApiErrorView error={queue.error} onRetry={() => queue.reload()} className="shadow-none" />;
  const top = (queue.data || []).filter((c) => isOpen(c.status)).sort(byBreachRisk).slice(0, 5);
  if (!top.length) return <div className="flex items-center gap-2 py-8 text-[13px] text-muted"><CheckCircle2 className="h-4 w-4 text-ok" />Queue is clear. Nothing at risk.</div>;
  return (
    <ul className="-mx-2 flex flex-col">
      {top.map((c) => (
        <li key={c.id}>
          <Link href={`/console/cases/${c.id}`} className="grid grid-cols-[72px_1fr_auto] items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-surface-2 md:grid-cols-[72px_1fr_130px_120px_60px]">
            <span className="font-mono text-[12px] font-semibold text-ink-2">{c.id}</span>
            <span className="min-w-0">
              <span className="block truncate text-[13.5px] font-semibold text-ink">{c.title}</span>
              <span className="flex items-center gap-2 text-[11.5px] text-muted">{c.customer?.name || c.user_id} · {timeAgo(c.created_at)}</span>
            </span>
            <span className="hidden md:block"><SlaCell c={c} /></span>
            <span className="hidden items-center gap-2 md:flex"><ChannelIcon channel={c.channel} /><CategoryChip category={c.category} className="hidden 2xl:inline-flex" /><StatusBadge status={c.status} /></span>
            <span className="flex items-center justify-end gap-2"><PriorityBadge p={c.priority} />{c.breach_risk === "high" && <Hourglass className="h-3.5 w-3.5 text-danger" aria-label="High breach risk" />}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

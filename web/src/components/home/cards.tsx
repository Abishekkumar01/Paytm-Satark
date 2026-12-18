"use client";
import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, YAxis } from "recharts";
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, CalendarClock, ChevronRight, MessageCircle, Mic, ScanSearch, Scale, ShieldCheck,
  Siren, TriangleAlert,
} from "lucide-react";
import { Badge, Button, Card, CountUp, Progress, SectionTitle } from "@/components/ui/primitives";
import { RightsClockCard } from "@/components/trust/rights-clock";
import { VoiceOrb } from "@/components/saathi/voice-orb";
import { useSaathi } from "@/components/saathi/saathi-provider";
import { useApp } from "@/components/providers";
import { useT } from "@/lib/i18n";
import { cn, fmtDate, inr } from "@/lib/format";
import type { FinanceSummary, Goal, Txn } from "@/lib/types";
import { homeDict, LOCALE } from "./i18n";

const fmtDeadline = (iso: string, lang: keyof typeof LOCALE) =>
  new Date(iso).toLocaleString(LOCALE[lang], { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

/* ───────────────────────── Rights alert ───────────────────────── */
export function RightsAlert({ txns }: { txns: Txn[] }) {
  const t = useT(homeDict);
  const { lang } = useApp();
  const { ask } = useSaathi();
  const live = txns
    .filter((x) => x.rights && (x.rights.state === "breached" || x.rights.state === "within_tat"))
    .sort((a, b) => {
      const rank = (x: Txn) => (x.rights!.state === "breached" ? 0 : x.direction === "out" ? 1 : 2);
      return rank(a) - rank(b) || a.rights!.hours_left - b.rights!.hours_left;
    });
  if (!live.length) {
    return (
      <Card data-saathi-target="rights-alert" className="flex items-center gap-3 p-4">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-ok/10 text-ok"><ShieldCheck className="h-5 w-5" aria-hidden /></span>
        <p className="text-[13.5px] text-ink-2">{t("noRights")}</p>
      </Card>
    );
  }
  const x = live[0];
  const r = x.rights!;
  const breached = r.state === "breached";
  const isOut = x.direction === "out";
  const vars = { amount: inr(x.amount), name: x.counterparty, deadline: fmtDeadline(r.deadline_at, lang) };
  const askText = isOut
    ? `My ${Math.round(x.amount)} rupees payment to ${x.counterparty.split(" ").slice(0, 2).join(" ")} failed, raise a complaint`
    : `Where is my ${Math.round(x.amount)} rupees from ${x.counterparty}?`;

  return (
    <Card data-saathi-target="rights-alert" className={cn("overflow-hidden", breached ? "border-danger/25" : "border-warn/30")}>
      <div className={cn("flex items-center justify-between gap-2 px-5 py-3", breached ? "bg-danger/[.06]" : "bg-warn/[.08]")}>
        <p className={cn("flex items-center gap-2 text-[13px] font-bold", breached ? "text-danger" : "text-[#a86e00]")}>
          <Scale className="h-4 w-4" aria-hidden />{t("rightsTitle")}
        </p>
        <Badge tone={breached ? "danger" : "warn"} dot>{r.rule_id}</Badge>
      </div>
      <div className="space-y-4 p-5">
        <p className="text-[15.5px] font-semibold leading-snug text-ink">
          {t(isOut ? "rightsFailed" : "rightsPending", vars)}{" "}
          <span className={breached ? "text-danger" : "text-ink-2"}>
            {breached && r.compensation_accrued > 0
              ? t("owedSoFar", { per: inr(r.compensation_per_day), owed: inr(r.compensation_accrued) })
              : t("owedAfter", { per: inr(r.compensation_per_day) })}
          </span>
        </p>
        <RightsClockCard rights={r} txn={x} compact />
        <div className="flex flex-col gap-2 sm:flex-row">
          {x.case_id ? (
            <Link href={`/app/cases/${x.case_id}`} className="flex-1">
              <Button className="w-full" size="md">{t("viewCase", { id: x.case_id })}<ArrowRight className="h-4 w-4" aria-hidden /></Button>
            </Link>
          ) : (
            <Button className="flex-1" onClick={() => ask(askText)}><MessageCircle className="h-4 w-4" aria-hidden />{t("raise")}</Button>
          )}
          <Link href={`/app/payments/${x.id}`} className="sm:w-auto">
            <Button variant="outline" className="w-full">{t("seeRights")}</Button>
          </Link>
        </div>
        {live.length > 1 && (
          <Link href={`/app/payments/${live[1].id}`} className="flex items-center justify-between rounded-2xl bg-surface-2 px-3.5 py-2.5 text-[12.5px] font-semibold text-ink-2 hover:bg-ink/[.04]">
            {t("moreAlerts", { n: live.length - 1 })}<ChevronRight className="h-4 w-4" aria-hidden />
          </Link>
        )}
      </div>
    </Card>
  );
}

/* ───────────────────────── Talk to Meera ───────────────────────── */
const CHIPS = [
  { key: "chip1", en: "Can I spend ₹5,000 on stock this Friday?" },
  { key: "chip2", en: "Is this message a scam?" },
  { key: "chip3", en: "How much did I earn today?" },
  { key: "chip4", en: "Where is my ₹1,500?" },
] as const;

export function TalkCard() {
  const t = useT(homeDict);
  const { lang } = useApp();
  const { ask, open } = useSaathi();
  return (
    <Card className="relative overflow-hidden p-5">
      <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-violet/[.07] blur-2xl" aria-hidden />
      <div className="relative flex items-center gap-4">
        <button onClick={() => open({ voice: true })} aria-label={t("tapToTalk")} className="shrink-0 rounded-full transition-transform hover:scale-[1.03] active:scale-95">
          <VoiceOrb state="listening" size={84} />
        </button>
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[16px] font-bold tracking-tight text-ink">{t("talkTitle")}<Badge tone="violet">AI</Badge></p>
          <p className="mt-0.5 text-[12.5px] leading-snug text-muted">{t("talkSub")}</p>
          <button onClick={() => open({ voice: true })} className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-deep px-3.5 text-[12.5px] font-semibold text-white">
            <Mic className="h-3.5 w-3.5" aria-hidden />{t("tapToTalk")}
          </button>
        </div>
      </div>
      <div className="relative mt-4 flex flex-wrap gap-2">
        {CHIPS.map((c, i) => (
          <motion.button key={c.key} onClick={() => ask(lang === "en" ? c.en : t(c.key))}
            initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 260, damping: 26, delay: 0.2 + i * 0.04 }}
            className="min-h-10 rounded-full border border-line bg-surface-2 px-3.5 py-2 text-left text-[12.5px] font-semibold text-ink-2 transition-colors hover:border-brand/40 hover:bg-brand/[.05] hover:text-brand-deep">
            {t(c.key)}
          </motion.button>
        ))}
      </div>
    </Card>
  );
}

/* ───────────────────────── Today strip ───────────────────────── */
export function TodayStrip({ s }: { s: FinanceSummary }) {
  const t = useT(homeDict);
  const up = s.today.vs_avg_pct >= 0;
  const data = s.daily.map((d) => ({ date: d.date, v: d.earned }));
  return (
    <Card data-saathi-target="today-earnings" className="p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[12.5px] font-semibold text-muted">{t("today")} · {t("earned")}</p>
          <p className="mt-1 text-[30px] font-extrabold leading-none tracking-[-0.03em] text-ink"><CountUp value={s.today.earned} /></p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
            <span className={cn("inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-bold", up ? "bg-ok/10 text-ok" : "bg-warn/12 text-[#a86e00]")}>
              {up ? <ArrowUpRight className="h-3.5 w-3.5" aria-hidden /> : <ArrowDownRight className="h-3.5 w-3.5" aria-hidden />}
              {Math.abs(Math.round(s.today.vs_avg_pct))}%
            </span>
            <span className="text-muted">{t("vsAvg")}</span>
            <span className="text-muted">·</span>
            <span className="font-semibold text-ink-2 tnum">{s.today.txn_count} {t("payments")}</span>
          </div>
        </div>
        <div className="h-[72px] w-[46%] max-w-[240px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 4, right: 2, bottom: 0, left: 2 }}>
              <defs>
                <linearGradient id="home-spark" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#00A3E0" stopOpacity={0.28} />
                  <stop offset="100%" stopColor="#00A3E0" stopOpacity={0} />
                </linearGradient>
              </defs>
              <YAxis hide domain={["dataMin - 200", "dataMax + 200"]} />
              <Tooltip cursor={{ stroke: "#0A2A66", strokeOpacity: 0.15 }} content={({ active, payload }) =>
                active && payload?.length ? (
                  <div className="rounded-xl border border-line bg-surface px-2.5 py-1.5 text-[11.5px] shadow-pop">
                    <p className="text-muted">{fmtDate(String((payload[0].payload as { date: string }).date))}</p>
                    <p className="font-bold text-ink tnum">{inr(Number(payload[0].value))}</p>
                  </div>
                ) : null} />
              <Area type="monotone" dataKey="v" stroke="#00A3E0" strokeWidth={2} fill="url(#home-spark)" dot={false} activeDot={{ r: 3.5, fill: "#0A2A66", stroke: "#fff", strokeWidth: 2 }} />
            </AreaChart>
          </ResponsiveContainer>
          <p className="mt-0.5 text-right text-[10.5px] text-muted">{t("last30")}</p>
        </div>
      </div>
    </Card>
  );
}

/* ───────────────────────── Shield status + Golden Hour ───────────────────────── */
export function ShieldCard({ danger }: { danger: Txn | null }) {
  const t = useT(homeDict);
  const scanText = danger ? `${danger.counterparty} (${danger.counterparty_vpa_masked}) requests ${inr(danger.amount)}: "${danger.note ?? ""}"` : "";
  return (
    <div className="grid gap-3">
      {danger ? (
        <Card className="overflow-hidden border-danger/25">
          <div className="flex gap-3 p-5">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-danger/10 text-danger"><TriangleAlert className="h-5 w-5" aria-hidden /></span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[12.5px] font-bold uppercase tracking-wider text-danger">{t("shieldTitle")}</p>
                <Badge tone="danger" dot>{danger.rail}</Badge>
              </div>
              <p className="mt-1.5 text-[15px] font-semibold leading-snug text-ink">{t("shieldDanger", { name: danger.counterparty, amount: inr(danger.amount) })}</p>
              {danger.note && <p className="mt-1 rounded-lg bg-surface-2 px-2 py-1 text-[12.5px] italic text-ink-2">“{danger.note}”</p>}
              <p className="mt-2 text-[13px] font-semibold text-danger">{t("shieldDont")}</p>
            </div>
          </div>
          <Link href={`/app/shield?text=${encodeURIComponent(scanText)}`}
            className="flex items-center justify-between border-t border-line bg-surface-2 px-5 py-3 text-[13px] font-semibold text-brand-deep hover:bg-ink/[.03]">
            <span className="flex items-center gap-2"><ScanSearch className="h-4 w-4 text-brand" aria-hidden />{t("checkIt")}</span>
            <ChevronRight className="h-4 w-4" aria-hidden />
          </Link>
        </Card>
      ) : (
        <Card className="flex items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-ok/10 text-ok"><ShieldCheck className="h-5 w-5" aria-hidden /></span>
            <div><p className="text-[14px] font-bold text-ink">{t("allClear")}</p><p className="text-[12px] text-muted">{t("allClearSub")}</p></div>
          </div>
          <Link href="/app/shield"><Button variant="soft" size="sm">{t("scanMsg")}</Button></Link>
        </Card>
      )}
      <Link href="/app/shield/golden-hour" data-saathi-target="golden-hour-button"
        className="group flex min-h-[64px] items-center gap-3 rounded-[22px] bg-danger px-5 py-3 text-white shadow-[0_14px_30px_-16px_rgba(214,69,69,.9)] transition-transform hover:-translate-y-0.5 active:translate-y-0">
        <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/15">
          <motion.span className="absolute inset-0 rounded-full" aria-hidden animate={{ boxShadow: ["0 0 0 0 rgba(255,255,255,.35)", "0 0 0 10px rgba(255,255,255,0)"] }} transition={{ duration: 2, repeat: Infinity }} />
          <Siren className="h-5 w-5" aria-hidden />
        </span>
        <span className="flex-1">
          <span className="block text-[15.5px] font-extrabold tracking-tight">{t("scammed")}</span>
          <span className="block text-[12px] text-white/80">{t("scammedSub")} · 1930</span>
        </span>
        <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
    </div>
  );
}

/* ───────────────────────── Goal mini ───────────────────────── */
export function GoalMini({ goal }: { goal: Goal }) {
  const t = useT(homeDict);
  const pct = goal.target > 0 ? (goal.saved / goal.target) * 100 : 0;
  return (
    <Link href="/app/grow" data-saathi-target="goal-card" className="block">
      <Card interactive className="h-full p-5">
        <div className="flex items-center justify-between">
          <p className="text-[12.5px] font-semibold text-muted">{t("goal")}</p>
          <ChevronRight className="h-4 w-4 text-muted" aria-hidden />
        </div>
        <div className="mt-2 flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-ok/10 text-[22px]" aria-hidden>{goal.emoji}</span>
          <div className="min-w-0">
            <p className="truncate text-[14.5px] font-bold text-ink">{goal.name}</p>
            <p className="text-[12px] text-muted">{goal.mode === "percent" ? t("perSale", { v: goal.value }) : t("perWeek", { v: inr(goal.value) })}</p>
          </div>
        </div>
        <Progress value={pct} tone="ok" className="mt-4" />
        <p className="mt-2 text-[12.5px] text-ink-2 tnum"><span className="font-bold text-ink">{inr(goal.saved)}</span> {t("saved")} · {t("of")} {inr(goal.target)} · {Math.round(pct)}%</p>
      </Card>
    </Link>
  );
}

/* ───────────────────────── Upcoming ───────────────────────── */
export function UpcomingList({ items }: { items: FinanceSummary["upcoming"] }) {
  const t = useT(homeDict);
  const { lang } = useApp();
  const days = (iso: string) => Math.max(0, Math.round((new Date(iso).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5));
  return (
    <Card className="h-full p-5">
      <SectionTitle title={t("upcoming")} action={<Link href="/app/money" className="text-[12.5px] font-semibold text-brand-deep hover:underline">{t("seeAll")}</Link>} />
      {!items.length ? <p className="text-[13px] text-muted">{t("noUpcoming")}</p> : (
        <ul className="divide-y divide-line">
          {items.slice(0, 4).map((u) => {
            const n = days(u.due_at);
            return (
              <li key={u.title + u.due_at} className="flex items-center gap-3 py-2.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ink/[.05] text-ink-2"><CalendarClock className="h-4 w-4" aria-hidden /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-semibold text-ink">{u.title}</p>
                  <p className="text-[11.5px] text-muted">
                    {t(`k_${u.kind}` as "k_emi")} · {n === 0 ? t("todayDue") : n === 1 ? t("tomorrow") : t("inDays", { n })} · {new Date(u.due_at).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short" })}
                  </p>
                </div>
                <p className="text-[13.5px] font-bold text-ink tnum">{inr(u.amount)}</p>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

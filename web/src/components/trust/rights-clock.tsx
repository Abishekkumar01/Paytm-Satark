"use client";
// Rights Clock: the legal deadline (RBI TAT 2019) of a failed/pending payment, live, plus compensation owed.
import * as React from "react";
import { motion } from "motion/react";
import { BadgeCheck, CalendarClock, ExternalLink, Landmark, Scale, ShieldCheck } from "lucide-react";
import type { RightsClock, Txn } from "@/lib/types";
import { cn, inr } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Badge, CountUp } from "@/components/ui/primitives";
import { trustDict } from "./dict";
import { clamp01, fmtIst, istMidnightsBetween, nextIstMidnight, shortDur, useServerNow } from "./clock-utils";

type Phase = "within" | "soon" | "breached" | "resolved";
const PHASE_COLOR: Record<Phase, string> = {
  within: "var(--brand)",
  soon: "var(--warn)",
  breached: "var(--danger)",
  resolved: "var(--ok)",
};

function useRightsState(rights: RightsClock) {
  const now = useServerNow(rights.now, 30_000);
  const txnAt = new Date(rights.txn_at).getTime();
  const deadline = new Date(rights.deadline_at).getTime();
  const serverNow = new Date(rights.now).getTime();
  const resolved = rights.state === "resolved";
  const breached = !resolved && now > deadline;
  const leftMs = deadline - now;
  const phase: Phase = resolved ? "resolved" : breached ? "breached" : leftMs < 6 * 3600_000 ? "soon" : "within";
  // Remaining share of the TAT window (1 → just started, 0 → deadline).
  const remaining = clamp01((deadline - now) / Math.max(1, deadline - txnAt));
  // Compensation: server's figure + any IST midnights crossed since the server computed it.
  const extraDays = breached ? istMidnightsBetween(Math.max(serverNow, deadline), now) : 0;
  const accrued = resolved ? rights.compensation_accrued : rights.compensation_accrued + extraDays * rights.compensation_per_day;
  const nextTick = nextIstMidnight(now);
  return { now, phase, remaining, leftMs, accrued, nextTick, breached, resolved, deadline };
}

function Ring({ size, stroke, phase, remaining, children }: { size: number; stroke: number; phase: Phase; remaining: number; children?: React.ReactNode }) {
  const reduce = false as boolean; // motion stays on even when the OS asks to reduce it (the presenter's PC has it off)
  const r = (size - stroke) / 2;
  const color = PHASE_COLOR[phase];
  const value = phase === "breached" || phase === "resolved" ? 1 : Math.max(0.015, remaining);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth={stroke} className="text-ink/[.07]" />
        {phase === "breached" && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeOpacity={0.14} strokeWidth={stroke + 6} />
        )}
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          initial={reduce ? false : { pathLength: 0 }}
          animate={{ pathLength: value }}
          transition={{ type: "spring", stiffness: 60, damping: 18, delay: 0.1 }}
        />
      </svg>
      {phase === "breached" && !reduce && (
        <motion.span
          className="absolute inset-0 rounded-full"
          style={{ boxShadow: `0 0 0 0 ${color}` }}
          animate={{ boxShadow: [`0 0 0 0 color-mix(in srgb, ${color} 28%, transparent)`, `0 0 0 10px transparent`] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: "easeOut" }}
          aria-hidden
        />
      )}
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

export function RightsClockCard({ rights, txn, compact }: { rights: RightsClock; txn?: Txn; compact?: boolean }) {
  const t = useT(trustDict);
  const s = useRightsState(rights);

  const stateLabel =
    s.phase === "resolved" ? t("rc_resolved")
      : s.breached ? t("rc_passed", { d: shortDur(s.now - s.deadline) })
        : t("rc_within", { d: shortDur(s.leftMs) });
  const tone = s.phase === "resolved" ? "ok" : s.breached ? "danger" : s.phase === "soon" ? "warn" : "brand";
  const nextLabel = fmtIst(s.nextTick, { weekday: "short", hour: "numeric", minute: "2-digit" });

  if (compact) {
    return (
      <div className={cn("flex items-center gap-3 rounded-2xl px-3 py-2.5",
        s.breached ? "bg-danger/[.06]" : s.phase === "resolved" ? "bg-ok/[.06]" : s.phase === "soon" ? "bg-warn/[.08]" : "bg-brand/[.06]")}
        role="group" aria-label={t("rc_title")}>
        <Ring size={34} stroke={4} phase={s.phase} remaining={s.remaining} />
        <div className="min-w-0 flex-1">
          <p className={cn("truncate text-[12.5px] font-bold",
            tone === "danger" ? "text-danger" : tone === "ok" ? "text-ok" : tone === "warn" ? "text-[#a86e00]" : "text-brand-deep")}>{stateLabel}</p>
          <p className="truncate text-[11.5px] text-muted">{rights.rule_title}</p>
        </div>
        {s.accrued > 0 && (
          <div className="text-right">
            <p className="text-[13px] font-extrabold text-danger"><CountUp value={s.accrued} /></p>
            <p className="text-[10.5px] text-muted">{t("rc_owed_short")}</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-[24px] border border-line bg-surface shadow-card">
      <div className={cn("relative p-5 sm:p-6", s.breached && "bg-gradient-to-br from-danger/[.06] via-transparent to-warn/[.05]")}>
        <div className="mb-4 flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-muted">
            <Scale className="h-3.5 w-3.5" aria-hidden />{t("rc_title")}
          </p>
          <Badge tone={tone} dot>{s.phase === "resolved" ? t("rc_badge_resolved") : s.breached ? t("rc_badge_breached") : t("rc_badge_within")}</Badge>
        </div>

        <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
          <Ring size={140} stroke={11} phase={s.phase} remaining={s.remaining}>
            {s.breached ? (
              <div>
                <p className="text-[22px] font-extrabold leading-none text-danger"><CountUp value={s.accrued} /></p>
                <p className="mt-1 text-[10.5px] font-semibold uppercase tracking-wider text-muted">{t("rc_owed")}</p>
              </div>
            ) : s.phase === "resolved" ? (
              <div className="text-ok"><BadgeCheck className="mx-auto h-8 w-8" aria-hidden /><p className="mt-1 text-[11px] font-semibold">{t("rc_badge_resolved")}</p></div>
            ) : (
              <div>
                <p className="tnum text-[22px] font-extrabold leading-none text-ink">{shortDur(s.leftMs)}</p>
                <p className="mt-1 text-[10.5px] font-semibold uppercase tracking-wider text-muted">{t("rc_left")}</p>
              </div>
            )}
          </Ring>

          <div className="min-w-0 flex-1 text-center sm:text-left">
            {txn && (
              <p className="text-[12.5px] text-muted">
                <span className="tnum font-semibold text-ink-2">{inr(txn.amount)}</span> · {txn.counterparty} · <span className="tnum">{txn.id}</span>
              </p>
            )}
            <p className={cn("mt-1 text-[17px] font-bold tracking-tight",
              s.breached ? "text-danger" : s.phase === "resolved" ? "text-ok" : "text-ink")}>{stateLabel}</p>
            <p className="mt-1 text-[12.5px] text-ink-2">
              <CalendarClock className="mr-1 inline h-3.5 w-3.5 -translate-y-px text-muted" aria-hidden />
              {t("rc_deadline", { date: fmtIst(s.deadline, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }), days: rights.tat_days })}
            </p>
            {s.breached && (
              <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
                className="mt-3 inline-flex items-center gap-2 rounded-xl bg-danger/[.08] px-3 py-1.5 text-[12.5px] font-semibold text-danger">
                <span className="tnum">+{inr(rights.compensation_per_day)}</span>
                <span className="font-medium text-ink-2">{t("rc_next_tick", { at: nextLabel })}</span>
              </motion.div>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-3 border-t border-line bg-surface-2 px-5 py-4 sm:px-6">
        <div className="flex gap-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-brand-deep/[.08] text-brand-deep"><Landmark className="h-4 w-4" aria-hidden /></span>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-ink">{rights.rule_title}</p>
            <p className="text-[11.5px] leading-snug text-muted">{rights.source}</p>
          </div>
        </div>
        <p className="flex gap-2 rounded-xl bg-ok/[.07] px-3 py-2 text-[12.5px] text-ink-2">
          <ShieldCheck className="mt-px h-4 w-4 shrink-0 text-ok" aria-hidden />
          <span>{rights.auto_credit_note} <span className="text-muted">({t("rc_per_day", { amt: inr(rights.compensation_per_day) })})</span></span>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <a href={rights.ombudsman.url || "https://cms.rbi.org.in"} target="_blank" rel="noreferrer"
            className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors",
              rights.ombudsman.eligible ? "bg-violet/10 text-violet hover:bg-violet/15" : "bg-ink/[.05] text-ink-2 hover:bg-ink/[.08]")}>
            <Scale className="h-3.5 w-3.5" aria-hidden />
            {rights.ombudsman.eligible
              ? t("rc_omb_eligible")
              : rights.ombudsman.eligible_from
                ? t("rc_omb_from", { date: fmtIst(new Date(rights.ombudsman.eligible_from).getTime(), { day: "numeric", month: "short", year: "numeric" }) })
                : t("rc_omb_later")}
            <ExternalLink className="h-3 w-3 opacity-60" aria-hidden />
          </a>
          {rights.ombudsman.note && <span className="text-[11.5px] text-muted">{rights.ombudsman.note}</span>}
        </div>
      </div>
    </div>
  );
}

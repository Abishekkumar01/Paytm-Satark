"use client";
// Insight cards for the Money screen: volatility, top customers, safe-to-spend waterfall, upcoming commitments.
import * as React from "react";
import { motion } from "motion/react";
import { Activity, CalendarDays, Info, Lightbulb } from "lucide-react";
import type { FinanceSummary } from "@/lib/types";
import { inr, fmtDate, cn } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Badge, Card, SectionTitle } from "@/components/ui/primitives";
import { moneyDict } from "./i18n";

const spring = { type: "spring", stiffness: 260, damping: 26 } as const;

export function VolatilityCard({ v }: { v: FinanceSummary["volatility"] }) {
  const t = useT(moneyDict);
  const label = v.label === "steady" ? t("volSteady") : v.label === "variable" ? t("volVariable") : t("volVery");
  const tone = v.label === "steady" ? "ok" : v.label === "variable" ? "warn" : "danger";
  const pct = Math.round(v.cv * 100);
  const max = Math.max(v.good_week, 1);
  return (
    <Card className="p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-warn/10 text-warn"><Activity className="h-4.5 w-4.5" aria-hidden /></span>
          <h3 className="text-[15px] font-bold tracking-tight">{t("volTitle")}</h3>
        </div>
        <Badge tone={tone} dot>{label}</Badge>
      </div>
      <p className="text-[14px] leading-relaxed text-ink">
        {t("volLine", { label: label.toLowerCase(), lean: inr(v.lean_week), good: inr(v.good_week) })}
      </p>
      <div className="mt-4 space-y-2.5">
        {[{ k: t("volLean"), val: v.lean_week, cls: "bg-warn" }, { k: t("volGood"), val: v.good_week, cls: "bg-ok" }].map((r) => (
          <div key={r.k} className="flex items-center gap-3">
            <span className="w-24 shrink-0 text-[12px] font-medium text-ink-2">{r.k}</span>
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-ink/[.05]">
              <motion.div className={cn("h-full rounded-full", r.cls)} initial={{ width: 0 }} animate={{ width: `${(r.val / max) * 100}%` }} transition={spring} />
            </div>
            <span className="tnum w-20 text-right text-[13px] font-semibold">{inr(r.val)}</span>
          </div>
        ))}
      </div>
      <div className="mt-4 flex gap-2.5 rounded-2xl bg-surface-2 p-3.5 text-[12.5px] leading-relaxed text-ink-2">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
        <p>{t("volExplain", { pct })}</p>
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-[12.5px] font-medium text-ink-2"><Lightbulb className="h-3.5 w-3.5 text-warn" aria-hidden />{t("volTip")}</p>
    </Card>
  );
}

export function TopCustomers({ rows }: { rows: FinanceSummary["top_customers"] }) {
  const t = useT(moneyDict);
  const max = Math.max(1, ...rows.map((r) => r.amount));
  return (
    <Card className="p-5">
      <SectionTitle title={t("topTitle")} sub={t("topSub")} />
      {rows.length === 0 ? <p className="py-6 text-center text-sm text-muted">{t("noData")}</p> : (
        <ul className="space-y-3">
          {rows.slice(0, 5).map((r, i) => (
            <li key={r.name} className="flex items-center gap-3">
              <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[13px] font-bold",
                i === 0 ? "bg-brand-deep text-white" : "bg-brand/10 text-brand-deep")}>{r.name.charAt(0)}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="truncate text-[13.5px] font-semibold">{r.name}</p>
                  <p className="tnum text-[13.5px] font-bold">{inr(r.amount)}</p>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/[.05]">
                    <motion.div className="h-full rounded-full bg-brand" initial={{ width: 0 }} animate={{ width: `${(r.amount / max) * 100}%` }} transition={{ ...spring, delay: i * 0.05 }} />
                  </div>
                  <span className="text-[11px] text-muted">{t("payments", { n: r.count })}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Balance → minus commitments and buffer → safe to spend; pending incoming shown separately, not counted. */
export function SafeToSpendWaterfall({ s }: { s: FinanceSummary }) {
  const t = useT(moneyDict);
  const parts = s.safe_to_spend_breakdown;
  const balance = parts.find((p) => p.kind === "balance")?.amount ?? s.balance;
  const steps = parts.filter((p) => p.kind === "commitment" || p.kind === "buffer");
  const excluded = parts.filter((p) => p.kind === "excluded");
  const pendingAmt = excluded.reduce((a, p) => a + Math.abs(p.amount), 0) || s.pending_in;
  const scale = Math.max(balance, 1);

  let running = balance;
  const rows: { label: string; from: number; to: number; kind: "balance" | "minus" | "safe" }[] = [
    { label: t("wfBalance"), from: 0, to: balance, kind: "balance" },
  ];
  for (const p of steps) {
    const a = Math.abs(p.amount);
    rows.push({ label: p.label, from: running - a, to: running, kind: "minus" });
    running -= a;
  }
  rows.push({ label: t("wfSafe"), from: 0, to: s.safe_to_spend, kind: "safe" });

  return (
    <Card className="p-5">
      <SectionTitle title={t("wfTitle")} sub={t("wfSub")} />
      <ul className="space-y-2.5">
        {rows.map((r, i) => {
          const left = (Math.max(0, r.from) / scale) * 100;
          const width = (Math.max(0, r.to - r.from) / scale) * 100;
          return (
            <li key={r.label + i} className="grid grid-cols-[minmax(0,110px)_1fr_auto] items-center gap-3">
              <span className={cn("truncate text-[12.5px]", r.kind === "safe" ? "font-bold text-ink" : "font-medium text-ink-2")}>{r.label}</span>
              <div className="relative h-7 rounded-lg bg-ink/[.035]">
                <motion.div
                  className={cn("absolute inset-y-0 rounded-lg",
                    r.kind === "balance" && "bg-brand-deep", r.kind === "minus" && "bg-warn/70", r.kind === "safe" && "bg-ok")}
                  initial={{ width: 0, left: `${left}%` }} animate={{ width: `${width}%`, left: `${left}%` }}
                  transition={{ ...spring, delay: i * 0.08 }} />
              </div>
              <span className={cn("tnum w-20 text-right text-[13px]", r.kind === "safe" ? "font-bold text-ok" : "font-semibold")}>
                {r.kind === "minus" ? "−" : ""}{inr(r.to - r.from)}
              </span>
            </li>
          );
        })}
        {pendingAmt > 0 && (
          <li data-saathi-target="pending-in" className="grid grid-cols-[minmax(0,110px)_1fr_auto] items-center gap-3 rounded-xl">
            <span className="truncate text-[12.5px] font-medium text-muted">{excluded[0]?.label || t("wfPending")}</span>
            <div className="relative h-7 rounded-lg border border-dashed border-ink/20">
              <span className="absolute inset-0 flex items-center px-2.5 text-[11px] font-medium text-muted">{t("wfPendingNote")}</span>
            </div>
            <span className="tnum w-20 text-right text-[13px] font-semibold text-muted line-through decoration-ink/30">{inr(pendingAmt)}</span>
          </li>
        )}
      </ul>
    </Card>
  );
}

export function Upcoming({ rows }: { rows: FinanceSummary["upcoming"] }) {
  const t = useT(moneyDict);
  if (!rows.length) return null;
  return (
    <Card className="p-5">
      <SectionTitle title={t("upTitle")} />
      <ul className="divide-y divide-line">
        {rows.map((u) => (
          <li key={u.title + u.due_at} className="flex items-center gap-3 py-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-ink/[.05] text-ink-2"><CalendarDays className="h-4 w-4" aria-hidden /></span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13.5px] font-semibold">{u.title}</p>
              <p className="text-[11.5px] text-muted">{fmtDate(u.due_at)} · {u.kind.toUpperCase()}</p>
            </div>
            <span className="tnum text-[13.5px] font-bold">{inr(u.amount)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

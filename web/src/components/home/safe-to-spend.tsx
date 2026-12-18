"use client";
// Home hero: Safe-to-Spend with a stacked breakdown bar (balance = safe + commitments + buffer) and the pending
// incoming money drawn as a dashed "ghost" segment that is NOT counted.
import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight, Hourglass } from "lucide-react";
import { CountUp, Tilt } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { inr } from "@/lib/format";
import type { FinanceSummary } from "@/lib/types";
import { homeDict } from "./i18n";

export function SafeToSpendHero({ s }: { s: FinanceSummary }) {
  const t = useT(homeDict);
  const sum = (k: string) => s.safe_to_spend_breakdown.filter((b) => b.kind === k).reduce((a, b) => a + Math.abs(b.amount), 0);
  const balance = s.balance || sum("balance");
  const commitments = sum("commitment");
  const buffer = sum("buffer");
  const safe = Math.max(0, s.safe_to_spend);
  const pending = s.pending_in || sum("excluded");
  const total = Math.max(1, balance + pending);
  const pct = (n: number) => `${(Math.max(0, n) / total) * 100}%`;
  const segs = [
    { key: "safe", label: t("safe"), amount: safe, cls: "bg-brand" },
    { key: "commit", label: t("commitments"), amount: commitments, cls: "bg-[#F0B547]" },
    { key: "buffer", label: t("buffer"), amount: buffer, cls: "bg-white/35" },
  ];

  return (
    <Tilt>
      <section data-saathi-target="safe-to-spend"
        className="relative overflow-hidden rounded-[28px] bg-brand-deep p-5 text-white shadow-[0_24px_48px_-24px_rgba(10,42,102,.75)] sm:p-6">
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-brand/30 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-24 left-10 h-48 w-48 rounded-full bg-violet/25 blur-3xl" aria-hidden />
        <svg className="pointer-events-none absolute right-0 top-0 h-full opacity-[.07]" viewBox="0 0 200 200" aria-hidden>
          <circle cx="170" cy="30" r="90" fill="none" stroke="white" strokeWidth="1" />
          <circle cx="170" cy="30" r="130" fill="none" stroke="white" strokeWidth="1" />
          <circle cx="170" cy="30" r="170" fill="none" stroke="white" strokeWidth="1" />
        </svg>

        <div className="relative">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[13px] font-semibold text-white/70">{t("sts")}</p>
              <p className="mt-1 text-[46px] font-extrabold leading-none tracking-[-0.04em] sm:text-[54px]">
                <CountUp value={safe} />
              </p>
              <p className="mt-2 max-w-[300px] text-[12.5px] leading-snug text-white/60">{t("stsSub")}</p>
            </div>
            <Link href="/app/money?sheet=afford" className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3.5 text-[12.5px] font-semibold ring-1 ring-white/15 transition-colors hover:bg-white/15">
              {t("plan")}<ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>

          {/* stacked bar */}
          <div className="mt-6">
            <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-white/[.06]" role="img"
              aria-label={`${t("balance")} ${inr(balance)}: ${segs.map((g) => `${g.label} ${inr(g.amount)}`).join(", ")}. ${t("pendingIn")} ${inr(pending)} ${t("notCounted")}.`}>
              {segs.map((g, i) => (
                <motion.div key={g.key} className={`${g.cls} h-full ${i > 0 ? "border-l-2 border-brand-deep" : ""}`}
                  initial={{ width: 0 }} animate={{ width: pct(g.amount) }} transition={{ type: "spring", stiffness: 120, damping: 22, delay: 0.15 + i * 0.08 }} />
              ))}
              {pending > 0 && (
                <motion.div className="h-full border-l-2 border-brand-deep" initial={{ width: 0 }} animate={{ width: pct(pending) }}
                  transition={{ type: "spring", stiffness: 120, damping: 22, delay: 0.45 }}
                  style={{ backgroundImage: "repeating-linear-gradient(135deg, rgba(255,255,255,.28) 0 4px, transparent 4px 8px)" }} />
              )}
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
              <Legend dot="bg-white" label={t("balance")} value={inr(balance)} />
              <Legend dot="bg-[#F0B547]" label={t("commitments")} value={`− ${inr(commitments)}`} />
              <Legend dot="bg-white/35" label={t("buffer")} value={`− ${inr(buffer)}`} />
              <div data-saathi-target="pending-in">
                <dt className="flex items-center gap-1.5 text-[11.5px] text-white/60"><Hourglass className="h-3 w-3" aria-hidden />{t("pendingIn")}</dt>
                <dd className="mt-0.5 text-[14px] font-bold tnum text-white/50 line-through decoration-white/40">{inr(pending)}</dd>
                <dd className="text-[10.5px] leading-tight text-white/50">{t("notCounted")}</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>
    </Tilt>
  );
}

function Legend({ dot, label, value }: { dot: string; label: string; value: string }) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-[11.5px] text-white/60"><span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden />{label}</dt>
      <dd className="mt-0.5 text-[14px] font-bold tnum">{value}</dd>
    </div>
  );
}

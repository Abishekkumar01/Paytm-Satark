"use client";
// EMI Safety Check result: verdict hero, an EMI-vs-income semicircle gauge (lean month needle + typical month marker),
// the numbers, a "Try ₹X" smaller loan, an amortisation chart, a collapsible schedule, and the Trust Receipt.
// Shared: Meera's credit card renders this too (without onTry the button deep-links to the Grow credit tab).
import * as React from "react";
import Link from "next/link";
import { animate, AnimatePresence, motion } from "motion/react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, ArrowRight, ChevronDown, CircleCheck, Info, ShieldCheck, TriangleAlert } from "lucide-react";
import type { CreditCheck } from "@/lib/types";
import { cn, inr } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Button, CountUp } from "@/components/ui/primitives";
import { TrustReceiptView } from "@/components/ui/trust-receipt";
import { growDict } from "./i18n";
import { C, ChartTip, useReducedMotion } from "./shared";

const VERDICT = {
  comfortable: { color: C.ok, bg: "bg-ok/[.08]", ring: "ring-ok/20", text: "text-ok", Icon: CircleCheck },
  stretch: { color: C.warn, bg: "bg-warn/[.09]", ring: "ring-warn/25", text: "text-[#a86e00]", Icon: TriangleAlert },
  risky: { color: C.danger, bg: "bg-danger/[.08]", ring: "ring-danger/20", text: "text-danger", Icon: AlertTriangle },
} as const;

export function CreditResultView({ result, onTry }: { result: CreditCheck; onTry?: (amount: number) => void }) {
  const t = useT(growDict);
  const v = VERDICT[result.verdict] ?? VERDICT.stretch;
  const [open, setOpen] = React.useState(false);
  const leanPct = Math.round(result.emi_to_income_lean * 100);
  const typPct = Math.round(result.emi_to_income_typical * 100);

  return (
    <div className="space-y-4">
      {/* Verdict hero + gauge */}
      <div className={cn("overflow-hidden rounded-[24px] ring-1", v.bg, v.ring)} data-saathi-target="emi-verdict">
        <div className="grid items-center gap-2 p-5 sm:grid-cols-[minmax(0,1fr)_260px]">
          <div>
            <p className={cn("flex items-center gap-2 text-[13px] font-bold uppercase tracking-wide", v.text)}>
              <v.Icon className="h-4.5 w-4.5" aria-hidden />
              {t(`verdict_${result.verdict}` as "verdict_comfortable")}
            </p>
            <p className="mt-1.5 text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[30px]">
              <CountUp value={result.emi} /><span className="text-[15px] font-semibold text-ink-2"> /{t("month")}</span>
            </p>
            <p className="mt-0.5 text-[13px] text-ink-2 tnum">{t("emi_for", { emi: inr(result.emi), n: result.tenure_months })} · {inr(result.amount)}</p>
            <p className="mt-3 max-w-md text-[13.5px] leading-relaxed text-ink">{t(`verdict_${result.verdict}_sub` as "verdict_comfortable_sub")}</p>
          </div>
          <EmiGauge lean={result.emi_to_income_lean} typical={result.emi_to_income_typical} color={v.color}
            label={t("gauge_aria", { lean: leanPct, typ: typPct })} />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-ink/[.06] bg-surface/60 px-5 py-2.5 text-[11.5px] font-semibold text-ink-2">
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-ok" aria-hidden />{t("zone_safe")}</span>
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-warn" aria-hidden />{t("zone_watch")}</span>
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-danger" aria-hidden />{t("zone_risky")}</span>
          <span className="ml-auto flex items-center gap-1.5 text-muted"><span className="h-2.5 w-0.5 rounded bg-ink-2" aria-hidden />{t("typical_month")} {typPct}%</span>
        </div>
      </div>

      {/* Max safe EMI + suggestion */}
      <div className="flex flex-col gap-3 rounded-[20px] border border-line bg-surface p-4 sm:flex-row sm:items-center">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand-deep"><ShieldCheck className="h-5 w-5" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <p className="tnum text-[15px] font-bold text-ink">{t("max_safe", { amt: inr(result.max_safe_emi) })}</p>
          <p className="text-[12.5px] text-muted">{result.suggested_amount ? t("suggested_hint") : t("max_safe_sub")}</p>
        </div>
        {result.suggested_amount ? (
          onTry ? (
            <Button variant="brand" onClick={() => onTry(result.suggested_amount!)}>{t("try_amount", { amt: inr(result.suggested_amount) })}<ArrowRight className="h-4 w-4" aria-hidden /></Button>
          ) : (
            <Link href={`/app/grow?tab=credit&amount=${result.suggested_amount}&tenure=${result.tenure_months}`}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-[14px] bg-brand px-5 text-sm font-semibold text-white hover:bg-[#0094cc]">
              {t("try_amount", { amt: inr(result.suggested_amount) })}<ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          )
        ) : null}
      </div>

      {/* Numbers */}
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {[
          [t("emi"), inr(result.emi)],
          [t("total_interest"), inr(result.total_interest)],
          [t("processing_fee"), inr(result.processing_fee)],
          [t("total_payable"), inr(result.total_payable)],
          [t("apr_full"), `${result.apr_pct}%`],
          [t("lean_month"), `${leanPct}%`],
        ].map(([k, val]) => (
          <div key={k} className="rounded-2xl bg-surface-2 px-3.5 py-3 ring-1 ring-line">
            <dt className="text-[11.5px] font-semibold text-muted">{k}</dt>
            <dd className="tnum mt-0.5 text-[16px] font-bold text-ink">{val}</dd>
          </div>
        ))}
      </dl>

      {/* Amortisation */}
      {result.schedule.length > 0 && (
        <div className="rounded-[20px] border border-line bg-surface p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[14px] font-bold text-ink">{t("amort_title")}</p>
            <div className="flex items-center gap-3 text-[11.5px] font-semibold text-ink-2" aria-hidden>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-brand-deep" />{t("principal")}</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-brand/50" />{t("interest")}</span>
            </div>
          </div>
          <AmortChart schedule={result.schedule} />
          <button
            type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
            className="mt-2 flex w-full items-center justify-between rounded-xl px-2 py-2.5 text-[13px] font-semibold text-brand-deep hover:bg-ink/[.03]"
          >
            {open ? t("hide_schedule") : t("show_schedule")}
            <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden />
          </button>
          <AnimatePresence initial={false}>
            {open && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                transition={{ type: "spring", stiffness: 260, damping: 30 }} className="overflow-hidden">
                <div className="max-h-[320px] overflow-auto rounded-xl ring-1 ring-line">
                  <table className="w-full min-w-[420px] text-[12.5px] tnum">
                    <thead className="sticky top-0 bg-surface-2 text-left text-[11.5px] text-muted">
                      <tr>
                        <th scope="col" className="px-3 py-2 font-semibold">{t("month")}</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">{t("emi")}</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">{t("principal")}</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">{t("interest")}</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">{t("balance")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.schedule.map((r) => (
                        <tr key={r.month} className="border-t border-line text-ink">
                          <td className="px-3 py-2 font-semibold">{r.month}</td>
                          <td className="px-3 py-2 text-right">{inr(r.emi)}</td>
                          <td className="px-3 py-2 text-right">{inr(r.principal)}</td>
                          <td className="px-3 py-2 text-right text-ink-2">{inr(r.interest)}</td>
                          <td className="px-3 py-2 text-right font-semibold">{inr(r.balance)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      <TrustReceiptView receipt={result.receipt} />

      <p className="flex items-start gap-2 text-[11.5px] leading-relaxed text-muted">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        {t("footer_note")}
      </p>
    </div>
  );
}

/* ---------- Gauge ---------- */

const MAX = 0.6; // the dial runs 0–60%; anything above pins at the end
const CX = 120, CY = 118, R = 92;
const pt = (ratio: number, r = R) => {
  const a = Math.PI * (1 - Math.min(Math.max(ratio, 0), MAX) / MAX);
  return { x: CX + r * Math.cos(a), y: CY - r * Math.sin(a) };
};
const arc = (a: number, b: number, r = R) => {
  const p = pt(a, r), q = pt(b, r);
  return `M ${p.x.toFixed(2)} ${p.y.toFixed(2)} A ${r} ${r} 0 0 1 ${q.x.toFixed(2)} ${q.y.toFixed(2)}`;
};

function useTween(to: number, reduced: boolean) {
  const [v, setV] = React.useState(reduced ? to : 0);
  React.useEffect(() => {
    if (reduced) { setV(to); return; }
    const c = animate(0, to, { type: "spring", stiffness: 70, damping: 16, onUpdate: setV });
    return () => c.stop();
  }, [to, reduced]);
  return v;
}

export function EmiGauge({ lean, typical, color, label }: { lean: number; typical: number; color: string; label: string }) {
  const t = useT(growDict);
  const reduced = useReducedMotion();
  const v = useTween(lean, reduced);
  const needle = pt(v, R);
  const tickIn = pt(typical, R - 14), tickOut = pt(typical, R + 14);
  const labels = [0, 0.2, 0.35, 0.6];

  return (
    <figure className="mx-auto w-full max-w-[260px]" role="img" aria-label={label}>
      <svg viewBox="0 0 240 140" className="w-full overflow-visible">
        {/* zones (soft) */}
        <path d={arc(0, 0.2)} stroke={C.ok} strokeOpacity={0.22} strokeWidth={16} fill="none" strokeLinecap="round" />
        <path d={arc(0.2, 0.35)} stroke={C.warn} strokeOpacity={0.25} strokeWidth={16} fill="none" />
        <path d={arc(0.35, MAX)} stroke={C.danger} strokeOpacity={0.22} strokeWidth={16} fill="none" strokeLinecap="round" />
        {/* value arc */}
        {v > 0.002 && <path d={arc(0, Math.min(v, MAX))} stroke={color} strokeWidth={16} fill="none" strokeLinecap="round" />}
        {/* zone boundary labels */}
        {labels.map((l) => {
          const p = pt(l, R + 22);
          return (
            <text key={l} x={p.x} y={p.y + 3} textAnchor="middle" fontSize="9.5" fontWeight={600} fill={C.muted}>
              {l === MAX ? "60%+" : `${Math.round(l * 100)}%`}
            </text>
          );
        })}
        {/* typical month marker */}
        <line x1={tickIn.x} y1={tickIn.y} x2={tickOut.x} y2={tickOut.y} stroke={C.ink} strokeOpacity={0.7} strokeWidth={2.5} strokeLinecap="round" />
        {/* lean-month marker riding the arc */}
        <circle cx={needle.x} cy={needle.y} r={10} fill="#fff" stroke={color} strokeWidth={4} />
        <text x={CX} y={CY - 18} textAnchor="middle" fontSize="30" fontWeight={800} fill={C.ink} style={{ fontVariantNumeric: "tabular-nums" }}>
          {Math.round(v * 100)}%
        </text>
        <text x={CX} y={CY + 2} textAnchor="middle" fontSize="10" fontWeight={600} fill={C.muted}>
          {t("lean_month")}
        </text>
      </svg>
      <figcaption className="-mt-1 text-center text-[11.5px] font-semibold text-ink-2">{t("of_lean")}</figcaption>
    </figure>
  );
}

/* ---------- Amortisation ---------- */

function AmortChart({ schedule }: { schedule: CreditCheck["schedule"] }) {
  const t = useT(growDict);
  const reduced = useReducedMotion();
  type Row = CreditCheck["schedule"][number];
  return (
    <div className="h-[190px]" role="img" aria-label={t("amort_aria")}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={schedule} margin={{ top: 6, right: 4, bottom: 0, left: 0 }} barCategoryGap={schedule.length > 18 ? "12%" : "22%"}>
          <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: C.muted }} tickMargin={6}
            interval={schedule.length > 12 ? Math.ceil(schedule.length / 8) - 1 : 0} />
          <YAxis tickLine={false} axisLine={false} width={44} tick={{ fontSize: 11, fill: C.muted }} tickCount={4}
            tickFormatter={(v: number) => inr(v, { compact: true })} />
          <Tooltip
            cursor={{ fill: "rgba(14,26,43,0.04)", radius: 6 }}
            content={({ active, payload }) => {
              const r = active && (payload?.[0]?.payload as Row | undefined);
              if (!r) return null;
              return (
                <ChartTip
                  title={t("month_n", { n: r.month })}
                  rows={[
                    { label: t("emi"), value: inr(r.emi) },
                    { label: t("principal"), value: inr(r.principal), color: C.deep },
                    { label: t("interest"), value: inr(r.interest), color: "rgba(0,163,224,0.5)" },
                    { label: t("balance"), value: inr(r.balance) },
                  ]}
                />
              );
            }}
          />
          <Bar dataKey="principal" stackId="e" fill={C.deep} isAnimationActive={!reduced} animationDuration={700} />
          <Bar dataKey="interest" stackId="e" fill="rgba(0,163,224,0.5)" radius={[5, 5, 0, 0]} isAnimationActive={!reduced} animationDuration={700} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

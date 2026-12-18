"use client";
// Shared (FRONTEND.md): AffordResultView({ result }). Used by the Money afford planner and by Meera's afford card.
import * as React from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { ArrowRight, CircleCheck, CircleX, TriangleAlert } from "lucide-react";
import type { AffordResult, UiOp } from "@/lib/types";
import { inr, fmtDate, cn } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { CountUp } from "@/components/ui/primitives";
import { TrustReceiptView } from "@/components/ui/trust-receipt";
import { moneyDict } from "./i18n";

const VERDICT = {
  yes: { icon: CircleCheck, box: "bg-ok/[.08] border-ok/20", ic: "bg-ok text-white", title: "vYes", sub: "vYesSub" },
  tight: { icon: TriangleAlert, box: "bg-warn/[.09] border-warn/25", ic: "bg-warn text-white", title: "vTight", sub: "vTightSub" },
  short: { icon: CircleX, box: "bg-danger/[.07] border-danger/20", ic: "bg-danger text-white", title: "vShort", sub: "vShortSub" },
} as const;

function opRoute(op?: UiOp): string | null {
  if (!op) return null;
  if (op.op === "navigate") return op.route;
  if (op.op === "open_sheet") {
    const p = (op.params || {}) as Record<string, unknown>;
    const q = (o: Record<string, unknown>) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)])).toString();
    switch (op.sheet) {
      case "afford": return `/app/money?${q({ sheet: "afford", amount: p.amount, purpose: p.purpose })}`;
      case "goal": return "/app/grow?tab=savings";
      case "credit": return `/app/grow?${q({ tab: "credit", amount: p.amount, tenure: p.tenure })}`;
      case "policy": return `/app/grow?${q({ tab: "insurance", product: p.product, q: p.q })}`;
      case "scan": return `/app/shield?${q({ text: p.text })}`;
      case "golden_hour": return "/app/shield/golden-hour";
      case "case": return p.id ? `/app/cases/${p.id}` : "/app/cases";
    }
  }
  return null;
}

export function AffordResultView({ result }: { result: AffordResult }) {
  const t = useT(moneyDict);
  const router = useRouter();
  const v = VERDICT[result.verdict] ?? VERDICT.tight;
  const Icon = v.icon;
  const date = fmtDate(result.by_date);

  const stats = [
    { label: t("afSafeNow"), value: result.safe_to_spend, cls: "text-ink" },
    { label: t("afExpected", { date }), value: result.expected_in_by_date, cls: "text-brand-deep", note: t("afExpectedNote") },
    ...(result.shortfall > 0 ? [{ label: t("afShortfall"), value: result.shortfall, cls: "text-danger" }] : []),
  ];

  return (
    <div className="space-y-4">
      <motion.div initial={{ opacity: 0, y: 8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 26 }}
        className={cn("flex items-start gap-3.5 rounded-[22px] border p-4", v.box)} role="status">
        <motion.span initial={{ scale: 0.4, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 300, damping: 16, delay: 0.1 }}
          className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-2xl", v.ic)}>
          <Icon className="h-5.5 w-5.5" aria-hidden />
        </motion.span>
        <div className="min-w-0">
          <p className="text-[17px] font-bold tracking-tight text-ink">{t(v.title)}</p>
          <p className="mt-0.5 text-[13px] text-ink-2">{t(v.sub)}</p>
          <p className="mt-1.5 text-[12px] font-medium text-muted">{t("afFor", { amount: inr(result.amount), purpose: result.purpose || "—", date })}</p>
        </div>
      </motion.div>

      <div className={cn("grid gap-2.5", stats.length === 3 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-2")}>
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl border border-line bg-surface p-3.5">
            <p className="text-[11.5px] font-medium leading-tight text-muted">{s.label}</p>
            <CountUp value={s.value} className={cn("mt-1 block text-[19px] font-bold", s.cls)} />
            {s.note && <p className="mt-0.5 text-[10.5px] leading-tight text-muted">{s.note}</p>}
          </div>
        ))}
      </div>

      {result.options.length > 0 && (
        <div>
          <p className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-muted">{t("afOptions")}</p>
          <div className="space-y-2">
            {result.options.map((o, i) => {
              const route = opRoute(o.action);
              const inner = (
                <>
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-brand/10 text-[13px] font-bold text-brand-deep">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-semibold text-ink">{o.title}</span>
                    <span className="mt-0.5 block text-[12.5px] leading-snug text-ink-2">{o.detail}</span>
                  </span>
                  {route && <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />}
                </>
              );
              return (
                <motion.div key={o.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.05 }}>
                  {route ? (
                    <button type="button" onClick={() => router.push(route)}
                      className="group flex w-full items-start gap-3 rounded-2xl border border-line bg-surface p-3.5 text-left transition-colors hover:bg-surface-2">
                      {inner}
                    </button>
                  ) : (
                    <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-3.5">{inner}</div>
                  )}
                </motion.div>
              );
            })}
          </div>
        </div>
      )}

      <TrustReceiptView receipt={result.receipt} />
    </div>
  );
}

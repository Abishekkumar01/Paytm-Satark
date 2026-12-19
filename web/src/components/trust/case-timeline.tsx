"use client";
// Transparent complaint timeline: a vertical stepper (submitted → verified → in review → resolved, with the
// action-required / rejected / escalated branches) and every event nested under the step it belongs to.
import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bot, Check, Headset, Sparkles, User as UserIcon, X } from "lucide-react";
import type { Case, CaseEvent, CaseStatus } from "@/lib/types";
import { cn, fmtDate } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { trustDict, type TrustKey } from "./dict";

export const statusKey = (s: CaseStatus) => ("st_" + s) as TrustKey;

export function buildSteps(status: CaseStatus): CaseStatus[] {
  const base: CaseStatus[] = ["submitted", "verified", "in_review"];
  if (status === "action_required") return [...base, "action_required", "resolved"];
  if (status === "escalated") return [...base, "escalated", "resolved"];
  if (status === "rejected") return [...base, "rejected"];
  return [...base, "resolved"];
}

const ACTOR: Record<CaseEvent["actor"], { icon: React.ElementType; cls: string; key: TrustKey }> = {
  customer: { icon: UserIcon, cls: "bg-brand/10 text-brand-deep", key: "actor_customer" },
  agent: { icon: Headset, cls: "bg-ok/10 text-ok", key: "actor_agent" },
  system: { icon: Bot, cls: "bg-ink/[.06] text-ink-2", key: "actor_system" },
  saathi: { icon: Sparkles, cls: "bg-violet/10 text-violet", key: "actor_saathi" },
};

export function CaseTimeline({ c }: { c: Case }) {
  const t = useT(trustDict);
  const reduce = false as boolean; // motion stays on even when the OS asks to reduce it (the presenter's PC has it off)
  const steps = React.useMemo(() => buildSteps(c.status), [c.status]);
  const current = Math.max(0, steps.indexOf(c.status));
  const terminal = c.status === "resolved" || c.status === "rejected";

  // Attach each event to a step: its own status if on the path, else the latest step reached so far.
  const byStep = React.useMemo(() => {
    const map = new Map<number, CaseEvent[]>();
    let at = 0;
    const evs = [...(c.events || [])].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
    for (const e of evs) {
      if (e.status) { const i = steps.indexOf(e.status); if (i >= 0) at = i; }
      map.set(at, [...(map.get(at) || []), e]);
    }
    return map;
  }, [c.events, steps]);

  return (
    <ol className="relative" data-saathi-target="case-timeline" aria-label={t("tl_title")}>
      {steps.map((s, i) => {
        const done = i < current || (terminal && i === current);
        const isCurrent = i === current && !terminal;
        const bad = s === "rejected";
        const last = i === steps.length - 1;
        const events = byStep.get(i) || [];
        return (
          <li key={s} className="relative flex gap-4 pb-1">
            {!last && (
              <span className="absolute left-[15px] top-8 bottom-0 w-[2px] overflow-hidden rounded-full bg-ink/[.07]" aria-hidden>
                <motion.span className="block w-full bg-ok/70" initial={false} animate={{ height: i < current ? "100%" : "0%" }}
                  transition={{ type: "spring", stiffness: 120, damping: 24 }} />
              </span>
            )}
            <div className="relative z-10 mt-0.5 h-8 w-8 shrink-0">
              {isCurrent && !reduce && (
                <motion.span className={cn("absolute inset-0 rounded-full", s === "action_required" ? "bg-warn/30" : s === "escalated" ? "bg-violet/30" : "bg-brand/30")}
                  animate={{ scale: [1, 1.6], opacity: [0.7, 0] }} transition={{ duration: 1.8, repeat: Infinity, ease: "easeOut" }} aria-hidden />
              )}
              <motion.span
                key={`${s}-${done}-${isCurrent}`}
                initial={reduce ? false : { scale: 0.6, opacity: 0.4 }} animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 300, damping: 18 }}
                className={cn("relative grid h-8 w-8 place-items-center rounded-full border-2 text-[12px] font-bold",
                  done && !bad && "border-ok bg-ok text-white",
                  done && bad && "border-danger bg-danger text-white",
                  isCurrent && s === "action_required" && "border-warn bg-warn text-white",
                  isCurrent && s === "escalated" && "border-violet bg-violet text-white",
                  isCurrent && s !== "action_required" && s !== "escalated" && "border-brand bg-surface text-brand",
                  !done && !isCurrent && "border-line bg-surface text-muted")}
                aria-hidden>
                {done ? (bad ? <X className="h-4 w-4" /> : <Check className="h-4 w-4" strokeWidth={3} />) : isCurrent ? <span className="h-2.5 w-2.5 rounded-full bg-current" /> : i + 1}
              </motion.span>
            </div>
            <div className={cn("min-w-0 flex-1", last ? "pb-0" : "pb-6")}>
              <p className={cn("text-[14px] font-bold", !done && !isCurrent ? "text-muted" : "text-ink")}>
                {t(statusKey(s))}
                <span className="sr-only"> · {done ? t("tl_done") : isCurrent ? t("tl_current") : t("tl_upcoming")}</span>
                {isCurrent && <span className="ml-2 rounded-full bg-brand/10 px-2 py-0.5 align-middle text-[10.5px] font-semibold text-brand-deep">{t("tl_now")}</span>}
              </p>
              <p className="text-[12px] text-muted">{t(("hint_" + s) as TrustKey)}</p>
              <AnimatePresence initial={false}>
                {events.length > 0 && (
                  <motion.ul initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="mt-2.5 space-y-2">
                    {events.map((e) => {
                      const A = ACTOR[e.actor] || ACTOR.system;
                      const Icon = A.icon;
                      return (
                        <motion.li key={e.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                          className="flex gap-2.5 rounded-2xl border border-line bg-surface-2 px-3 py-2.5">
                          <span className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-lg", A.cls)} title={t(A.key)}>
                            <Icon className="h-3.5 w-3.5" aria-hidden /><span className="sr-only">{t(A.key)}</span>
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                              <p className="text-[13px] font-semibold text-ink">{e.title}</p>
                              <time className="tnum text-[11px] text-muted" dateTime={e.at}>{fmtDate(e.at, true)}</time>
                            </div>
                            {e.detail && <p className="mt-0.5 text-[12.5px] leading-snug text-ink-2">{e.detail}</p>}
                          </div>
                        </motion.li>
                      );
                    })}
                  </motion.ul>
                )}
              </AnimatePresence>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

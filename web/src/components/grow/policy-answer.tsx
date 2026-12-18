"use client";
// Ask-the-Policy answer: a covered verdict chip, the plain-words answer, and every cited clause quoted verbatim.
// Shared: Meera's policy card renders this too.
import * as React from "react";
import { motion } from "motion/react";
import { BadgeCheck, CircleCheck, CircleDot, CircleHelp, CircleX, Quote, Sparkles } from "lucide-react";
import type { PolicyAnswer } from "@/lib/types";
import { cn } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Badge } from "@/components/ui/primitives";
import { growDict } from "./i18n";

const COVER = {
  yes: { Icon: CircleCheck, cls: "bg-ok/10 text-ok ring-ok/20", key: "covered_yes" },
  no: { Icon: CircleX, cls: "bg-danger/10 text-danger ring-danger/20", key: "covered_no" },
  partly: { Icon: CircleDot, cls: "bg-warn/12 text-[#a86e00] ring-warn/25", key: "covered_partly" },
  unclear: { Icon: CircleHelp, cls: "bg-ink/[.06] text-ink-2 ring-ink/10", key: "covered_unclear" },
} as const;

export function PolicyAnswerView({ answer }: { answer: PolicyAnswer }) {
  const t = useT(growDict);
  const c = COVER[answer.covered] ?? COVER.unclear;
  return (
    <article className="rounded-[22px] border border-line bg-surface p-4 shadow-card sm:p-5" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-bold ring-1", c.cls)}>
          <c.Icon className="h-4 w-4" aria-hidden />
          {t(c.key)}
        </span>
        {answer.ai_used ? (
          <Badge tone="violet"><Sparkles className="h-3 w-3" aria-hidden />{t("ai")}</Badge>
        ) : (
          <Badge tone="ok"><BadgeCheck className="h-3 w-3" aria-hidden />{t("rule")}</Badge>
        )}
      </div>

      <p className="mt-3 text-[11.5px] font-semibold uppercase tracking-wide text-muted">{t("you_asked")}</p>
      <p className="text-[13.5px] font-semibold text-ink-2">“{answer.question}”</p>

      <p className="mt-3 text-[15px] leading-relaxed text-ink">{answer.answer}</p>

      {answer.citations.length > 0 && (
        <div className="mt-4 space-y-2.5">
          <p className="text-[11.5px] font-semibold uppercase tracking-wide text-muted">{t("from_policy")}</p>
          {answer.citations.map((ct, i) => (
            <motion.blockquote
              key={ct.clause_id + i}
              initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ type: "spring", stiffness: 260, damping: 26, delay: 0.06 * i }}
              className="relative rounded-r-2xl border-l-[3px] border-brand bg-brand/[.05] py-3 pl-4 pr-3"
            >
              <Quote className="absolute right-3 top-3 h-4 w-4 text-brand/30" aria-hidden />
              <p className="pr-6 text-[12px] font-bold text-brand-deep">
                {t("clause", { id: ct.clause_id })}
                {ct.title && <span className="font-semibold text-ink-2"> · {ct.title}</span>}
              </p>
              <p className="mt-1 text-[13px] italic leading-relaxed text-ink">“{ct.quote}”</p>
            </motion.blockquote>
          ))}
        </div>
      )}

      {answer.ai_used && <p className="mt-3 text-[11.5px] text-muted">{t("ai_note")}</p>}
    </article>
  );
}

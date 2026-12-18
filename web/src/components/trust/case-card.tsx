"use client";
// A complaint at a glance: id, title, amount, status, channel, breach risk and a compact Rights Clock.
import * as React from "react";
import Link from "next/link";
import { ChevronRight, Flame, MessageCircle, Mic, Smartphone } from "lucide-react";
import type { Case } from "@/lib/types";
import { cn, inr, timeAgo } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Badge, Card, toneFor } from "@/components/ui/primitives";
import { trustDict, type TrustKey } from "./dict";
import { RightsClockCard } from "./rights-clock";
import { statusKey } from "./case-timeline";

const CHANNEL = { voice: Mic, chat: MessageCircle, app: Smartphone } as const;

export function CaseCard({ c, href }: { c: Case; href?: string }) {
  const t = useT(trustDict);
  const Icon = CHANNEL[c.channel] || Smartphone;
  const open = c.status !== "resolved" && c.status !== "rejected";
  const body = (
    <Card interactive className="group p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-brand-deep/[.07] text-brand-deep" title={t(("ch_" + c.channel) as TrustKey)}>
          <Icon className="h-[18px] w-[18px]" aria-hidden />
          <span className="sr-only">{t(("ch_" + c.channel) as TrustKey)}</span>
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[11.5px] text-muted">
            <span className="tnum font-semibold text-ink-2">{c.id}</span>
            <span aria-hidden>·</span>
            <span>{t("cc_updated", { ago: timeAgo(c.updated_at) })}</span>
          </div>
          <p className="mt-0.5 line-clamp-2 text-[14.5px] font-bold leading-snug text-ink">{c.title}</p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge tone={toneFor.case(c.status)} dot>{t(statusKey(c.status))}</Badge>
            {open && c.breach_risk !== "low" && (
              <Badge tone={c.breach_risk === "high" ? "danger" : "warn"}>
                <Flame className="h-3 w-3" aria-hidden />{t(c.breach_risk === "high" ? "cc_risk_high" : "cc_risk_medium")}
              </Badge>
            )}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {c.amount != null && <span className="tnum text-[15px] font-extrabold text-ink">{inr(c.amount)}</span>}
          {href && <ChevronRight className="h-4 w-4 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />}
        </div>
      </div>
      {c.rights && open && <div className="mt-3"><RightsClockCard rights={c.rights} compact /></div>}
    </Card>
  );
  if (!href) return body;
  return (
    <Link href={href} className={cn("block rounded-[24px]")} aria-label={`${c.id} · ${c.title} · ${t(statusKey(c.status))}`}>
      {body}
    </Link>
  );
}

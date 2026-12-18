"use client";
// One payment row: avatar initial, counterparty, rail · time, amount (green in / ink out), status badge, risk icon.
import Link from "next/link";
import { ShieldAlert, TriangleAlert, Clock, Scale } from "lucide-react";
import type { Txn } from "@/lib/types";
import { Badge, toneFor } from "@/components/ui/primitives";
import { cn, fmtTime, fmtDate, inr } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { payDict } from "./i18n";

const AVATAR_TONES = [
  "bg-brand/10 text-[#00739e]",
  "bg-violet/10 text-violet",
  "bg-ok/10 text-ok",
  "bg-warn/12 text-[#a86e00]",
  "bg-brand-deep/10 text-brand-deep",
];
export function avatarTone(name: string) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length];
}
export const initials = (name: string) =>
  name.replace(/[^A-Za-z\s]/g, " ").trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "₹";

export function TxnRow({ txn, href, showDate }: { txn: Txn; href?: string; showDate?: boolean }) {
  const t = useT(payDict);
  const isIn = txn.direction === "in";
  const danger = txn.risk?.level === "danger";
  const caution = txn.risk?.level === "caution";
  const muted = txn.status === "failed" && !txn.debited;
  const rightsLive = txn.rights && txn.rights.state !== "resolved";

  const body = (
    <div className={cn("group flex items-center gap-3.5 px-4 py-3.5 transition-colors", href && "hover:bg-surface-2")}>
      <div className="relative">
        <div className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-[13px] font-bold", danger ? "bg-danger/10 text-danger" : avatarTone(txn.counterparty))}>
          {danger ? <ShieldAlert className="h-5 w-5" aria-hidden /> : initials(txn.counterparty)}
        </div>
        {rightsLive && (
          <span className="absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full border-2 border-surface bg-warn text-white" title={t("rightsTitle")}>
            <Scale className="h-2.5 w-2.5" aria-hidden />
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className="truncate text-[14.5px] font-semibold text-ink">{txn.counterparty}</p>
          {caution && <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-warn" aria-label={t("risk_caution")} />}
        </div>
        <p className="mt-0.5 flex items-center gap-1.5 truncate text-[12.5px] text-muted">
          <span>{txn.rail}</span>
          <span aria-hidden>·</span>
          <span className="tnum">{showDate ? fmtDate(txn.created_at, true) : fmtTime(txn.created_at)}</span>
          {txn.category && txn.category !== "Sales" && (<><span aria-hidden>·</span><span>{txn.category}</span></>)}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <p className={cn("tnum text-[15px] font-bold", muted ? "text-muted line-through decoration-1" : isIn ? "text-ok" : "text-ink")}>
          {isIn ? "+" : "−"}{inr(txn.amount)}
        </p>
        {danger ? (
          <Badge tone="danger" className="py-0.5"><ShieldAlert className="h-3 w-3" aria-hidden />{t("risk_danger")}</Badge>
        ) : txn.status !== "success" ? (
          <Badge tone={toneFor.txn(txn.status)} className="py-0.5">
            {txn.status === "pending" && <Clock className="h-3 w-3" aria-hidden />}
            {t(`st_${txn.status}` as "st_success")}
          </Badge>
        ) : (
          <span className="text-[11.5px] font-medium text-muted">{isIn ? t("received") : t("paid")}</span>
        )}
      </div>
    </div>
  );

  return href ? (
    <Link href={href} className="block rounded-2xl focus-visible:outline-offset-[-2px]" aria-label={`${txn.counterparty}, ${isIn ? "+" : "−"}${inr(txn.amount)}, ${txn.status}`}>
      {body}
    </Link>
  ) : body;
}

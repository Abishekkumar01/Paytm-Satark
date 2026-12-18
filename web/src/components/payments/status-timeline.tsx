"use client";
// A small vertical status timeline derived deterministically from the txn fields (no invented times beyond created_at).
import { motion } from "motion/react";
import { CircleCheck, CircleX, Clock, Undo2, ArrowRight } from "lucide-react";
import type { Txn } from "@/lib/types";
import { cn, fmtDate } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { payDict } from "./i18n";

type Step = { label: string; tone: "ok" | "warn" | "danger" | "brand" | "muted"; icon: React.ReactNode; at?: string; current?: boolean };

export function StatusTimeline({ txn }: { txn: Txn }) {
  const t = useT(payDict);
  const ic = "h-3.5 w-3.5";
  const steps: Step[] = [{ label: t("tl_initiated"), tone: "ok", icon: <ArrowRight className={ic} />, at: txn.created_at }];
  if (txn.direction === "out") {
    if (txn.status === "success") {
      steps.push({ label: t("tl_debited"), tone: "ok", icon: <CircleCheck className={ic} /> });
      steps.push({ label: t("tl_credited", { name: txn.counterparty }), tone: "ok", icon: <CircleCheck className={ic} />, current: true });
    } else if (txn.status === "failed") {
      steps.push(txn.debited
        ? { label: t("tl_debited"), tone: "warn", icon: <CircleCheck className={ic} /> }
        : { label: t("tl_notDebited"), tone: "ok", icon: <CircleCheck className={ic} /> });
      steps.push({ label: t("tl_bankFailed"), tone: "danger", icon: <CircleX className={ic} />, current: !txn.debited });
      if (txn.debited) steps.push({ label: t("tl_reversed"), tone: "muted", icon: <Undo2 className={ic} />, current: true });
    } else if (txn.status === "pending") {
      steps.push({ label: t("tl_debited"), tone: "ok", icon: <CircleCheck className={ic} /> });
      steps.push({ label: t("tl_pending"), tone: "warn", icon: <Clock className={ic} />, current: true });
    } else {
      steps.push({ label: t("tl_bankFailed"), tone: "danger", icon: <CircleX className={ic} /> });
      steps.push({ label: t("tl_reversed"), tone: "ok", icon: <Undo2 className={ic} />, current: true });
    }
  } else {
    if (txn.status === "success") steps.push({ label: t("tl_received"), tone: "ok", icon: <CircleCheck className={ic} />, current: true });
    else if (txn.status === "pending") {
      steps.push({ label: t("tl_pending"), tone: "warn", icon: <Clock className={ic} /> });
      steps.push({ label: t("tl_awaiting"), tone: "muted", icon: <Clock className={ic} />, current: true });
    } else if (txn.status === "reversed") steps.push({ label: t("tl_reversed"), tone: "brand", icon: <Undo2 className={ic} />, current: true });
    else steps.push({ label: t("tl_bankFailed"), tone: "danger", icon: <CircleX className={ic} />, current: true });
  }

  const dot = { ok: "bg-ok text-white", warn: "bg-warn text-white", danger: "bg-danger text-white", brand: "bg-brand text-white", muted: "border-2 border-dashed border-line bg-surface text-muted" };
  return (
    <ol className="relative">
      {steps.map((s, i) => (
        <motion.li key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.06 * i, type: "spring", stiffness: 260, damping: 26 }}
          className="relative flex gap-3 pb-5 last:pb-0">
          {i < steps.length - 1 && <span className="absolute left-[13px] top-7 h-[calc(100%-24px)] w-px bg-line" aria-hidden />}
          <span className={cn("relative z-[1] grid h-7 w-7 shrink-0 place-items-center rounded-full", dot[s.tone])} aria-hidden>{s.icon}</span>
          <div className="pt-1">
            <p className={cn("text-[14px] font-semibold", s.tone === "muted" ? "text-muted" : "text-ink", s.current && s.tone !== "muted" && "text-ink")}>{s.label}</p>
            {s.at && <p className="tnum mt-0.5 text-[12px] text-muted">{fmtDate(s.at, true)}</p>}
          </div>
        </motion.li>
      ))}
    </ol>
  );
}

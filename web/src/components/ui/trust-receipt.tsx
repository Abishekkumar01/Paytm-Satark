"use client";
// The Trust Receipt: Satark's signature "show your working" card. observed → recommend → why → risks → next steps,
// with what was verified vs not. Used by afford, credit, scan, cases and Meera cards. Owned by the lead.
import * as React from "react";
import { motion, AnimatePresence } from "motion/react";
import { BadgeCheck, ChevronDown, Eye, Lightbulb, ShieldAlert, ListChecks, CircleSlash, Sparkles, FileText } from "lucide-react";
import type { TrustReceipt } from "@/lib/types";
import { cn, fmtDate } from "@/lib/format";
import { Badge } from "./primitives";

export function TrustReceiptView({ receipt, defaultOpen = false, className }: { receipt: TrustReceipt; defaultOpen?: boolean; className?: string }) {
  const [open, setOpen] = React.useState(defaultOpen);
  return (
    <div className={cn("overflow-hidden rounded-[20px] border border-dashed border-ink/15 bg-surface-2", className)}>
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 px-4 py-3 text-left" aria-expanded={open}>
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-brand-deep text-white"><FileText className="h-4 w-4" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-bold text-ink">Trust Receipt · {receipt.title}</span>
          <span className="block truncate text-[11.5px] text-muted">{receipt.id} · {fmtDate(receipt.created_at, true)}</span>
        </span>
        {receipt.ai_used ? <Badge tone="violet"><Sparkles className="h-3 w-3" />AI-assisted</Badge> : <Badge tone="ok"><BadgeCheck className="h-3 w-3" />Rule-based</Badge>}
        <ChevronDown className={cn("h-4 w-4 text-muted transition-transform", open && "rotate-180")} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ type: "spring", stiffness: 260, damping: 30 }}>
            <div className="space-y-3.5 border-t border-dashed border-ink/15 px-4 py-4 text-[13px]">
              <Block icon={<Eye className="h-3.5 w-3.5" />} label="What we observed" items={receipt.observed} />
              <div>
                <Label icon={<Lightbulb className="h-3.5 w-3.5" />} text="What we recommend" />
                <p className="mt-1 rounded-xl bg-brand/[.07] px-3 py-2 font-semibold text-brand-deep">{receipt.recommendation}</p>
              </div>
              <Block icon={<ListChecks className="h-3.5 w-3.5" />} label="Why" items={receipt.why} />
              <Block icon={<ShieldAlert className="h-3.5 w-3.5" />} label="What could go wrong" items={receipt.risks} tone="warn" />
              <Block icon={<ListChecks className="h-3.5 w-3.5" />} label="Next steps" items={receipt.next_steps} ordered />
              <div className="grid gap-2 sm:grid-cols-2">
                <MiniList title="Verified" icon={<BadgeCheck className="h-3.5 w-3.5 text-ok" />} items={receipt.verified} />
                <MiniList title="Not verified" icon={<CircleSlash className="h-3.5 w-3.5 text-warn" />} items={receipt.not_verified} />
              </div>
              {receipt.sources.length > 0 && (
                <div className="text-[11.5px] text-muted">
                  Sources: {receipt.sources.map((s, i) => (
                    <span key={i}>{i > 0 && " · "}{/^https?:/.test(s.ref) ? <a className="underline decoration-dotted hover:text-ink" href={s.ref} target="_blank" rel="noreferrer">{s.label}</a> : <span title={s.ref}>{s.label}</span>}</span>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const Label = ({ icon, text }: { icon: React.ReactNode; text: string }) => (
  <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">{icon}{text}</p>
);
function Block({ icon, label, items, tone, ordered }: { icon: React.ReactNode; label: string; items: string[]; tone?: "warn"; ordered?: boolean }) {
  if (!items?.length) return null;
  return (
    <div>
      <Label icon={icon} text={label} />
      <ul className="mt-1 space-y-1">
        {items.map((t, i) => (
          <li key={i} className="flex gap-2 text-ink-2">
            <span className={cn("mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full", tone === "warn" ? "bg-warn" : "bg-ink/25", ordered && "mt-0 h-auto w-auto rounded-none bg-transparent text-[11.5px] font-bold text-muted")}>{ordered ? `${i + 1}.` : ""}</span>
            <span>{t}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
function MiniList({ title, icon, items }: { title: string; icon: React.ReactNode; items: string[] }) {
  return (
    <div className="rounded-xl bg-surface p-2.5">
      <p className="mb-1 flex items-center gap-1.5 text-[11.5px] font-bold text-ink">{icon}{title}</p>
      <ul className="space-y-0.5 text-[12px] text-ink-2">{items.length ? items.map((t, i) => <li key={i}>• {t}</li>) : <li className="text-muted">—</li>}</ul>
    </div>
  );
}

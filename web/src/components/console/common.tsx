"use client";
// Small console building blocks: labels, chips, badges, the SLA countdown cell and the error helper.
import * as React from "react";
import { AlertOctagon, AppWindow, Clock, MessageSquareText, Mic, ShieldAlert } from "lucide-react";
import { ApiError } from "@/lib/api";
import type { Case, CaseStatus, RightsClock } from "@/lib/types";
import { cn, dur } from "@/lib/format";
import { Badge, ErrorState, toneFor } from "@/components/ui/primitives";

export const CATEGORY_LABEL: Record<Case["category"], string> = {
  failed_debit: "Failed debit",
  pending_receipt: "Pending receipt",
  fraud: "Fraud",
  wrong_transfer: "Wrong transfer",
  duplicate: "Paid twice",
  screenshot: "Screenshot check",
  refund: "Refund",
  other: "Other",
};
export const CATEGORY_COLOR: Record<Case["category"], string> = {
  failed_debit: "#00A3E0",
  pending_receipt: "#0A2A66",
  fraud: "#D64545",
  wrong_transfer: "#D98E04",
  duplicate: "#7C3AED",
  screenshot: "#DB2777",
  refund: "#1F9D6B",
  other: "#8A93A3",
};
export const STATUS_LABEL: Record<CaseStatus, string> = {
  submitted: "Submitted",
  verified: "Verified",
  in_review: "In review",
  action_required: "Action required",
  resolved: "Resolved",
  rejected: "Rejected",
  escalated: "Escalated",
};
export const CHANNEL_LABEL: Record<Case["channel"], string> = { voice: "Voice", chat: "Chat", app: "App" };

/** Next statuses an agent may move a case to (the server enforces the same rules and answers 409 otherwise). */
export const NEXT_STATUS: Record<CaseStatus, CaseStatus[]> = {
  submitted: ["verified", "rejected"],
  verified: ["in_review", "rejected"],
  in_review: ["action_required", "resolved", "rejected"],
  action_required: ["in_review", "resolved", "rejected"],
  escalated: ["in_review", "resolved", "rejected"],
  resolved: [],
  rejected: [],
};
export const isOpen = (s: CaseStatus) => s !== "resolved" && s !== "rejected";

export function CategoryChip({ category, className }: { category: Case["category"]; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[11.5px] font-semibold text-ink-2", className)}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: CATEGORY_COLOR[category] }} aria-hidden />
      {CATEGORY_LABEL[category]}
    </span>
  );
}

export function ChannelIcon({ channel, withLabel, className }: { channel: Case["channel"]; withLabel?: boolean; className?: string }) {
  const Icon = channel === "voice" ? Mic : channel === "chat" ? MessageSquareText : AppWindow;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-ink-2", className)} title={`Raised via ${CHANNEL_LABEL[channel]}`}>
      <span className={cn("grid h-6 w-6 place-items-center rounded-lg", channel === "voice" ? "bg-violet/10 text-violet" : "bg-ink/[.05]")}>
        <Icon className="h-3.5 w-3.5" aria-hidden />
      </span>
      {withLabel ? <span className="text-[12.5px]">{CHANNEL_LABEL[channel]}</span> : <span className="sr-only">{CHANNEL_LABEL[channel]}</span>}
    </span>
  );
}

export function StatusBadge({ status }: { status: CaseStatus }) {
  return <Badge tone={toneFor.case(status)} dot>{STATUS_LABEL[status]}</Badge>;
}

export function PriorityBadge({ p }: { p: Case["priority"] }) {
  const cls = p === "p1" ? "border-danger/30 text-danger bg-danger/[.06]" : p === "p2" ? "border-warn/30 text-[#a86e00] bg-warn/[.07]" : "border-line text-ink-2 bg-surface-2";
  return (
    <span className={cn("inline-flex h-6 items-center gap-1 rounded-md border px-1.5 font-mono text-[11px] font-bold uppercase tracking-wide", cls)}>
      {p === "p1" && <ShieldAlert className="h-3 w-3" aria-hidden />}
      {p.toUpperCase()}
    </span>
  );
}

/** Live hours left on a rights clock: ticks every 30s from the server's hours_left/now snapshot. */
export function useHoursLeft(rights?: RightsClock | null): number | null {
  const [tick, setTick] = React.useState(0);
  React.useEffect(() => {
    if (!rights) return;
    const t = setInterval(() => setTick((x) => x + 1), 30_000);
    return () => clearInterval(t);
  }, [rights]);
  if (!rights) return null;
  void tick;
  const drift = (Date.now() - new Date(rights.now).getTime()) / 3_600_000;
  return rights.hours_left - (Number.isFinite(drift) && drift > 0 ? drift : 0);
}

export function SlaCell({ c }: { c: Case }) {
  const h = useHoursLeft(c.rights);
  if (!isOpen(c.status)) return <span className="text-[12.5px] text-muted">Closed</span>;
  if (!c.rights || h === null) return <span className="text-[12.5px] text-muted">No TAT</span>;
  const total = Math.max(1, c.rights.tat_days * 24);
  const pct = Math.max(0, Math.min(100, (h / total) * 100));
  if (h < 0) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-danger">
        <AlertOctagon className="h-3.5 w-3.5" aria-hidden />
        <span className="tnum">Overdue {dur(h)}</span>
      </span>
    );
  }
  const tone = h <= 6 ? "bg-danger" : h <= 12 ? "bg-warn" : "bg-ok";
  return (
    <span className="inline-flex flex-col gap-1">
      <span className={cn("inline-flex items-center gap-1 text-[12.5px] font-semibold tnum", h <= 6 ? "text-danger" : h <= 12 ? "text-[#a86e00]" : "text-ink-2")}>
        <Clock className="h-3.5 w-3.5" aria-hidden />
        {dur(h)} left
      </span>
      <span className="h-1 w-20 overflow-hidden rounded-full bg-ink/[.06]" aria-hidden>
        <span className={cn("block h-full rounded-full", tone)} style={{ width: `${pct}%` }} />
      </span>
    </span>
  );
}

export function ApiErrorView({ error, onRetry, className }: { error: Error; onRetry?: () => void; className?: string }) {
  const e = error instanceof ApiError ? error : null;
  return <ErrorState className={className} message={error.message || "Request failed"} errorId={e?.errorId} onRetry={onRetry} />;
}

export function errorText(e: unknown): string {
  if (e instanceof ApiError) return `${e.message} · Error ID: ${e.errorId}`;
  return (e as Error)?.message || "Something went wrong";
}

export function PageHeader({ title, sub, actions }: { title: string; sub?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[22px] font-bold tracking-tight text-ink">{title}</h1>
        {sub && <p className="mt-1 text-[13.5px] text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

const RISK_ORDER = { high: 0, medium: 1, low: 2 } as const;
/** Breach-risk order: open before closed, high risk first, then the least time left, then oldest. */
export function byBreachRisk(a: Case, b: Case): number {
  const oa = isOpen(a.status) ? 0 : 1, ob = isOpen(b.status) ? 0 : 1;
  if (oa !== ob) return oa - ob;
  const r = RISK_ORDER[a.breach_risk] - RISK_ORDER[b.breach_risk];
  if (r) return r;
  const ha = a.rights?.hours_left ?? Infinity, hb = b.rights?.hours_left ?? Infinity;
  if (ha !== hb) return ha - hb;
  return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
}

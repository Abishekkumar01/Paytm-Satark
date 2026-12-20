"use client";
// Case workspace pieces: customer + txn cards, AI summary, timeline, RBI rights clock and the action panel.
import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import {
  AlertOctagon, ArrowRight, Bot, Building2, CheckCircle2, Copy, Gavel, Headset, Languages, Phone, Quote, Scale, Sparkles, User as UserIcon, UserCheck, Wand2,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { AgentCase, CaseEvent, CaseStatus, RightsClock, Txn, User } from "@/lib/types";
import { cn, dur, fmtDate, inr, timeAgo } from "@/lib/format";
import { Badge, Button, Card, toneFor } from "@/components/ui/primitives";
import { errorText, isOpen, NEXT_STATUS, STATUS_LABEL, useHoursLeft } from "./common";

const LANG_NAME: Record<string, string> = { en: "English", hi: "Hindi", kn: "Kannada" };

function Row({ k, v, mono }: { k: string; v: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2 text-[13px]">
      <dt className="shrink-0 text-muted">{k}</dt>
      <dd className={cn("min-w-0 text-right font-semibold text-ink", mono && "break-all font-mono text-[12px]")}>{v}</dd>
    </div>
  );
}

function CopyBtn({ text, label }: { text: string; label: string }) {
  return (
    <button aria-label={`Copy ${label}`} className="ml-1.5 inline-grid h-6 w-6 place-items-center rounded-md text-muted hover:bg-ink/5 hover:text-ink"
      onClick={() => { navigator.clipboard?.writeText(text).then(() => toast.success(`${label} copied`)).catch(() => undefined); }}>
      <Copy className="h-3 w-3" aria-hidden />
    </button>
  );
}

export function CustomerCard({ customer, userId }: { customer?: User; userId: string }) {
  return (
    <Card className="p-5">
      <div className="flex items-center gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-deep text-[15px] font-bold text-white">{customer?.avatar_initials || "?"}</span>
        <div className="min-w-0">
          <div className="truncate text-[15px] font-bold text-ink">{customer?.name || userId}</div>
          <div className="truncate text-[12.5px] text-muted">{customer?.business || "Customer"}{customer?.city ? ` · ${customer.city}` : ""}</div>
        </div>
      </div>
      <dl className="mt-4 divide-y divide-line/70 border-t border-line/70">
        <Row k="Customer id" v={<span className="font-mono text-[12px]">{userId}</span>} />
        <Row k="Language" v={<span className="inline-flex items-center gap-1.5"><Languages className="h-3.5 w-3.5 text-muted" aria-hidden />{LANG_NAME[customer?.lang || "en"]}</span>} />
        {customer?.trusted_contact ? (
          <Row k="Trusted contact" v={<span className="leading-tight"><span className="block">{customer.trusted_contact.name} <span className="font-medium text-muted">({customer.trusted_contact.relation})</span></span>
            <span className="inline-flex items-center gap-1 font-mono text-[11.5px] font-medium text-ink-2"><Phone className="h-3 w-3" aria-hidden />{customer.trusted_contact.phone_masked}</span></span>} />
        ) : <Row k="Trusted contact" v={<span className="font-medium text-muted">None on file</span>} />}
      </dl>
    </Card>
  );
}

export function TxnCard({ txn, txnId }: { txn?: Txn | null; txnId?: string | null }) {
  if (!txn) {
    return (
      <Card className="p-5">
        <div className="text-[12px] font-bold uppercase tracking-[.08em] text-muted">Transaction</div>
        <p className="mt-2 text-[13px] text-ink-2">{txnId ? <>Linked to <span className="font-mono">{txnId}</span></> : "No transaction linked to this case."}</p>
      </Card>
    );
  }
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <div className="text-[12px] font-bold uppercase tracking-[.08em] text-muted">Transaction</div>
        <Badge tone={toneFor.txn(txn.status)} dot className="capitalize">{txn.status}</Badge>
      </div>
      <div className="mt-2 text-[28px] font-bold tracking-tight tnum">{txn.direction === "out" ? "−" : "+"}{inr(txn.amount)}</div>
      <div className="text-[12.5px] text-muted">{txn.direction === "out" ? "to" : "from"} <span className="font-semibold text-ink-2">{txn.counterparty}</span> · {txn.counterparty_vpa_masked}</div>
      <dl className="mt-3 divide-y divide-line/70 border-t border-line/70">
        <Row k="Txn id" mono v={<>{txn.id}<CopyBtn text={txn.id} label="Txn id" /></>} />
        <Row k="UTR" mono v={<>{txn.utr}<CopyBtn text={txn.utr} label="UTR" /></>} />
        <Row k="Rail" v={txn.rail} />
        <Row k="Debited" v={txn.debited ? <span className="inline-flex items-center gap-1 text-danger"><AlertOctagon className="h-3.5 w-3.5" aria-hidden />Yes, account debited</span> : <span className="text-ok">No</span>} />
        <Row k="Time" v={fmtDate(txn.created_at, true)} />
        {txn.note && <Row k="Note" v={<span className="font-medium">{txn.note}</span>} />}
      </dl>
    </Card>
  );
}

export function AiSummary({ text }: { text?: string | null }) {
  return (
    <Card className="relative overflow-hidden p-5">
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-violet/70 via-violet/30 to-transparent" aria-hidden />
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-bold text-ink">Case summary</h2>
        <Badge tone="violet"><Sparkles className="h-3 w-3" aria-hidden />AI-assisted</Badge>
      </div>
      {text ? <p className="mt-3 whitespace-pre-line text-[14px] leading-relaxed text-ink">{text}</p>
        : <p className="mt-3 text-[13.5px] text-muted">No AI summary for this case yet. Read the customer&apos;s words below.</p>}
      <p className="mt-3 text-[11.5px] text-muted">Amounts, ids and deadlines on this page come from deterministic rules, not the model. Verify before acting.</p>
    </Card>
  );
}

export function CustomerWords({ text, channel, at }: { text: string; channel: string; at: string }) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-bold text-ink">In the customer&apos;s words</h2>
        <span className="text-[12px] text-muted">via {channel} · {timeAgo(at)}</span>
      </div>
      <blockquote className="relative mt-3 rounded-2xl bg-surface-2 p-4 pl-11 text-[14px] leading-relaxed text-ink-2">
        <Quote className="absolute left-4 top-4 h-4 w-4 text-brand/60" aria-hidden />
        {text}
      </blockquote>
    </Card>
  );
}

const ACTOR: Record<CaseEvent["actor"], { icon: React.ElementType; cls: string; label: string }> = {
  customer: { icon: UserIcon, cls: "bg-brand/10 text-brand", label: "Customer" },
  agent: { icon: Headset, cls: "bg-brand-deep/10 text-brand-deep", label: "Agent" },
  system: { icon: Gavel, cls: "bg-ink/[.06] text-ink-2", label: "System" },
  saathi: { icon: Bot, cls: "bg-violet/10 text-violet", label: "Meera" },
};

export function Timeline({ events }: { events: CaseEvent[] }) {
  const sorted = [...events].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  return (
    <Card className="p-5">
      <h2 className="text-[15px] font-bold text-ink">Timeline</h2>
      <ol className="relative mt-4">
        <AnimatePresence initial={false}>
          {sorted.map((e, i) => {
            const a = ACTOR[e.actor] || ACTOR.system;
            const Icon = a.icon;
            return (
              <motion.li key={e.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 260, damping: 26 }}
                className="relative flex gap-3.5 pb-5 last:pb-0">
                {i < sorted.length - 1 && <span className="absolute left-[15px] top-8 h-[calc(100%-28px)] w-px bg-line" aria-hidden />}
                <span className={cn("relative grid h-8 w-8 shrink-0 place-items-center rounded-full", a.cls)} title={a.label}><Icon className="h-4 w-4" aria-hidden /></span>
                <div className="min-w-0 flex-1 pt-0.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[13.5px] font-semibold text-ink">{e.title}</span>
                    {e.status && <Badge tone={toneFor.case(e.status)}>{STATUS_LABEL[e.status]}</Badge>}
                  </div>
                  {e.detail && <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{e.detail}</p>}
                  <div className="mt-1 text-[11.5px] text-muted">{a.label} · {fmtDate(e.at, true)}</div>
                </div>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ol>
    </Card>
  );
}

export function RightsPanel({ rights, open }: { rights?: RightsClock | null; open: boolean }) {
  const h = useHoursLeft(rights);
  if (!rights || h === null) {
    return (
      <Card className="p-5">
        <div className="flex items-center gap-2 text-[13px] font-bold text-ink"><Scale className="h-4 w-4 text-muted" aria-hidden />RBI rights clock</div>
        <p className="mt-2 text-[12.5px] text-muted">No RBI turnaround rule applies to this case.</p>
      </Card>
    );
  }
  const breached = h < 0 && open;
  const total = Math.max(1, rights.tat_days * 24);
  const used = Math.max(0, Math.min(1, 1 - h / total));
  const extraDays = breached ? Math.ceil(-h / 24) : 0;
  const accrued = Math.max(rights.compensation_accrued, breached ? extraDays * rights.compensation_per_day : 0);
  const r = 34, circ = 2 * Math.PI * r;
  const color = !open || rights.state === "resolved" ? "#1F9D6B" : breached ? "#D64545" : h <= 6 ? "#D98E04" : "#00A3E0";
  return (
    <Card className={cn("overflow-hidden p-0", breached && "border-danger/30")}>
      <div className={cn("flex items-center gap-4 p-5", breached ? "bg-danger/[.05]" : "bg-surface-2")}>
        <div className="relative h-[84px] w-[84px] shrink-0">
          <svg viewBox="0 0 84 84" className="h-full w-full -rotate-90" aria-hidden>
            <circle cx="42" cy="42" r={r} fill="none" stroke="rgba(14,26,43,.07)" strokeWidth="7" />
            <motion.circle cx="42" cy="42" r={r} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round" strokeDasharray={circ}
              initial={{ strokeDashoffset: circ }} animate={{ strokeDashoffset: circ * (1 - (breached ? 1 : used)) }} transition={{ type: "spring", stiffness: 80, damping: 20 }} />
          </svg>
          <div className="absolute inset-0 grid place-items-center text-center">
            <span className="text-[11px] font-bold uppercase leading-tight" style={{ color }}>{!open ? "Closed" : breached ? "Overdue" : "Left"}</span>
          </div>
        </div>
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-[.08em] text-muted">RBI rights clock · T+{rights.tat_days}</div>
          <div className={cn("mt-0.5 text-[24px] font-bold leading-tight tnum", breached ? "text-danger" : "text-ink")} aria-live="polite">
            {!open ? "Resolved" : breached ? `${dur(h)} over` : `${dur(h)}`}
          </div>
          <div className="text-[12px] text-muted">Deadline {fmtDate(rights.deadline_at, true)}</div>
        </div>
      </div>
      <div className="p-5 pt-4">
        <div className="text-[13px] font-semibold leading-snug text-ink">{rights.rule_title}</div>
        <div className="mt-1 text-[11.5px] leading-snug text-muted">{rights.source}</div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-line p-3">
            <div className="text-[11px] font-semibold text-muted">Compensation accrued</div>
            <div className={cn("mt-1 text-[18px] font-bold tnum", accrued ? "text-danger" : "text-ink")}>{inr(accrued)}</div>
          </div>
          <div className="rounded-2xl border border-line p-3">
            <div className="text-[11px] font-semibold text-muted">Rate</div>
            <div className="mt-1 text-[18px] font-bold tnum">{inr(rights.compensation_per_day)}<span className="text-[12px] font-semibold text-muted">/day</span></div>
          </div>
        </div>
        <div className="mt-3 flex gap-2 rounded-2xl bg-warn/[.08] p-3 text-[12px] leading-snug text-[#7a5200]">
          <Gavel className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span><b>Compensation must be credited suo moto</b>, without the customer asking. {rights.auto_credit_note}</span>
        </div>
        {rights.ombudsman?.eligible && (
          <div className="mt-2 text-[11.5px] text-violet">Ombudsman escalation available{rights.ombudsman.eligible_from ? ` from ${fmtDate(rights.ombudsman.eligible_from)}` : ""}.</div>
        )}
      </div>
    </Card>
  );
}

function suggestions(c: AgentCase): string[] {
  const amt = c.amount != null ? inr(c.amount) : "the amount";
  const comp = c.rights?.compensation_accrued ? inr(c.rights.compensation_accrued) : null;
  const byCat: Record<AgentCase["category"], string[]> = {
    failed_debit: [
      "Reversal initiated with remitter bank; expected within 24h",
      "Verified in switch logs: debited, beneficiary not credited",
      comp ? `Compensation of ${comp} will be credited suo moto with the reversal` : `Reversal of ${amt} confirmed to the customer`,
    ],
    pending_receipt: ["Payer bank confirms credit is pending; settles by T+1", "Asked the payer bank to push the credit status", `Credit of ${amt} confirmed by beneficiary bank`],
    fraud: ["1930 complaint reference recorded; beneficiary flagged for freeze", "Asked the customer to keep screenshots and SMS", "Lien request raised on the beneficiary account"],
    wrong_transfer: ["Return request sent to beneficiary bank with customer consent", "Beneficiary contacted via their bank; awaiting response"],
    screenshot: ["Checked the UTR with the payer's bank: genuine, credit on its way", "No such payment at the payer's bank: fake, reported on 1930 and payer flagged for freeze"],
    duplicate: [`Payee returned the second payment of ${amt} with one tap`, "No reply in 48 hours: dispute raised with the payee's bank, both UTRs attached"],
    refund: [`Merchant refund of ${amt} traced; credited to source account`, "Refund pending at merchant; follow-up raised"],
    other: ["Called the customer and explained next steps"],
  };
  const lang = c.customer?.lang && c.customer.lang !== "en" ? `Called the customer; explained the timeline in ${LANG_NAME[c.customer.lang]}` : "Called the customer; explained the timeline";
  return [...byCat[c.category], lang, "Awaiting customer's bank statement"];
}

const STATUS_BTN: Partial<Record<CaseStatus, { variant: "primary" | "ok" | "danger" | "outline" | "soft" }>> = {
  verified: { variant: "soft" }, in_review: { variant: "primary" }, action_required: { variant: "outline" }, resolved: { variant: "ok" }, rejected: { variant: "danger" },
};

export function ActionPanel({ c, onUpdated }: { c: AgentCase; onUpdated: () => void }) {
  const next = NEXT_STATUS[c.status] || [];
  const [target, setTarget] = React.useState<CaseStatus | null>(null);
  const [note, setNote] = React.useState("");
  const [resolution, setResolution] = React.useState("");
  const [busy, setBusy] = React.useState<null | "submit" | "assign">(null);
  const [conflict, setConflict] = React.useState<string | null>(null);
  const needsResolution = target === "resolved" || target === "rejected";
  const mine = c.assigned_to === "a_priya";

  React.useEffect(() => { setTarget(null); setConflict(null); }, [c.status]);

  const submit = async () => {
    if (needsResolution && !resolution.trim()) { toast.error("Add a resolution before closing the case."); return; }
    if (!target && !note.trim()) { toast.error("Pick a next status or write a note."); return; }
    setBusy("submit"); setConflict(null);
    try {
      const body: Parameters<typeof api.agentUpdate>[1] = {};
      if (target) body.status = target;
      if (note.trim()) body.note = note.trim();
      if (needsResolution) body.resolution = resolution.trim();
      if (!c.assigned_to) body.assigned_to = "a_priya";
      const u = await api.agentUpdate(c.id, body);
      toast.success(target ? `${c.id} moved to ${STATUS_LABEL[u.status]}` : `Note added to ${c.id}`, { description: "The customer's app updates live." });
      setNote(""); setResolution(""); setTarget(null);
      onUpdated();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setConflict(e.message);
      toast.error(errorText(e));
    } finally { setBusy(null); }
  };

  const assign = async () => {
    setBusy("assign");
    try { await api.agentUpdate(c.id, { assigned_to: "a_priya" }); toast.success(`${c.id} assigned to you`); onUpdated(); }
    catch (e) { toast.error(errorText(e)); }
    finally { setBusy(null); }
  };

  return (
    <Card className="p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-bold text-ink">Take action</h2>
        {mine ? <Badge tone="ok"><UserCheck className="h-3 w-3" aria-hidden />Assigned to you</Badge>
          : <Button size="sm" variant="outline" onClick={assign} loading={busy === "assign"}><UserCheck className="h-3.5 w-3.5" aria-hidden />Assign to me</Button>}
      </div>
      {c.assigned_to && !mine && <p className="mt-1 text-[12px] text-muted">Assigned to {c.assigned_to}</p>}

      {next.length ? (
        <>
          <div className="mt-4 text-[11.5px] font-bold uppercase tracking-[.08em] text-muted">Move to</div>
          <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Next status">
            {next.map((s) => (
              <Button key={s} size="sm" role="radio" aria-checked={target === s} variant={target === s ? STATUS_BTN[s]?.variant || "primary" : "outline"}
                onClick={() => setTarget(target === s ? null : s)} className={cn(target === s && "ring-2 ring-offset-2 ring-offset-surface ring-brand/30")}>
                {s === "resolved" && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />}
                {STATUS_LABEL[s]}
              </Button>
            ))}
          </div>
        </>
      ) : (
        <div className="mt-4 flex items-center gap-2 rounded-2xl bg-ok/[.07] p-3 text-[12.5px] text-ok"><CheckCircle2 className="h-4 w-4" aria-hidden />This case is closed ({STATUS_LABEL[c.status]}). You can still add a note.</div>
      )}

      <label className="mt-4 block">
        <span className="text-[11.5px] font-bold uppercase tracking-[.08em] text-muted">Note to customer</span>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Visible on the customer's case timeline"
          className="mt-2 w-full resize-y rounded-[14px] border border-line bg-surface-2 p-3 text-[13px] leading-relaxed outline-none focus:border-brand/50 focus:bg-surface focus:ring-4 focus:ring-brand/10" />
      </label>
      <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Suggested replies">
        {suggestions(c).map((s) => (
          <button key={s} onClick={() => setNote((n) => (n.trim() ? n.trim() + " " : "") + s + ".")}
            className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-left text-[11.5px] font-medium text-ink-2 transition hover:border-brand/40 hover:bg-brand/[.05] hover:text-ink">
            <Wand2 className="h-3 w-3 shrink-0 text-brand" aria-hidden />{s}
          </button>
        ))}
      </div>

      <AnimatePresence initial={false}>
        {needsResolution && (
          <motion.label initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="block overflow-hidden">
            <span className="mt-4 block text-[11.5px] font-bold uppercase tracking-[.08em] text-muted">Resolution <span className="text-danger">*</span></span>
            <textarea value={resolution} onChange={(e) => setResolution(e.target.value)} rows={3} required aria-required
              placeholder={target === "resolved" ? "e.g. ₹2,000 reversed to source account; ₹100 compensation credited suo moto." : "Reason for rejection, in plain words"}
              className="mt-2 w-full resize-y rounded-[14px] border border-line bg-surface-2 p-3 text-[13px] leading-relaxed outline-none focus:border-brand/50 focus:bg-surface focus:ring-4 focus:ring-brand/10" />
          </motion.label>
        )}
      </AnimatePresence>

      {conflict && (
        <div role="alert" className="mt-3 flex gap-2 rounded-2xl border border-danger/20 bg-danger/[.06] p-3 text-[12.5px] text-danger">
          <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><span><b>Not allowed:</b> {conflict}</span>
        </div>
      )}

      <Button className="mt-4 w-full" variant={target === "rejected" ? "danger" : target === "resolved" ? "ok" : "primary"} onClick={submit} loading={busy === "submit"}
        disabled={!target && !note.trim()}>
        {target ? <>Move to {STATUS_LABEL[target]}<ArrowRight className="h-4 w-4" aria-hidden /></> : "Add note"}
      </Button>
      {isOpen(c.status) && <p className="mt-2 text-center text-[11.5px] text-muted">The customer sees every status change instantly.</p>}
    </Card>
  );
}

export function CaseHeaderMeta({ c }: { c: AgentCase }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted">
      <Building2 className="h-3.5 w-3.5" aria-hidden />{c.customer?.business || c.user_id} · opened {fmtDate(c.created_at, true)} · updated {timeAgo(c.updated_at)}
    </span>
  );
}

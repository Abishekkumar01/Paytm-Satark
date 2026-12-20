"use client";
// Compact renderers for every SaathiCard type, sized for a chat bubble (≈300px). Reuses the Trust area's CaseCard and
// RightsClockCard (agreed props), and the lead's TrustReceiptView. Everything else is a compact own version with a
// link to the full screen.
import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import {
  AlertTriangle, ArrowDownLeft, ArrowUpRight, ArrowRight, BadgeCheck, CalendarClock, Check, Clock3, FileText, Landmark,
  PiggyBank, ShieldAlert, ShieldCheck, ShieldQuestion, Siren, Umbrella, Wallet, X,
} from "lucide-react";
import type { AffordResult, CreditCheck, GoldenHour, Goal, PolicyAnswer, SaathiCard, SavingsSim, ScanResult, Txn, FinanceSummary } from "@/lib/types";
import { cn, fmtDate, inr } from "@/lib/format";
import { GoalIcon } from "@/components/ui/role-mark";
import { useT } from "@/lib/i18n";
import { Badge, Progress, toneFor } from "@/components/ui/primitives";
import { TrustReceiptView } from "@/components/ui/trust-receipt";
import { CaseCard } from "@/components/trust/case-card";
import { RightsClockCard } from "@/components/trust/rights-clock";
import { saathiDict } from "./i18n";
import { XrayView } from "@/components/desk/screen-check";

const shell = "overflow-hidden rounded-[18px] border border-line bg-surface shadow-card";

export function SaathiCardView({ card, onAnswer, answered, onNavigate, scanText }: {
  card: SaathiCard;
  /** the text the user asked to check (for "See full X-Ray") */
  scanText?: string;
  /** confirm buttons → "yes" / "no" through the same path (text or voice) */
  onAnswer?: (text: string, display: string) => void;
  answered?: boolean;
  /** called when a card link moves the screen (the dock minimises on phones) */
  onNavigate?: () => void;
}) {
  switch (card.type) {
    case "txn": return <TxnMini txn={card.txn} />;
    case "case": return <div onClickCapture={onNavigate}><CaseCard c={card.case} href={`/app/cases/${encodeURIComponent(card.case.id)}`} /></div>;
    case "rights": return <div onClickCapture={onNavigate}><RightsClockCard rights={card.rights} txn={card.txn} compact /></div>;
    case "afford": return <AffordMini r={card.result} onNavigate={onNavigate} />;
    case "scan": return <ScanMini r={card.result} onNavigate={onNavigate} text={scanText} />;
    case "goal": return <GoalMini goal={card.goal} sim={card.sim} onNavigate={onNavigate} />;
    case "credit": return <CreditMini r={card.result} onNavigate={onNavigate} />;
    case "policy": return <PolicyMini a={card.answer} onNavigate={onNavigate} />;
    case "golden_hour": return <GoldenMini gh={card.gh} onNavigate={onNavigate} />;
    case "summary": return <SummaryMini s={card.summary} />;
    case "confirm": return <ConfirmMini title={card.title} lines={card.lines} yes={card.confirm_text} no={card.cancel_text} onAnswer={onAnswer} answered={answered} />;
    case "receipt": return <TrustReceiptView receipt={card.receipt} />;
    case "xray": return <XrayView card={card} onAnswer={onAnswer ? (t: string) => onAnswer(t, t) : undefined} />;
    default: return null;
  }
}

function CardLink({ href, children, onNavigate, tone = "brand" }: { href: string; children: React.ReactNode; onNavigate?: () => void; tone?: "brand" | "danger" }) {
  return (
    <Link href={href} onClick={onNavigate}
      className={cn("flex items-center justify-between gap-2 border-t border-line px-3.5 py-2.5 text-[12.5px] font-semibold transition-colors",
        tone === "danger" ? "bg-danger/[.06] text-danger hover:bg-danger/10" : "text-brand-deep hover:bg-brand/[.06]")}>
      {children}<ArrowRight className="h-3.5 w-3.5" />
    </Link>
  );
}

function Head({ icon, title, badge, tone = "brand" }: { icon: React.ReactNode; title: React.ReactNode; badge?: React.ReactNode; tone?: "brand" | "ok" | "warn" | "danger" | "violet" }) {
  const bg = { brand: "bg-brand/10 text-brand-deep", ok: "bg-ok/10 text-ok", warn: "bg-warn/12 text-[#a86e00]", danger: "bg-danger/10 text-danger", violet: "bg-violet/10 text-violet" }[tone];
  return (
    <div className="flex items-center gap-2.5 px-3.5 pt-3">
      <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-xl", bg)}>{icon}</span>
      <p className="min-w-0 flex-1 truncate text-[13px] font-bold text-ink">{title}</p>
      {badge}
    </div>
  );
}

// ---------------------------------------------------------------- txn
function TxnMini({ txn }: { txn: Txn }) {
  const t = useT(saathiDict);
  const inn = txn.direction === "in";
  return (
    <Link href={`/app/payments/${encodeURIComponent(txn.id)}`} className={cn(shell, "flex items-center gap-3 p-3 transition-colors hover:bg-surface-2")}>
      <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-2xl", inn ? "bg-ok/10 text-ok" : "bg-ink/[.06] text-ink-2")}>
        {inn ? <ArrowDownLeft className="h-4.5 w-4.5" /> : <ArrowUpRight className="h-4.5 w-4.5" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-semibold text-ink">{txn.counterparty}</span>
        <span className="block truncate text-[11.5px] text-muted">{txn.id} · {fmtDate(txn.created_at, true)}</span>
      </span>
      <span className="flex flex-col items-end gap-1">
        <span className={cn("tnum text-[14px] font-bold", inn ? "text-ok" : "text-ink")}>{inn ? "+" : "−"}{inr(txn.amount)}</span>
        <Badge tone={toneFor.txn(txn.status)} aria-label={`${t("txn_status")}: ${txn.status}`}>{txn.status}</Badge>
      </span>
    </Link>
  );
}

// ---------------------------------------------------------------- afford
function AffordMini({ r, onNavigate }: { r: AffordResult; onNavigate?: () => void }) {
  const t = useT(saathiDict);
  const tone = toneFor.verdict(r.verdict);
  const label = r.verdict === "yes" ? t("verdict_yes") : r.verdict === "tight" ? t("verdict_tight") : t("verdict_short");
  const have = r.safe_to_spend + r.expected_in_by_date;
  const pct = r.amount > 0 ? Math.min(100, (have / r.amount) * 100) : 100;
  const href = `/app/money?sheet=afford&amount=${encodeURIComponent(String(r.amount))}${r.purpose ? `&purpose=${encodeURIComponent(r.purpose)}` : ""}`;
  return (
    <div className={shell}>
      <Head icon={<Wallet className="h-4 w-4" />} title={<>{inr(r.amount)} · <span className="font-semibold text-ink-2">{r.purpose}</span></>}
        badge={<Badge tone={tone} dot>{label}</Badge>} tone={tone === "neutral" ? "brand" : tone} />
      <div className="space-y-2 px-3.5 pb-3 pt-2.5">
        <Progress value={pct} tone={tone === "ok" ? "ok" : tone === "warn" ? "warn" : "danger"} />
        <div className="grid grid-cols-3 gap-2 text-[11px]">
          <Stat label={t("safe_to_spend")} value={inr(r.safe_to_spend)} />
          <Stat label={t("expected_in")} value={inr(r.expected_in_by_date)} />
          <Stat label={t("shortfall")} value={r.shortfall > 0 ? inr(r.shortfall) : "—"} tone={r.shortfall > 0 ? "danger" : undefined} />
        </div>
        {r.options?.[0] && <p className="rounded-xl bg-surface-2 px-2.5 py-2 text-[12px] text-ink-2"><span className="font-semibold text-ink">{r.options[0].title}</span> · {r.options[0].detail}</p>}
      </div>
      <CardLink href={href} onNavigate={onNavigate}>{t("open_planner")}</CardLink>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "danger" | "ok" }) {
  return (
    <div className="min-w-0 rounded-xl bg-surface-2 px-2 py-1.5">
      <p className="truncate text-[10.5px] font-medium text-muted">{label}</p>
      <p className={cn("tnum truncate text-[12.5px] font-bold text-ink", tone === "danger" && "text-danger", tone === "ok" && "text-ok")}>{value}</p>
    </div>
  );
}

// ---------------------------------------------------------------- scan
function ScanMini({ r, onNavigate, text }: { r: ScanResult; onNavigate?: () => void; text?: string }) {
  const t = useT(saathiDict);
  const tone = r.verdict === "safe" ? "ok" : r.verdict === "caution" ? "warn" : "danger";
  const Icon = r.verdict === "safe" ? ShieldCheck : r.verdict === "caution" ? ShieldQuestion : ShieldAlert;
  const label = r.verdict === "safe" ? t("scan_safe") : r.verdict === "caution" ? t("scan_caution") : t("scan_danger");
  const sev = { high: "bg-danger", medium: "bg-warn", low: "bg-ink/30" } as const;
  return (
    <div className={shell}>
      <div className={cn("flex items-center gap-2.5 px-3.5 py-3", tone === "danger" ? "bg-danger/[.07]" : tone === "warn" ? "bg-warn/[.08]" : "bg-ok/[.07]")}>
        <Icon className={cn("h-6 w-6 shrink-0", tone === "danger" ? "text-danger" : tone === "warn" ? "text-[#a86e00]" : "text-ok")} />
        <div className="min-w-0 flex-1">
          <p className={cn("text-[13.5px] font-bold", tone === "danger" ? "text-danger" : tone === "warn" ? "text-[#a86e00]" : "text-ok")}>{label}</p>
          <p className="line-clamp-2 text-[12px] text-ink-2">{r.headline}</p>
        </div>
      </div>
      {r.flags.length > 0 && (
        <ul className="space-y-1.5 px-3.5 py-2.5">
          {r.flags.slice(0, 3).map((f) => (
            <li key={f.id} className="flex gap-2 text-[12px]">
              <span className={cn("mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full", sev[f.severity])} aria-hidden />
              <span><span className="font-semibold text-ink">{f.label}</span><span className="text-ink-2"> · {f.explanation}</span></span>
            </li>
          ))}
        </ul>
      )}
      {r.pattern && <p className="px-3.5 pb-2.5 text-[11px] text-muted">{r.pattern}</p>}
      <CardLink href={text ? `/app/shield?text=${encodeURIComponent(text)}` : "/app/shield"} onNavigate={onNavigate} tone={tone === "danger" ? "danger" : "brand"}>{t("see_xray")}</CardLink>
    </div>
  );
}

// ---------------------------------------------------------------- goal
function GoalMini({ goal, sim, onNavigate }: { goal: Goal; sim: SavingsSim; onNavigate?: () => void }) {
  const t = useT(saathiDict);
  const pct = goal.target > 0 ? (goal.saved / goal.target) * 100 : 0;
  return (
    <div className={shell}>
      <Head icon={<GoalIcon emoji={goal.emoji} className="h-4 w-4" />} title={goal.name} tone="ok"
        badge={<span className="tnum text-[12px] font-bold text-ok">{Math.round(pct)}%</span>} />
      <div className="space-y-2.5 px-3.5 pb-3 pt-2.5">
        <Progress value={pct} tone="ok" />
        <p className="tnum text-[12px] text-ink-2"><span className="font-bold text-ink">{inr(goal.saved)}</span> {t("saved_of")} {inr(goal.target)}</p>
        <div className="flex items-center gap-2 rounded-xl bg-ok/[.07] px-2.5 py-2">
          <CalendarClock className="h-4 w-4 shrink-0 text-ok" />
          <p className="text-[12px] text-ink-2">{t("goal_eta")} <span className="font-bold text-ink">{fmtDate(sim.eta_p50)}</span> · <span className="tnum">{inr(sim.per_week_p50)}{t("per_week")}</span></p>
        </div>
      </div>
      <CardLink href="/app/grow?tab=savings" onNavigate={onNavigate}>{t("open_goal")}</CardLink>
    </div>
  );
}

// ---------------------------------------------------------------- credit
function CreditMini({ r, onNavigate }: { r: CreditCheck; onNavigate?: () => void }) {
  const t = useT(saathiDict);
  const tone = toneFor.verdict(r.verdict);
  const label = r.verdict === "comfortable" ? t("credit_comfortable") : r.verdict === "stretch" ? t("credit_stretch") : t("credit_risky");
  const ratio = Math.round(r.emi_to_income_lean * 100);
  return (
    <div className={shell}>
      <Head icon={<Landmark className="h-4 w-4" />} title={<>{inr(r.amount)} · {r.tenure_months} {t("months")}</>} badge={<Badge tone={tone} dot>{label}</Badge>} tone={tone === "neutral" ? "brand" : tone} />
      <div className="grid grid-cols-2 gap-2 px-3.5 pb-3 pt-2.5">
        <Stat label={t("emi")} value={inr(r.emi)} />
        <Stat label={`APR`} value={`${r.apr_pct}%`} />
        <div className="col-span-2">
          <div className="mb-1 flex items-baseline justify-between text-[11.5px]">
            <span className="text-muted">{t("emi")} {t("of_lean_income")}</span>
            <span className={cn("tnum font-bold", tone === "ok" ? "text-ok" : tone === "warn" ? "text-[#a86e00]" : "text-danger")}>{ratio}%</span>
          </div>
          <Progress value={ratio} tone={tone === "ok" ? "ok" : tone === "warn" ? "warn" : "danger"} />
        </div>
      </div>
      <CardLink href={`/app/grow?tab=credit&amount=${r.amount}&tenure=${r.tenure_months}`} onNavigate={onNavigate}>{t("open_credit")}</CardLink>
    </div>
  );
}

// ---------------------------------------------------------------- policy
function PolicyMini({ a, onNavigate }: { a: PolicyAnswer; onNavigate?: () => void }) {
  const t = useT(saathiDict);
  const map = { yes: ["ok", t("covered_yes"), Check], no: ["danger", t("covered_no"), X], partly: ["warn", t("covered_partly"), AlertTriangle], unclear: ["neutral", t("covered_unclear"), ShieldQuestion] } as const;
  const [tone, label, Icon] = map[a.covered] || map.unclear;
  const c = a.citations?.[0];
  return (
    <div className={shell}>
      <Head icon={<Umbrella className="h-4 w-4" />} title={a.question} tone="violet" badge={<Badge tone={tone}><Icon className="h-3 w-3" />{label}</Badge>} />
      <div className="space-y-2 px-3.5 pb-3 pt-2.5">
        <p className="text-[12.5px] leading-relaxed text-ink-2">{a.answer}</p>
        {c && (
          <blockquote className="rounded-xl border-l-[3px] border-violet/50 bg-violet/[.05] px-2.5 py-2 text-[11.5px] text-ink-2">
            <p className="mb-0.5 text-[10.5px] font-bold uppercase tracking-wider text-violet">{t("clause")} {c.clause_id} · {c.title}</p>
            <p className="line-clamp-3 italic">“{c.quote}”</p>
          </blockquote>
        )}
      </div>
      <CardLink href={`/app/grow?tab=insurance&product=${encodeURIComponent(a.product_id)}&q=${encodeURIComponent(a.question)}`} onNavigate={onNavigate}>{t("open_policy")}</CardLink>
    </div>
  );
}

// ---------------------------------------------------------------- golden hour
function useNow(ms = 1000) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => { const h = window.setInterval(() => setNow(Date.now()), ms); return () => window.clearInterval(h); }, [ms]);
  return now;
}
const two = (n: number) => String(Math.floor(n)).padStart(2, "0");
function GoldenMini({ gh, onNavigate }: { gh: GoldenHour; onNavigate?: () => void }) {
  const t = useT(saathiDict);
  const now = useNow();
  const fraudAt = new Date(gh.fraud_at).getTime();
  const elapsedS = Number.isFinite(fraudAt) ? Math.max(0, (now - fraudAt) / 1000) : gh.elapsed_minutes * 60;
  const win = elapsedS <= 7200 ? "golden" : elapsedS <= 86400 ? "urgent" : "late";
  const leftS = Math.max(0, 7200 - elapsedS);
  const pct = Math.min(100, (elapsedS / 7200) * 100);
  const done = gh.steps.filter((s) => s.done).length;
  return (
    <div className={cn(shell, "border-danger/25")}>
      <div className="flex items-center gap-3 bg-danger/[.07] px-3.5 py-3">
        <motion.span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-danger text-white"
          animate={win === "golden" ? { scale: [1, 1.06, 1] } : undefined} transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}>
          <Siren className="h-5 w-5" />
        </motion.span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-danger">{win === "golden" ? t("gh_golden") : win === "urgent" ? t("gh_urgent") : t("gh_late")}</p>
          <p className="tnum text-[22px] font-extrabold leading-tight text-ink" aria-live="off">
            {win === "golden" ? `${two(leftS / 3600)}:${two((leftS % 3600) / 60)}:${two(leftS % 60)}` : `${Math.floor(elapsedS / 3600)}h ${two((elapsedS % 3600) / 60)}m`}
          </p>
          <p className="text-[11px] text-muted">{win === "golden" ? gh.recovery_hint : `${t("gh_elapsed")} · ${gh.recovery_hint}`}</p>
        </div>
      </div>
      <div className="h-1 bg-danger/10"><div className="h-full bg-danger transition-[width] duration-1000 ease-linear" style={{ width: `${pct}%` }} /></div>
      <ol className="space-y-1 px-3.5 py-2.5">
        {gh.steps.slice(0, 4).map((s, i) => (
          <li key={s.id} className="flex items-center gap-2 text-[12px]">
            <span className={cn("grid h-4.5 w-4.5 shrink-0 place-items-center rounded-full text-[10px] font-bold", s.done ? "bg-ok text-white" : "bg-ink/[.07] text-ink-2")}>
              {s.done ? <Check className="h-3 w-3" /> : i + 1}
            </span>
            <span className={cn("truncate", s.done ? "text-muted line-through" : "text-ink")}>{s.title}</span>
          </li>
        ))}
        <li className="pt-0.5 text-[11px] text-muted">{done}/{gh.steps.length} · {gh.extracted.amount ? inr(gh.extracted.amount) : ""} {gh.case_id ? `· ${gh.case_id}` : ""}</li>
      </ol>
      <CardLink href="/app/shield/golden-hour" onNavigate={onNavigate} tone="danger">{t("open_emergency")}</CardLink>
    </div>
  );
}

// ---------------------------------------------------------------- summary
function SummaryMini({ s }: { s: Pick<FinanceSummary, "today" | "week" | "month" | "safe_to_spend" | "pending_in"> }) {
  const t = useT(saathiDict);
  const up = s.today.vs_avg_pct >= 0;
  return (
    <div className={shell}>
      <div className="flex items-end justify-between gap-2 px-3.5 pt-3">
        <div>
          <p className="text-[11px] font-semibold text-muted">{t("today")} · {t("earned")}</p>
          <p className="tnum text-[22px] font-extrabold leading-tight text-ink">{inr(s.today.earned)}</p>
        </div>
        <Badge tone={up ? "ok" : "warn"}>{up ? "▲" : "▼"} {Math.abs(Math.round(s.today.vs_avg_pct))}% {t("vs_avg")}</Badge>
      </div>
      <div className="grid grid-cols-3 gap-2 px-3.5 pb-3 pt-2.5">
        <Stat label={`${t("week")}`} value={inr(s.week.earned, { compact: true })} />
        <Stat label={`${t("month")} · ${t("net")}`} value={inr(s.month.net, { compact: true })} tone={s.month.net >= 0 ? "ok" : "danger"} />
        <Stat label={t("safe_to_spend")} value={inr(s.safe_to_spend, { compact: true })} />
      </div>
      {s.pending_in > 0 && (
        <p className="flex items-center gap-1.5 border-t border-line px-3.5 py-2 text-[11.5px] text-ink-2">
          <Clock3 className="h-3.5 w-3.5 text-warn" />{t("pending_in")}: <span className="tnum font-semibold text-ink">{inr(s.pending_in)}</span>
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- confirm (read-back)
function ConfirmMini({ title, lines, yes, no, onAnswer, answered }: { title: string; lines: string[]; yes: string; no: string; onAnswer?: (text: string, display: string) => void; answered?: boolean }) {
  const t = useT(saathiDict);
  return (
    <div className={cn(shell, "border-brand/25")}>
      <Head icon={<FileText className="h-4 w-4" />} title={title} tone="brand" badge={answered ? <Badge tone="neutral"><BadgeCheck className="h-3 w-3" />{t("answered")}</Badge> : undefined} />
      <ul className="space-y-1 px-3.5 pb-1 pt-2.5">
        {lines.map((l, i) => (
          <li key={i} className="flex gap-2 text-[12.5px] text-ink-2"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand/60" aria-hidden />{l}</li>
        ))}
      </ul>
      <div className="flex gap-2 p-3">
        <button type="button" disabled={answered} onClick={() => onAnswer?.("yes", yes)}
          className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[14px] bg-brand-deep text-[13px] font-semibold text-white transition active:scale-[.98] disabled:opacity-45">
          <Check className="h-4 w-4" />{yes}
        </button>
        <button type="button" disabled={answered} onClick={() => onAnswer?.("no", no)}
          className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[14px] border border-line bg-surface text-[13px] font-semibold text-ink transition hover:bg-surface-2 active:scale-[.98] disabled:opacity-45">
          <X className="h-4 w-4" />{no}
        </button>
      </div>
    </div>
  );
}

/** A tiny pre-rendered icon for suggestion chips. */
export function ChipIcon({ kind }: { kind: "failed" | "scam" | "afford" | "today" | "stove" | "insurance" }) {
  const cls = "h-3.5 w-3.5";
  switch (kind) {
    case "failed": return <AlertTriangle className={cn(cls, "text-danger")} />;
    case "scam": return <ShieldAlert className={cn(cls, "text-violet")} />;
    case "afford": return <Wallet className={cn(cls, "text-brand")} />;
    case "today": return <ArrowDownLeft className={cn(cls, "text-ok")} />;
    case "stove": return <PiggyBank className={cn(cls, "text-ok")} />;
    case "insurance": return <Umbrella className={cn(cls, "text-violet")} />;
  }
}

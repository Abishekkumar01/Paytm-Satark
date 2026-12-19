"use client";
// Golden Hour Mode: a live timer from the moment of fraud, the facts pulled from her story, a 5-step guided
// response (each step ticks via the API) and a ready-to-file cybercrime.gov.in report.
import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import {
  ArrowRight, AtSign, Check, ClipboardCopy, Clock, ExternalLink, FileWarning, Hash, IndianRupee, Lock, Pencil, Phone,
  Radio, Sparkles, BadgeCheck, Camera, Scale,
} from "lucide-react";
import type { GoldenHour, GoldenStepId } from "@/lib/types";
import { ApiError, api } from "@/lib/api";
import { cn, fmtDate, inr } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Badge, Button, Card, Progress } from "@/components/ui/primitives";
import { trustDict } from "./dict";
import { clamp01, fmtIst } from "./clock-utils";

const GOLD = "#C8912B";
const WINDOW_COLOR = { golden: GOLD, urgent: "#D9662E", late: "var(--danger)" } as const;
const STEP_ICON: Record<GoldenStepId, React.ElementType> = {
  call_1930: Phone, block: Lock, report_portal: FileWarning, raise_dispute: Scale, preserve_evidence: Camera,
};

function useTick(ms: number) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    try {
      const ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select(); const ok = document.execCommand("copy"); ta.remove(); return ok;
    } catch { return false; }
  }
}

export function GoldenHourView({ gh, onChange }: { gh: GoldenHour; onChange?: (g: GoldenHour) => void }) {
  const t = useT(trustDict);
  const reduce = false as boolean; // motion stays on even when the OS asks to reduce it (the presenter's PC has it off)
  const [local, setLocal] = React.useState(gh);
  const [busy, setBusy] = React.useState<string | null>(null);
  React.useEffect(() => setLocal(gh), [gh]);

  // Elapsed: anchored to the server's elapsed_minutes at started_at, then ticking every second.
  const now = useTick(1000);
  const fraudAt = new Date(local.fraud_at).getTime();
  const elapsedMs = Math.max(0, now - fraudAt);
  const mins = elapsedMs / 60000;
  const win: GoldenHour["window"] = mins <= 120 ? "golden" : mins <= 1440 ? "urgent" : "late";
  const color = WINDOW_COLOR[win];
  const goldenLeftMs = 120 * 60000 - elapsedMs;
  const h = Math.floor(elapsedMs / 3600000), m = Math.floor((elapsedMs % 3600000) / 60000), s = Math.floor((elapsedMs % 60000) / 1000);
  const clock = h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  const ring = win === "golden" ? clamp01(1 - mins / 120) : win === "urgent" ? clamp01(1 - (mins - 120) / 1320) : 0;

  const done = local.steps.filter((x) => x.done).length;
  const total = local.steps.length || 1;

  const toggle = async (id: GoldenStepId, next: boolean) => {
    const prev = local;
    const optimistic = { ...local, steps: local.steps.map((x) => (x.id === id ? { ...x, done: next } : x)) };
    setLocal(optimistic); setBusy(id);
    try {
      const g = await api.goldenStep(local.id, id, next);
      setLocal(g); onChange?.(g);
    } catch (e) {
      setLocal(prev);
      const err = e as ApiError;
      toast.error(err.message || t("err_generic"), { description: err.errorId ? `Error ID: ${err.errorId}` : undefined });
    } finally { setBusy(null); }
  };

  const copyReport = async () => {
    if (await copy(local.report_text)) toast.success(t("gh_copied"), { description: t("gh_copied_sub") });
    else toast.error(t("gh_copy_failed"));
  };

  const x = local.extracted;
  const facts: { icon: React.ElementType; label: string; value?: string | null }[] = [
    { icon: IndianRupee, label: t("gh_f_amount"), value: x.amount != null ? inr(x.amount) : null },
    { icon: Clock, label: t("gh_f_when"), value: x.when ? (isNaN(Date.parse(x.when)) ? x.when : fmtDate(x.when, true)) : fmtDate(local.fraud_at, true) },
    { icon: Radio, label: t("gh_f_channel"), value: x.channel },
    { icon: AtSign, label: t("gh_f_handle"), value: x.scammer_handle },
    { icon: Hash, label: t("gh_f_txn"), value: x.txn_id },
  ];

  return (
    <div className="space-y-4">
      {/* Timer hero */}
      <Card className="overflow-hidden">
        <div className="relative p-5 sm:p-6" style={{ background: `linear-gradient(135deg, color-mix(in srgb, ${color} 13%, transparent), transparent 70%)` }}>
          <div className="flex flex-col items-center gap-5 sm:flex-row">
            <div className="relative h-[168px] w-[168px] shrink-0">
              <svg viewBox="0 0 168 168" className="h-full w-full -rotate-90" aria-hidden>
                <circle cx="84" cy="84" r="74" fill="none" stroke="currentColor" strokeWidth="12" className="text-ink/[.07]" />
                <motion.circle cx="84" cy="84" r="74" fill="none" stroke={color} strokeWidth="12" strokeLinecap="round"
                  initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: Math.max(0.01, ring) }}
                  transition={{ type: "spring", stiffness: 50, damping: 18 }} />
              </svg>
              {win !== "late" && !reduce && (
                <motion.span className="absolute inset-3 rounded-full" aria-hidden
                  animate={{ boxShadow: [`0 0 0 0 color-mix(in srgb, ${color} 30%, transparent)`, "0 0 0 14px transparent"] }}
                  transition={{ duration: 2, repeat: Infinity, ease: "easeOut" }} />
              )}
              <div className="absolute inset-0 grid place-items-center text-center" aria-live="off">
                <div>
                  <p className="text-[10.5px] font-bold uppercase tracking-wider text-muted">{t("gh_elapsed")}</p>
                  <p className="tnum text-[28px] font-extrabold leading-tight text-ink">{clock}</p>
                  <p className="text-[11px] font-semibold" style={{ color }}>{t(("gh_win_" + win) as "gh_win_golden")}</p>
                </div>
              </div>
            </div>
            <div className="min-w-0 flex-1 text-center sm:text-left">
              <Badge tone={win === "golden" ? "warn" : "danger"} dot className="mb-2">{t(("gh_win_" + win) as "gh_win_golden")}</Badge>
              <h2 className="text-[20px] font-extrabold leading-snug tracking-tight text-ink">
                {win === "golden"
                  ? t("gh_left_golden", { d: `${Math.floor(goldenLeftMs / 3600000)}h ${Math.floor((goldenLeftMs % 3600000) / 60000)}m` })
                  : win === "urgent" ? t("gh_title_urgent") : t("gh_title_late")}
              </h2>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">{local.recovery_hint}</p>
              <p className="mt-2 text-[11.5px] text-muted">{t("gh_since", { at: fmtIst(fraudAt, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) })}</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2 sm:justify-start">
                <a href="tel:1930" className="inline-flex h-12 items-center gap-2 rounded-2xl bg-danger px-5 text-[15px] font-bold text-white shadow-[0_8px_20px_-10px_rgba(214,69,69,.8)] transition-transform active:scale-[0.98]">
                  <Phone className="h-4 w-4" aria-hidden />{t("gh_call")}
                </a>
                {local.case_id && (
                  <Link href={`/app/cases/${local.case_id}`} className="inline-flex h-12 items-center gap-2 rounded-2xl border border-line bg-surface px-4 text-[14px] font-semibold text-ink hover:bg-surface-2">
                    {t("gh_case", { id: local.case_id })}<ArrowRight className="h-4 w-4" aria-hidden />
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Facts */}
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">{t("gh_facts")}</p>
          {local.ai_used
            ? <Badge tone="violet"><Sparkles className="h-3 w-3" aria-hidden />{t("ai_assisted")}</Badge>
            : <Badge tone="ok"><BadgeCheck className="h-3 w-3" aria-hidden />{t("rule_based")}</Badge>}
        </div>
        <div className="flex flex-wrap gap-2">
          {facts.map((f) => (
            <span key={f.label} className={cn("inline-flex items-center gap-2 rounded-2xl border border-dashed px-3 py-2 text-[12.5px]",
              f.value ? "border-ink/20 bg-surface-2" : "border-line bg-transparent text-muted")}>
              <f.icon className="h-3.5 w-3.5 text-muted" aria-hidden />
              <span className="text-muted">{f.label}</span>
              <b className={cn("tnum font-semibold", f.value ? "text-ink" : "text-muted")}>{f.value || t("gh_unknown")}</b>
              <Pencil className="h-3 w-3 text-muted/70" aria-hidden />
            </span>
          ))}
        </div>
        {x.story_summary && <p className="mt-3 rounded-2xl bg-ink/[.035] px-3.5 py-2.5 text-[13px] leading-relaxed text-ink-2">“{x.story_summary}”</p>}
      </Card>

      {/* Checklist */}
      <Card className="p-5">
        <div className="mb-1 flex items-center justify-between">
          <p className="text-[15px] font-bold text-ink">{t("gh_steps")}</p>
          <span className="tnum text-[12.5px] font-semibold text-ink-2">{t("gh_progress", { d: done, n: total })}</span>
        </div>
        <Progress value={(done / total) * 100} tone={done === total ? "ok" : "warn"} className="mb-4" />
        <ol className="space-y-2.5">
          {local.steps.map((st, i) => {
            const Icon = STEP_ICON[st.id] || Check;
            return (
              <motion.li key={st.id} layout className={cn("rounded-2xl border p-3.5 transition-colors", st.done ? "border-ok/25 bg-ok/[.05]" : "border-line bg-surface")}>
                <div className="flex items-start gap-3">
                  <button type="button" role="checkbox" aria-checked={st.done} aria-label={st.title} disabled={busy === st.id}
                    onClick={() => toggle(st.id, !st.done)}
                    className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-xl border-2 transition-colors",
                      st.done ? "border-ok bg-ok text-white" : "border-line bg-surface text-muted hover:border-ink/30")}>
                    <AnimatePresence mode="wait" initial={false}>
                      {st.done
                        ? <motion.span key="d" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}><Check className="h-5 w-5" strokeWidth={3} /></motion.span>
                        : <motion.span key="n" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}><Icon className="h-[18px] w-[18px]" /></motion.span>}
                    </AnimatePresence>
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-[14px] font-bold", st.done ? "text-ink-2 line-through decoration-ok/50" : "text-ink")}>
                      <span className="mr-1.5 text-muted">{i + 1}.</span>{st.title}
                    </p>
                    <p className="mt-0.5 text-[12.5px] leading-snug text-ink-2">{st.detail}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {st.id === "call_1930" && (
                        <a href="tel:1930" className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-danger/10 px-3 text-[12.5px] font-semibold text-danger hover:bg-danger/15">
                          <Phone className="h-3.5 w-3.5" aria-hidden />{t("gh_call_short")}
                        </a>
                      )}
                      {st.id === "report_portal" && (
                        <>
                          <a href="https://cybercrime.gov.in" target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand/10 px-3 text-[12.5px] font-semibold text-brand-deep hover:bg-brand/15">
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden />cybercrime.gov.in
                          </a>
                          <Button size="sm" variant="outline" onClick={copyReport}><ClipboardCopy className="h-3.5 w-3.5" aria-hidden />{t("gh_copy")}</Button>
                        </>
                      )}
                      {st.id === "raise_dispute" && local.case_id && (
                        <Link href={`/app/cases/${local.case_id}`} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand/10 px-3 text-[12.5px] font-semibold text-brand-deep hover:bg-brand/15">
                          {t("gh_open_case")}<ArrowRight className="h-3.5 w-3.5" aria-hidden />
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              </motion.li>
            );
          })}
        </ol>
      </Card>

      {/* Report */}
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <p className="text-[15px] font-bold text-ink">{t("gh_report")}</p>
            <p className="text-[12px] text-muted">{t("gh_report_sub")}</p>
          </div>
          <Button size="sm" variant="primary" onClick={copyReport}><ClipboardCopy className="h-3.5 w-3.5" aria-hidden />{t("gh_copy")}</Button>
        </div>
        <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-2xl border border-line bg-surface-2 p-4 font-mono text-[12px] leading-relaxed text-ink-2" tabIndex={0} aria-label={t("gh_report")}>
          {local.report_text}
        </pre>
      </Card>
    </div>
  );
}

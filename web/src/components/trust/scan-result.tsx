"use client";
// Scam X-Ray result: a verdict, the scanned text with every red flag highlighted inline (tap for the reason),
// numbered flag chips, advice, what was / was not checked, and the Trust Receipt.
import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, BadgeCheck, CircleSlash, Info, ShieldAlert, ShieldCheck, Sparkles } from "lucide-react";
import type { ScanFlag, ScanResult } from "@/lib/types";
import { cn } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Badge, Card } from "@/components/ui/primitives";
import { TrustReceiptView } from "@/components/ui/trust-receipt";
import { trustDict } from "./dict";

const SEV_RANK = { low: 1, medium: 2, high: 3 } as const;
const SEV_MARK: Record<ScanFlag["severity"], string> = {
  high: "bg-danger/[.11] decoration-danger/80 text-ink",
  medium: "bg-warn/[.14] decoration-warn text-ink",
  low: "bg-brand/[.08] decoration-brand/60 text-ink",
};
const SEV_DOT: Record<ScanFlag["severity"], string> = { high: "bg-danger", medium: "bg-warn", low: "bg-brand" };

type Seg = { start: number; end: number; flags: number[] };

/** Split `text` into segments where each segment is covered by the same set of flags. */
function segment(text: string, flags: ScanFlag[]): Seg[] {
  const n = text.length;
  const cuts = new Set<number>([0, n]);
  flags.forEach((f) => f.spans.forEach(([a, b]) => { cuts.add(Math.max(0, Math.min(n, a))); cuts.add(Math.max(0, Math.min(n, b))); }));
  const pts = [...cuts].sort((a, b) => a - b);
  const segs: Seg[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const s = pts[i], e = pts[i + 1];
    if (e <= s) continue;
    const covering = flags.map((f, fi) => (f.spans.some(([a, b]) => a <= s && b >= e) ? fi : -1)).filter((x) => x >= 0);
    segs.push({ start: s, end: e, flags: covering });
  }
  return segs;
}

export function ScanResultView({ result, text }: { result: ScanResult; text?: string }) {
  const t = useT(trustDict);
  const uid = React.useId().replace(/:/g, "");
  const [active, setActive] = React.useState<{ flag: number; seg: number } | null>(null);
  const flags = result.flags || [];
  const segs = React.useMemo(() => (text ? segment(text, flags) : []), [text, flags]);
  const firstSegOf = React.useMemo(() => {
    const m = new Map<number, number>();
    segs.forEach((s, si) => s.flags.forEach((f) => { if (!m.has(f)) m.set(f, si); }));
    return m;
  }, [segs]);

  React.useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setActive(null); };
    const onDown = (e: PointerEvent) => { if (!(e.target as HTMLElement)?.closest?.("[data-xray-mark],[data-xray-chip]")) setActive(null); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("pointerdown", onDown); };
  }, [active]);

  const v = result.verdict;
  const hero = {
    danger: { icon: ShieldAlert, cls: "from-danger/[.10] to-danger/[.02] border-danger/20", ic: "bg-danger text-white", label: t("sr_danger") },
    caution: { icon: AlertTriangle, cls: "from-warn/[.12] to-warn/[.02] border-warn/25", ic: "bg-warn text-white", label: t("sr_caution") },
    safe: { icon: ShieldCheck, cls: "from-ok/[.10] to-ok/[.02] border-ok/20", ic: "bg-ok text-white", label: t("sr_safe") },
  }[v];
  const HeroIcon = hero.icon;

  const jumpTo = (fi: number) => {
    const si = firstSegOf.get(fi);
    if (si === undefined) { setActive({ flag: fi, seg: -1 }); return; }
    setActive({ flag: fi, seg: si });
    document.getElementById(`${uid}-seg-${si}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <div className="space-y-4">
      {/* Verdict hero */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 260, damping: 26 }}
        className={cn("rounded-[24px] border bg-gradient-to-br p-5 sm:p-6", hero.cls)} role="status">
        <div className="flex items-start gap-4">
          <motion.span initial={{ scale: 0.5, rotate: -12 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 300, damping: 16, delay: 0.05 }}
            className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-2xl shadow-card", hero.ic)}>
            <HeroIcon className="h-6 w-6" aria-hidden />
          </motion.span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] font-bold uppercase tracking-wider text-ink-2">{hero.label}</span>
              {result.ai_used
                ? <Badge tone="violet"><Sparkles className="h-3 w-3" aria-hidden />{t("ai_assisted")}</Badge>
                : <Badge tone="ok"><BadgeCheck className="h-3 w-3" aria-hidden />{t("rule_based")}</Badge>}
            </div>
            <h3 className="mt-1 text-[19px] font-extrabold leading-snug tracking-tight text-ink">{result.headline}</h3>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-ink-2">
              {result.pattern && <span>{t("sr_pattern")}: <b className="font-semibold text-ink">{result.pattern}</b></span>}
              <span>{t("sr_confidence")}: <b className="font-semibold text-ink">{t(("conf_" + result.confidence) as "conf_low")}</b></span>
              <span>{t("sr_flags_n", { n: flags.length })}</span>
            </div>
          </div>
        </div>
      </motion.div>

      {/* The scanned text, x-rayed */}
      {text && (
        <Card className="p-5">
          <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-muted">{t("sr_xray")}</p>
          <div className="whitespace-pre-wrap break-words text-[15px] leading-[2.05] text-ink-2">
            {segs.map((s, si) => {
              const chunk = text.slice(s.start, s.end);
              if (!s.flags.length) return <span key={si}>{chunk}</span>;
              const top = s.flags.reduce((a, b) => (SEV_RANK[flags[b].severity] > SEV_RANK[flags[a].severity] ? b : a), s.flags[0]);
              const f = flags[top];
              const isFirst = firstSegOf.get(top) === si;
              const open = active?.seg === si;
              return (
                <span key={si} className="relative">
                  <button
                    type="button" id={`${uid}-seg-${si}`}
                    data-xray-mark=""
                    onClick={() => setActive({ flag: top, seg: si })}
                    onMouseEnter={() => setActive({ flag: top, seg: si })}
                    onMouseLeave={() => setActive((a) => (a?.seg === si ? null : a))}
                    onFocus={() => setActive({ flag: top, seg: si })}
                    aria-expanded={open} aria-label={`${chunk} — ${f.label}`}
                    className={cn("inline rounded-[6px] px-0.5 text-left underline decoration-wavy decoration-[1.5px] underline-offset-[5px] transition-colors",
                      SEV_MARK[f.severity], active?.flag === top && "brightness-95")}
                  >
                    {isFirst && <sup className={cn("mr-0.5 inline-grid h-4 min-w-4 place-items-center rounded-full px-1 align-[0.6em] text-[9.5px] font-bold text-white no-underline", SEV_DOT[f.severity])}>{top + 1}</sup>}
                    {chunk}
                  </button>
                  <AnimatePresence>
                    {open && (
                      <motion.span role="tooltip"
                        initial={{ opacity: 0, y: 4, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 4 }}
                        transition={{ duration: 0.14 }}
                        className="absolute left-0 top-full z-30 mt-1 block w-[min(18rem,80vw)] rounded-2xl border border-line bg-surface p-3 text-left text-[12.5px] leading-snug shadow-pop">
                        <span className="flex items-center gap-1.5 font-bold text-ink">
                          <span className={cn("h-2 w-2 rounded-full", SEV_DOT[f.severity])} aria-hidden />{f.label}
                          <span className="ml-auto text-[10.5px] font-semibold uppercase text-muted">{t(("sev_" + f.severity) as "sev_low")}</span>
                        </span>
                        <span className="mt-1 block font-normal text-ink-2">{f.explanation}</span>
                        {s.flags.length > 1 && <span className="mt-1 block text-[11px] text-muted">{t("sr_also", { n: s.flags.length - 1 })}</span>}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </span>
              );
            })}
          </div>
          {flags.length > 0 && <p className="mt-3 flex items-center gap-1.5 text-[11.5px] text-muted"><Info className="h-3.5 w-3.5" aria-hidden />{t("sr_tap_hint")}</p>}
        </Card>
      )}

      {/* Flags */}
      {flags.length > 0 && (
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">{t("sr_red_flags")}</p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {flags.map((f, i) => (
              <motion.li key={f.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * i, type: "spring", stiffness: 260, damping: 26 }}>
                <button type="button" data-xray-chip="" onClick={() => jumpTo(i)}
                  className={cn("flex h-full w-full items-start gap-3 rounded-2xl border bg-surface p-3 text-left transition-colors hover:bg-surface-2",
                    active?.flag === i ? "border-ink/25" : "border-line")}>
                  <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white", SEV_DOT[f.severity])}>{i + 1}</span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-bold text-ink">{f.label}</span>
                    <span className="mt-0.5 block text-[12.5px] leading-snug text-ink-2">{f.explanation}</span>
                  </span>
                </button>
              </motion.li>
            ))}
          </ul>
        </div>
      )}

      {/* Advice */}
      {result.advice.length > 0 && (
        <Card className="p-5">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">{t("sr_advice")}</p>
          <ol className="space-y-2">
            {result.advice.map((a, i) => (
              <li key={i} className="flex gap-3 text-[13.5px] text-ink">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-brand-deep text-[11px] font-bold text-white">{i + 1}</span>
                <span className="pt-0.5">{a}</span>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {/* Checked / not checked */}
      <div className="grid gap-3 sm:grid-cols-2">
        <CheckList title={t("sr_checked")} icon={<BadgeCheck className="h-4 w-4 text-ok" aria-hidden />} items={result.checked} />
        <CheckList title={t("sr_not_checked")} icon={<CircleSlash className="h-4 w-4 text-warn" aria-hidden />} items={result.not_checked} />
      </div>

      {result.receipt && <TrustReceiptView receipt={result.receipt} />}
    </div>
  );
}

function CheckList({ title, icon, items }: { title: string; icon: React.ReactNode; items: string[] }) {
  return (
    <div className="rounded-[20px] border border-line bg-surface-2 p-4">
      <p className="mb-2 flex items-center gap-2 text-[13px] font-bold text-ink">{icon}{title}</p>
      <ul className="space-y-1.5 text-[12.5px] text-ink-2">
        {items.length ? items.map((x, i) => <li key={i} className="flex gap-2"><span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-ink/30" />{x}</li>) : <li className="text-muted">—</li>}
      </ul>
    </div>
  );
}


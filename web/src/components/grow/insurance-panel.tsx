"use client";
// Ask the Policy: product cards priced per day (daily framing for daily earners), then a detail with the clauses as
// an accordion and an Ask box (suggested questions per kind) → /insurance/ask → PolicyAnswerView.
// Prefills from ?product=&q= and auto-asks when q is given.
import * as React from "react";
import { motion, AnimatePresence } from "motion/react";
import { ArrowRight, Check, ChevronDown, HeartPulse, MessageCircleQuestion, Minus, Send, ShieldPlus, Store, Umbrella, Wallet } from "lucide-react";
import { api } from "@/lib/api";
import type { InsuranceProduct, PolicyAnswer } from "@/lib/types";
import { cn, inr } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useApp } from "@/components/providers";
import { Badge, Button, Card, EmptyState, ErrorState, Skeleton } from "@/components/ui/primitives";
import { enText, growDict, type GrowKey } from "./i18n";
import { PolicyAnswerView } from "./policy-answer";
import { errInfo, useLoad } from "./shared";

type Kind = InsuranceProduct["kind"];
const KIND: Record<Kind, { Icon: typeof Store; cls: string; label: GrowKey; qs: GrowKey[] }> = {
  shop: { Icon: Store, cls: "bg-warn/12 text-[#a86e00]", label: "kind_shop", qs: ["q_shop_1", "q_shop_2", "q_shop_3"] },
  health: { Icon: HeartPulse, cls: "bg-danger/10 text-danger", label: "kind_health", qs: ["q_health_1", "q_health_2", "q_health_3"] },
  accident: { Icon: Umbrella, cls: "bg-brand/10 text-[#00739e]", label: "kind_accident", qs: ["q_accident_1", "q_accident_2", "q_accident_3"] },
  income: { Icon: Wallet, cls: "bg-ok/10 text-ok", label: "kind_income", qs: ["q_income_1", "q_income_2", "q_income_3"] },
};
const perDay = (n: number) => inr(n, { decimals: Number.isInteger(n) ? 0 : 2 });

export function InsurancePanel({ initialProduct, initialQuestion }: { initialProduct?: string; initialQuestion?: string }) {
  const t = useT(growDict);
  const { data: products, error, loading, reload } = useLoad(api.insurance);
  const [selId, setSelId] = React.useState<string | null>(initialProduct ?? null);
  const detailRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!products?.length) return;
    if (!selId || !products.some((p) => p.id === selId)) {
      // A deep link may name the product loosely ("shop", "Shop Suraksha"): match by id, kind or name.
      const q = (initialProduct ?? "").toLowerCase();
      const m = q ? products.find((p) => p.id.toLowerCase() === q || p.kind === q || p.name.toLowerCase().includes(q)) : null;
      setSelId((m ?? products[0]).id);
    }
  }, [products, selId, initialProduct]);

  const product = products?.find((p) => p.id === selId) ?? null;

  const select = (id: string) => {
    setSelId(id);
    requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  if (error && !products) return <ErrorState message={error.message || t("load_failed")} errorId={error.errorId} onRetry={reload} />;

  return (
    <div className="space-y-5">
      <header className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-violet/10 text-violet"><ShieldPlus className="h-5 w-5" aria-hidden /></span>
        <div>
          <h2 className="text-[17px] font-bold tracking-tight text-ink">{t("ask_title")}</h2>
          <p className="text-[13px] text-muted">{t("ask_sub")}</p>
        </div>
      </header>

      {loading && !products ? (
        <div className="grid gap-3 md:grid-cols-3"><Skeleton className="h-[280px]" /><Skeleton className="h-[280px]" /><Skeleton className="h-[280px]" /></div>
      ) : !products?.length ? (
        <Card><EmptyState icon={<ShieldPlus className="h-5 w-5" />} title={t("no_products")} /></Card>
      ) : (
        <>
          <p className="-mt-1 text-[12.5px] font-semibold text-ink-2">{t("why_daily")}</p>
          <div className="grid gap-3 md:grid-cols-3">
            {products.map((p, i) => (
              <ProductCard key={p.id} p={p} index={i} selected={p.id === selId} onSelect={() => select(p.id)} />
            ))}
          </div>
        </>
      )}

      <div ref={detailRef} className="scroll-mt-24">
        <AnimatePresence mode="wait">
          {product && (
            <motion.div key={product.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
              transition={{ type: "spring", stiffness: 260, damping: 26 }}>
              <PolicyDetail
                product={product}
                initialQuestion={product.id === selId && initialQuestion && (!initialProduct || matches(product, initialProduct)) ? initialQuestion : undefined}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

const matches = (p: InsuranceProduct, q: string) => {
  const s = q.toLowerCase();
  return p.id.toLowerCase() === s || p.kind === s || p.name.toLowerCase().includes(s);
};

function ProductCard({ p, index, selected, onSelect }: { p: InsuranceProduct; index: number; selected: boolean; onSelect: () => void }) {
  const t = useT(growDict);
  const k = KIND[p.kind] ?? KIND.shop;
  const [ex, setEx] = React.useState(false);
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 260, damping: 26, delay: index * 0.04 }}
      className={cn("flex flex-col rounded-[24px] border bg-surface p-4 shadow-card transition-[box-shadow,border-color]", selected ? "border-violet/40 ring-2 ring-violet/15" : "border-line")}
    >
      <div className="flex items-start justify-between gap-2">
        <span className={cn("grid h-10 w-10 place-items-center rounded-xl", k.cls)}><k.Icon className="h-5 w-5" aria-hidden /></span>
        <div className="flex flex-wrap justify-end gap-1">
          <Badge tone="neutral">{t(k.label)}</Badge>
          <Badge tone="neutral">{t("illustrative_badge")}</Badge>
        </div>
      </div>
      <p className="mt-3 text-[15px] font-bold text-ink">{p.name}</p>
      <p className="text-[12.5px] text-muted">{p.insurer}</p>

      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="tnum text-[30px] font-bold leading-none tracking-tight text-ink">{perDay(p.per_day)}</span>
        <span className="text-[13px] font-semibold text-ink-2">{t("per_day")}</span>
      </div>
      <p className="tnum mt-1 text-[12px] text-muted">{t("per_year", { amt: inr(p.premium_year) })} · {t("cover", { amt: inr(p.cover, { compact: true }) })}</p>

      <ul className="mt-3 space-y-1.5" aria-label={t("highlights")}>
        {p.highlights.slice(0, 4).map((h) => (
          <li key={h} className="flex items-start gap-2 text-[12.5px] text-ink"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok" aria-hidden />{h}</li>
        ))}
      </ul>

      {p.exclusions.length > 0 && (
        <div className="mt-2">
          <button type="button" onClick={() => setEx((x) => !x)} aria-expanded={ex}
            className="flex items-center gap-1 rounded-lg py-1.5 text-[12px] font-semibold text-ink-2 hover:text-ink">
            {ex ? t("hide_exclusions") : t("show_exclusions", { n: p.exclusions.length })}
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", ex && "rotate-180")} aria-hidden />
          </button>
          <AnimatePresence initial={false}>
            {ex && (
              <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                className="space-y-1.5 overflow-hidden" aria-label={t("exclusions")}>
                {p.exclusions.map((h) => (
                  <li key={h} className="flex items-start gap-2 text-[12.5px] text-ink-2"><Minus className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" aria-hidden />{h}</li>
                ))}
              </motion.ul>
            )}
          </AnimatePresence>
        </div>
      )}

      <div className="mt-auto pt-4">
        <Button variant={selected ? "primary" : "outline"} className="w-full" onClick={onSelect} aria-pressed={selected}>
          {selected ? t("viewing") : t("open_policy")}<ArrowRight className="h-4 w-4" aria-hidden />
        </Button>
      </div>
    </motion.div>
  );
}

function PolicyDetail({ product, initialQuestion }: { product: InsuranceProduct; initialQuestion?: string }) {
  const t = useT(growDict);
  const { lang } = useApp();
  const k = KIND[product.kind] ?? KIND.shop;
  const [q, setQ] = React.useState(initialQuestion ?? "");
  const [answers, setAnswers] = React.useState<(PolicyAnswer & { _k: number })[]>([]);
  const seq = React.useRef(0);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<{ message: string; errorId?: string } | null>(null);
  const [openClause, setOpenClause] = React.useState<string | null>(null);
  const asked = React.useRef(false);

  const ask = React.useCallback(async (question: string) => {
    const text = question.trim();
    if (!text || busy) return;
    // A tapped suggestion goes to the server in English so the rule engine always recognises it; the answer is localised via lang.
    const sugg = k.qs.find((key) => t(key) === text);
    setBusy(true);
    setErr(null);
    try {
      const a = await api.askPolicy({ product_id: product.id, question: sugg ? enText(sugg) : text, lang });
      setAnswers((xs) => [{ ...a, question: text, _k: ++seq.current }, ...xs].slice(0, 6));
      setQ("");
      if (a.citations[0]) setOpenClause(a.citations[0].clause_id);
    } catch (e) {
      setErr(errInfo(e));
    } finally {
      setBusy(false);
    }
  }, [busy, k.qs, t, product.id, lang]);

  React.useEffect(() => {
    if (initialQuestion && !asked.current) { asked.current = true; ask(initialQuestion); }
  }, [initialQuestion, ask]);

  const cited = new Set(answers[0]?.citations.map((c) => c.clause_id) ?? []);

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-3 border-b border-line px-5 py-4">
        <span className={cn("grid h-10 w-10 place-items-center rounded-xl", k.cls)}><k.Icon className="h-5 w-5" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold text-ink">{product.name}</p>
          <p className="tnum text-[12.5px] text-muted">{product.insurer} · {perDay(product.per_day)} {t("per_day")} · {t("cover", { amt: inr(product.cover) })}</p>
        </div>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        {/* Ask */}
        <div className="space-y-4 border-b border-line p-5 lg:border-b-0 lg:border-r">
          <form onSubmit={(e) => { e.preventDefault(); ask(q); }} className="flex gap-2">
            <label className="sr-only" htmlFor={`ask-${product.id}`}>{t("ask_label", { name: product.name })}</label>
            <div className="relative min-w-0 flex-1">
              <MessageCircleQuestion className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-muted" aria-hidden />
              <input
                id={`ask-${product.id}`} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ask_ph")} maxLength={240}
                className="h-12 w-full rounded-[14px] border border-line bg-surface pl-10 pr-3 text-[14.5px] text-ink outline-none transition focus:border-violet focus:ring-4 focus:ring-violet/15"
              />
            </div>
            <Button type="submit" size="lg" className="h-12" loading={busy} disabled={!q.trim()} aria-label={t("ask")}>
              <Send className="h-4 w-4" aria-hidden /><span className="hidden sm:inline">{t("ask")}</span>
            </Button>
          </form>

          <div>
            <p className="mb-2 text-[11.5px] font-semibold uppercase tracking-wide text-muted">{t("suggested")}</p>
            <div className="flex flex-wrap gap-2">
              {k.qs.map((key) => (
                <button key={key} type="button" disabled={busy} onClick={() => { setQ(t(key)); ask(t(key)); }}
                  className="rounded-full border border-line bg-surface-2 px-3.5 py-2 text-left text-[12.5px] font-semibold text-ink-2 transition hover:border-violet/40 hover:bg-violet/[.05] hover:text-ink disabled:opacity-50">
                  {t(key)}
                </button>
              ))}
            </div>
          </div>

          {err && <ErrorState message={err.message || t("ask_failed")} errorId={err.errorId} onRetry={() => ask(q)} />}

          <div className="space-y-3" aria-live="polite">
            {busy && (
              <div className="space-y-2 rounded-[22px] border border-line p-4" role="status">
                <p className="text-[12.5px] font-semibold text-violet">{t("thinking")}</p>
                <Skeleton className="h-4 w-3/4" /><Skeleton className="h-4 w-full" /><Skeleton className="h-16 w-full" />
              </div>
            )}
            <AnimatePresence initial={false}>
              {answers.map((a, i) => (
                <motion.div key={a._k} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: i === 0 ? 1 : 0.85, y: 0 }}
                  transition={{ type: "spring", stiffness: 260, damping: 26 }}>
                  <PolicyAnswerView answer={a} />
                </motion.div>
              ))}
            </AnimatePresence>
            {!answers.length && !busy && <p className="rounded-2xl bg-surface-2 px-4 py-3.5 text-[13px] text-ink-2 ring-1 ring-line">{t("answers_empty")}</p>}
          </div>
        </div>

        {/* Clauses */}
        <div className="p-5">
          <p className="text-[14px] font-bold text-ink">{t("clauses")}</p>
          <p className="mb-3 text-[12px] text-muted">{t("clauses_sub")}</p>
          <div className="divide-y divide-line overflow-hidden rounded-2xl ring-1 ring-line">
            {product.clauses.map((c) => {
              const open = openClause === c.id;
              const hot = cited.has(c.id);
              return (
                <div key={c.id} className={cn("bg-surface", hot && "bg-brand/[.04]")}>
                  <button type="button" onClick={() => setOpenClause(open ? null : c.id)} aria-expanded={open} aria-controls={`cl-${product.id}-${c.id}`}
                    className="flex min-h-[48px] w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-ink/[.02]">
                    <span className={cn("tnum shrink-0 rounded-lg px-2 py-1 text-[11px] font-bold", hot ? "bg-brand text-white" : "bg-ink/[.05] text-ink-2")}>{c.id}</span>
                    <span className="min-w-0 flex-1 text-[13px] font-semibold text-ink">{c.title}</span>
                    <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted transition-transform", open && "rotate-180")} aria-hidden />
                  </button>
                  <AnimatePresence initial={false}>
                    {open && (
                      <motion.div id={`cl-${product.id}-${c.id}`} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                        transition={{ type: "spring", stiffness: 260, damping: 30 }} className="overflow-hidden">
                        <p className="px-4 pb-3.5 text-[12.5px] leading-relaxed text-ink-2">{c.text}</p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Card>
  );
}

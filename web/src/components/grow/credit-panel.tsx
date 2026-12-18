"use client";
// EMI Safety Check: pick an illustrative offer, an amount and a tenure → /credit/check → CreditResultView.
// Prefills from ?amount=&tenure= (Meera deep links) and auto-runs the check once offers are loaded.
import * as React from "react";
import { motion, AnimatePresence } from "motion/react";
import { Gauge, Landmark } from "lucide-react";
import { api } from "@/lib/api";
import type { CreditCheck, CreditOffer } from "@/lib/types";
import { cn, inr } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Badge, Button, Card, EmptyState, ErrorState, Skeleton } from "@/components/ui/primitives";
import { growDict } from "./i18n";
import { CreditResultView } from "./credit-result";
import { errInfo, useLoad } from "./shared";

const nearest = (arr: number[], x: number) => arr.reduce((b, v) => (Math.abs(v - x) < Math.abs(b - x) ? v : b), arr[0]);

export function CreditPanel({ initialAmount, initialTenure }: { initialAmount?: number; initialTenure?: number }) {
  const t = useT(growDict);
  const { data: offers, error, loading, reload } = useLoad(api.creditOffers);
  const [offerId, setOfferId] = React.useState<string | null>(null);
  const [amount, setAmount] = React.useState(initialAmount ? String(Math.round(initialAmount)) : "");
  const [tenure, setTenure] = React.useState<number | null>(null);
  const [result, setResult] = React.useState<CreditCheck | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<{ message: string; errorId?: string } | null>(null);
  const [invalid, setInvalid] = React.useState<string | null>(null);
  const autoRan = React.useRef(false);
  const resultRef = React.useRef<HTMLDivElement>(null);

  const offer = offers?.find((o) => o.id === offerId) ?? null;

  // Choose a default offer (the first that fits a prefilled amount) and tenure.
  React.useEffect(() => {
    if (!offers?.length || offerId) return;
    const amt = Number(amount) || 0;
    const fit = offers.find((o) => amt >= o.min_amount && amt <= o.max_amount) ?? offers[0];
    setOfferId(fit.id);
    setTenure(initialTenure ? nearest(fit.tenures, initialTenure) : fit.tenures[Math.min(1, fit.tenures.length - 1)]);
    if (!amount) setAmount(String(Math.round(Math.min(fit.max_amount, Math.max(fit.min_amount, 25000)))));
  }, [offers, offerId, amount, initialTenure]);

  const run = React.useCallback(async (o: CreditOffer, amt: number, ten: number) => {
    if (!amt || amt < o.min_amount || amt > o.max_amount) {
      setInvalid(t("amount_invalid", { min: inr(o.min_amount), max: inr(o.max_amount) }));
      return;
    }
    setInvalid(null);
    setBusy(true);
    setErr(null);
    try {
      const r = await api.creditCheck({ offer_id: o.id, amount: amt, tenure_months: ten });
      setResult(r);
      requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
    } catch (e) {
      setErr(errInfo(e));
    } finally {
      setBusy(false);
    }
  }, [t]);

  // Meera deep link: auto-run once.
  React.useEffect(() => {
    if (autoRan.current || !offer || !tenure || !initialAmount) return;
    autoRan.current = true;
    run(offer, Number(amount), tenure);
  }, [offer, tenure, initialAmount, amount, run]);

  const pickOffer = (o: CreditOffer) => {
    setOfferId(o.id);
    setTenure((cur) => (cur && o.tenures.includes(cur) ? cur : nearest(o.tenures, cur ?? o.tenures[0])));
    setResult(null);
  };

  if (error && !offers) return <ErrorState message={error.message || t("load_failed")} errorId={error.errorId} onRetry={reload} />;

  return (
    <div className="space-y-5">
      <header className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand/10 text-brand-deep"><Gauge className="h-5 w-5" aria-hidden /></span>
        <div>
          <h2 className="text-[17px] font-bold tracking-tight text-ink">{t("emi_title")}</h2>
          <p className="text-[13px] text-muted">{t("emi_sub")}</p>
        </div>
      </header>

      <section aria-label={t("offers")}>
        <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-muted">{t("offers")}</p>
        {loading && !offers ? (
          <div className="grid gap-3 sm:grid-cols-3"><Skeleton className="h-[150px]" /><Skeleton className="h-[150px]" /><Skeleton className="h-[150px]" /></div>
        ) : !offers?.length ? (
          <Card><EmptyState icon={<Landmark className="h-5 w-5" />} title={t("no_offers")} /></Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label={t("pick_offer")}>
            {offers.map((o, i) => {
              const on = o.id === offerId;
              return (
                <motion.button
                  key={o.id} type="button" role="radio" aria-checked={on} onClick={() => pickOffer(o)}
                  initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 260, damping: 26, delay: i * 0.04 }}
                  className={cn(
                    "flex h-full flex-col rounded-[22px] border bg-surface p-4 text-left shadow-card transition-[box-shadow,border-color] hover:shadow-pop",
                    on ? "border-brand/50 ring-2 ring-brand/20" : "border-line",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-deep/[.07] text-brand-deep"><Landmark className="h-4.5 w-4.5" aria-hidden /></span>
                    <Badge tone="neutral">{t("illustrative_badge")}</Badge>
                  </div>
                  <p className="mt-3 text-[14px] font-bold text-ink">{o.lender}</p>
                  <p className="text-[12.5px] text-ink-2">{o.product}</p>
                  <div className="mt-3 flex items-end gap-4">
                    <div>
                      <p className="text-[10.5px] font-semibold uppercase tracking-wide text-muted">{t("apr")}</p>
                      <p className="tnum text-[20px] font-bold leading-tight text-ink">{o.apr_pct}%</p>
                    </div>
                    <div>
                      <p className="text-[10.5px] font-semibold uppercase tracking-wide text-muted">{t("fee")}</p>
                      <p className="tnum text-[14px] font-bold text-ink-2">{o.processing_fee_pct}%</p>
                    </div>
                  </div>
                  <p className="tnum mt-2 text-[12px] font-medium text-ink-2">{t("range_amt", { min: inr(o.min_amount, { compact: true }), max: inr(o.max_amount, { compact: true }) })}</p>
                  <p className="mt-2 text-[10.5px] leading-snug text-muted">{o.disclosure}</p>
                </motion.button>
              );
            })}
          </div>
        )}
      </section>

      {offer && (
        <Card className="p-5">
          <form
            className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end"
            onSubmit={(e) => { e.preventDefault(); if (tenure) run(offer, Number(amount), tenure); }}
          >
            <label className="block">
              <span className="text-[13px] font-semibold text-ink">{t("amount")}</span>
              <div className="relative mt-1.5">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[16px] font-semibold text-muted">₹</span>
                <input
                  value={amount ? Number(amount).toLocaleString("en-IN") : ""} inputMode="numeric"
                  onChange={(e) => { setAmount(e.target.value.replace(/[^\d]/g, "").slice(0, 8)); setInvalid(null); }}
                  aria-invalid={!!invalid} aria-describedby="amt-hint"
                  className="tnum h-12 w-full rounded-[14px] border border-line bg-surface pl-9 pr-4 text-[17px] font-bold text-ink outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15"
                />
              </div>
              <span id="amt-hint" className={cn("mt-1 block text-[12px]", invalid ? "font-semibold text-danger" : "text-muted")}>
                {invalid ?? t("amount_hint", { min: inr(offer.min_amount), max: inr(offer.max_amount) })}
              </span>
            </label>
            <fieldset className="min-w-0">
              <legend className="text-[13px] font-semibold text-ink">{t("tenure")}</legend>
              <div className="mt-1.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("tenure")}>
                {offer.tenures.map((m) => (
                  <button
                    key={m} type="button" role="radio" aria-checked={tenure === m} aria-label={t("months", { n: m })} onClick={() => setTenure(m)}
                    className={cn(
                      "tnum h-11 min-w-[60px] rounded-[14px] px-3 text-[13px] font-semibold transition",
                      tenure === m ? "bg-brand-deep text-white shadow-card" : "bg-ink/[.05] text-ink-2 hover:bg-ink/[.08]",
                    )}
                  >{t("months_short", { n: m })}</button>
                ))}
              </div>
              <span className="mt-1 block text-[12px] text-transparent" aria-hidden>.</span>
            </fieldset>
            <div className="md:pb-[22px]">
              <Button type="submit" size="lg" className="h-12 w-full md:w-auto" loading={busy}>{t("check")}</Button>
            </div>
          </form>
        </Card>
      )}

      <div ref={resultRef} className="scroll-mt-24">
        {err && <ErrorState message={err.message || t("check_failed")} errorId={err.errorId} onRetry={() => offer && tenure && run(offer, Number(amount), tenure)} />}
        <AnimatePresence mode="wait">
          {busy && !result ? (
            <motion.div key="sk" exit={{ opacity: 0 }} className="space-y-3"><Skeleton className="h-[200px]" /><Skeleton className="h-16" /><Skeleton className="h-[120px]" /></motion.div>
          ) : result ? (
            <motion.div
              key={`${result.offer_id}-${result.amount}-${result.tenure_months}`}
              initial={{ opacity: 0, y: 12 }} animate={{ opacity: busy ? 0.6 : 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
              transition={{ type: "spring", stiffness: 260, damping: 26 }}
            >
              <CreditResultView
                result={result}
                onTry={(a) => { setAmount(String(Math.round(a))); if (offer) run(offer, Math.round(a), result.tenure_months); }}
              />
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}

"use client";
import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { ArrowRight, ClipboardPaste, Eraser, ScanLine, ShieldCheck, Siren } from "lucide-react";
import type { ScanResult } from "@/lib/types";
import { ApiError, api } from "@/lib/api";
import { cn } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Button, Card, ErrorState, Segmented, Skeleton } from "@/components/ui/primitives";
import { ScanResultView } from "@/components/trust/scan-result";
import { SafetyBasics, TrustedCircle } from "@/components/trust/safety-basics";
import { trustDict } from "@/components/trust/dict";

type Kind = "sms" | "upi_request" | "link" | "call_script";
type Sample = { id: string; label: string; kind: string; text: string };

const FALLBACK_SAMPLES: Sample[] = [
  { id: "s1", label: "KYC expiry SMS", kind: "sms", text: "Dear Customer, your Paytm KYC has EXPIRED today. Your wallet will be BLOCKED in 24 hours. Update now at http://paytm-kyc-verify.in/upd or call 9876543210. Share the OTP to our executive to complete." },
  { id: "s2", label: "Refund collect request", kind: "upi_request", text: "PAYTM-KYC-HELPDESK is requesting ₹4,999. Note: Enter UPI PIN to receive refund. Approve within 10 minutes or refund will be cancelled." },
  { id: "s3", label: "Electricity cut-off call", kind: "call_script", text: "Hello madam, I am calling from BESCOM electricity office. Your bill is pending and your power will be disconnected tonight at 9:30 pm. Please install AnyDesk app and I will help you pay quickly." },
  { id: "s4", label: "Genuine supplier SMS", kind: "sms", text: "Rs.2,000.00 credited to your a/c XX4512 by UPI from SRI BALAJI PROVISIONS on 18-12-26. UPI Ref 435612789012. -Your Bank" },
];

export default function ShieldPage() {
  return (
    <React.Suspense fallback={<div className="mx-auto max-w-3xl space-y-4 px-4 py-6"><Skeleton className="h-10 w-48" /><Skeleton className="h-64 rounded-[24px]" /></div>}>
      <ShieldInner />
    </React.Suspense>
  );
}

function ShieldInner() {
  const t = useT(trustDict);
  const reduce = false as boolean; // motion stays on even when the OS asks to reduce it (the presenter's PC has it off)
  const sp = useSearchParams();
  const [text, setText] = React.useState("");
  const [kind, setKind] = React.useState<Kind>("sms");
  const [samples, setSamples] = React.useState<Sample[] | null>(null);
  const [scanning, setScanning] = React.useState(false);
  const [result, setResult] = React.useState<{ r: ScanResult; text: string } | null>(null);
  const [err, setErr] = React.useState<ApiError | null>(null);
  const resultRef = React.useRef<HTMLDivElement>(null);
  const autoRan = React.useRef(false);

  React.useEffect(() => {
    api.scanSamples().then((s) => setSamples(s?.length ? s : FALLBACK_SAMPLES)).catch(() => setSamples(FALLBACK_SAMPLES));
  }, []);

  const scan = React.useCallback(async (input?: string, k?: Kind) => {
    const body = (input ?? text).trim();
    if (!body) { toast(t("xr_empty")); return; }
    setScanning(true); setErr(null);
    try {
      const [r] = await Promise.all([api.scan({ text: body, kind: k ?? kind }), new Promise((res) => setTimeout(res, 650))]);
      setResult({ r, text: body });
      setTimeout(() => resultRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }), 80);
    } catch (e) {
      const er = e as ApiError; setErr(er);
      toast.error(er.message || t("err_generic"), { description: er.errorId ? `Error ID: ${er.errorId}` : undefined });
    } finally { setScanning(false); }
  }, [text, kind, reduce, t]);

  // Deep link: /app/shield?text=...&kind=...
  React.useEffect(() => {
    const q = sp.get("text");
    const k = sp.get("kind") as Kind | null;
    if (q && !autoRan.current) {
      autoRan.current = true;
      setText(q);
      if (k && ["sms", "upi_request", "link", "call_script"].includes(k)) setKind(k);
      scan(q, k && ["sms", "upi_request", "link", "call_script"].includes(k) ? k : undefined);
    }
  }, [sp, scan]);

  const paste = async () => {
    try { const s = await navigator.clipboard.readText(); if (s) { setText(s); setResult(null); } }
    catch { toast(t("xr_paste_denied")); }
  };
  const pickSample = (s: Sample) => {
    setText(s.text); setResult(null);
    const k = (["sms", "upi_request", "link", "call_script"].includes(s.kind) ? s.kind : "sms") as Kind;
    setKind(k);
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-5 sm:px-6 sm:py-8">
      <header>
        <p className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wider text-brand-deep"><ShieldCheck className="h-4 w-4" aria-hidden />{t("xr_kicker")}</p>
        <h1 className="mt-1 text-[26px] font-extrabold tracking-tight text-ink sm:text-[30px]">{t("xr_title")}</h1>
        <p className="mt-1 max-w-xl text-[14px] text-ink-2">{t("xr_sub")}</p>
      </header>

      {/* Golden hour CTA */}
      <Link href="/app/shield/golden-hour" data-saathi-target="golden-hour-button"
        className="group block rounded-[24px] focus-visible:outline-offset-4">
        <div className="relative overflow-hidden rounded-[24px] border border-[#C8912B]/30 bg-gradient-to-br from-[#C8912B]/[.14] via-danger/[.05] to-transparent p-5 shadow-card transition-shadow group-hover:shadow-pop">
          <div className="flex items-center gap-4">
            <span className="relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-danger text-white">
              {!reduce && <motion.span className="absolute inset-0 rounded-2xl bg-danger/40" animate={{ scale: [1, 1.35], opacity: [0.6, 0] }} transition={{ duration: 1.8, repeat: Infinity }} aria-hidden />}
              <Siren className="relative h-6 w-6" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[16px] font-extrabold leading-snug text-ink">{t("gh_cta_title")}</p>
              <p className="mt-0.5 text-[13px] text-ink-2">{t("gh_cta_sub")}</p>
            </div>
            <ArrowRight className="h-5 w-5 shrink-0 text-ink-2 transition-transform group-hover:translate-x-1" aria-hidden />
          </div>
        </div>
      </Link>

      {/* Scanner */}
      <Card className="p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <Segmented<Kind> value={kind} onChange={setKind} className="max-w-full overflow-x-auto scrollbar-none"
            options={[{ value: "sms", label: t("k_sms") }, { value: "upi_request", label: t("k_upi") }, { value: "link", label: t("k_link") }, { value: "call_script", label: t("k_call") }]} />
          <div className="flex gap-1.5">
            <Button size="sm" variant="ghost" onClick={paste} aria-label={t("xr_paste")}><ClipboardPaste className="h-4 w-4" aria-hidden /><span className="hidden sm:inline">{t("xr_paste")}</span></Button>
            {text && <Button size="sm" variant="ghost" onClick={() => { setText(""); setResult(null); }} aria-label={t("xr_clear")}><Eraser className="h-4 w-4" aria-hidden /></Button>}
          </div>
        </div>

        <div className="relative overflow-hidden rounded-[18px]">
          <label htmlFor="scan-input" className="sr-only">{t("xr_label")}</label>
          <textarea id="scan-input" data-saathi-target="scan-input" value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) scan(); }}
            placeholder={t("xr_placeholder")} rows={6} readOnly={scanning}
            className="block min-h-[150px] w-full resize-y rounded-[18px] border border-line bg-surface-2 px-4 py-3.5 text-[15px] leading-relaxed text-ink placeholder:text-muted focus:border-brand/50 focus:bg-surface focus:outline-none" />
          <AnimatePresence>
            {scanning && (
              <motion.div className="pointer-events-none absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} aria-hidden>
                <div className="absolute inset-0 bg-brand-deep/[.03]" />
                <motion.div className="absolute inset-x-0 h-16 bg-gradient-to-b from-transparent via-brand/15 to-transparent"
                  initial={{ top: "-20%" }} animate={{ top: ["-20%", "100%"] }} transition={{ duration: 0.9, repeat: Infinity, ease: "easeInOut" }}>
                  <div className="absolute inset-x-0 top-1/2 h-[2px] bg-brand/70" />
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="mt-3">
          <p className="mb-2 text-[11.5px] font-semibold text-muted">{t("xr_try")}</p>
          <div className="flex flex-wrap gap-2">
            {samples === null
              ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-9 w-32 rounded-full" />)
              : samples.slice(0, 4).map((s) => (
                <button key={s.id} type="button" onClick={() => pickSample(s)}
                  className={cn("min-h-9 rounded-full border px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors",
                    text === s.text ? "border-brand-deep bg-brand-deep text-white" : "border-line bg-surface text-ink-2 hover:bg-surface-2")}>
                  {s.label}
                </button>
              ))}
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="hidden text-[11.5px] text-muted sm:block">{t("xr_privacy")}</p>
          <Button variant="primary" size="lg" onClick={() => scan()} loading={scanning} disabled={!text.trim()} className="w-full sm:w-auto">
            {!scanning && <ScanLine className="h-4 w-4" aria-hidden />}{scanning ? t("xr_scanning") : t("xr_scan")}
          </Button>
        </div>
      </Card>

      <div ref={resultRef} className="scroll-mt-6" aria-live="polite">
        <AnimatePresence mode="wait">
          {scanning && !result ? (
            <motion.div key="sk" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3">
              <Skeleton className="h-28 rounded-[24px]" /><Skeleton className="h-40 rounded-[24px]" />
            </motion.div>
          ) : result ? (
            <motion.div key={result.r.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: scanning ? 0.5 : 1, y: 0 }} exit={{ opacity: 0 }}
              transition={{ type: "spring", stiffness: 260, damping: 26 }}>
              <ScanResultView result={result.r} text={result.text} />
            </motion.div>
          ) : err ? (
            <ErrorState key="err" message={err.message} errorId={err.errorId} onRetry={() => scan()} />
          ) : null}
        </AnimatePresence>
      </div>

      <SafetyBasics />
      <TrustedCircle />
      <p className="pt-2 text-center text-[11px] text-muted">{t("footer")}</p>
    </div>
  );
}

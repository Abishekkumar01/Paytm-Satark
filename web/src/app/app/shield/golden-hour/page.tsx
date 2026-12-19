"use client";
import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { ArrowLeft, HeartHandshake, Phone, RotateCcw, Wind } from "lucide-react";
import type { GoldenHour } from "@/lib/types";
import { ApiError, api } from "@/lib/api";
import { useApp } from "@/components/providers";
import { useT } from "@/lib/i18n";
import { Button, Card, ErrorState, Skeleton } from "@/components/ui/primitives";
import { GoldenHourView } from "@/components/trust/golden-hour-view";
import { trustDict } from "@/components/trust/dict";

const STORE = "sajag.goldenHour";
const EXAMPLES = [
  "Someone called saying KYC expired, I shared OTP and ₹8,500 went at 11:20 to fraud@ybl",
  "मुझे बिजली विभाग से कॉल आया, AnyDesk डाउनलोड करवाया और ₹12,000 कट गए",
  "ಒಬ್ಬರು ರಿಫಂಡ್ ಕೊಡ್ತೀನಿ ಅಂತ ಹೇಳಿ ಕಲೆಕ್ಟ್ ರಿಕ್ವೆಸ್ಟ್ ಕಳಿಸಿದರು, ನಾನು PIN ಹಾಕಿದೆ, ₹4,999 ಹೋಯಿತು",
];

/** Today's (or yesterday's, if in the future) local time "HH:MM" as ISO. */
function timeToIso(hhmm: string): string | undefined {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return undefined;
  const d = new Date(); d.setHours(+m[1], +m[2], 0, 0);
  if (d.getTime() > Date.now()) d.setDate(d.getDate() - 1);
  return d.toISOString();
}

export default function GoldenHourPage() {
  return (
    <React.Suspense fallback={<div className="mx-auto max-w-3xl space-y-4 px-4 py-6"><Skeleton className="h-10 w-48" /><Skeleton className="h-72 rounded-[24px]" /></div>}>
      <GoldenInner />
    </React.Suspense>
  );
}

function GoldenInner() {
  const t = useT(trustDict);
  const reduce = false as boolean; // motion stays on even when the OS asks to reduce it (the presenter's PC has it off)
  const sp = useSearchParams();
  const { bump } = useApp();
  const [gh, setGh] = React.useState<GoldenHour | null>(null);
  const [restored, setRestored] = React.useState(false);
  const [story, setStory] = React.useState("");
  const [when, setWhen] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<ApiError | null>(null);

  React.useEffect(() => {
    try { const s = sessionStorage.getItem(STORE); if (s) setGh(JSON.parse(s)); } catch { /* ignore */ }
    const n = sp.get("narrative") || sp.get("text");
    if (n) setStory(n);
    setRestored(true);
  }, [sp]);

  const save = (g: GoldenHour | null) => {
    setGh(g);
    try { if (g) sessionStorage.setItem(STORE, JSON.stringify(g)); else sessionStorage.removeItem(STORE); } catch { /* ignore */ }
  };

  const start = async () => {
    if (!story.trim()) { toast(t("gh_need_story")); return; }
    setBusy(true); setErr(null);
    try {
      const g = await api.goldenHour({ narrative: story.trim(), fraud_at: when ? timeToIso(when) : undefined, txn_id: sp.get("txn") || undefined });
      save(g); bump();
      window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    } catch (e) {
      const er = e as ApiError; setErr(er);
      toast.error(er.message || t("err_generic"), { description: er.errorId ? `Error ID: ${er.errorId}` : undefined });
    } finally { setBusy(false); }
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-5 sm:px-6 sm:py-8">
      <div className="flex items-center justify-between gap-2">
        <Link href="/app/shield" className="inline-flex min-h-9 items-center gap-1.5 text-[13px] font-semibold text-ink-2 hover:text-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden />{t("gh_back")}
        </Link>
        {gh && (
          <Button size="sm" variant="ghost" onClick={() => { save(null); setStory(""); setWhen(""); }}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />{t("gh_new")}
          </Button>
        )}
      </div>

      {!restored ? (
        <Skeleton className="h-72 rounded-[24px]" />
      ) : (
        <AnimatePresence mode="wait">
          {gh ? (
            <motion.div key="view" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 260, damping: 26 }}>
              <GoldenHourView gh={gh} onChange={(g) => { save(g); bump(); }} />
            </motion.div>
          ) : (
            <motion.div key="intro" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="space-y-5">
              <div className="text-center">
                <div className="relative mx-auto mb-4 grid h-20 w-20 place-items-center">
                  {!reduce && (
                    <motion.span className="absolute inset-0 rounded-full bg-[#C8912B]/15" aria-hidden
                      animate={{ scale: [0.85, 1.15, 0.85] }} transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }} />
                  )}
                  <span className="relative grid h-14 w-14 place-items-center rounded-full bg-[#C8912B] text-white"><Wind className="h-6 w-6" aria-hidden /></span>
                </div>
                <h1 className="text-[26px] font-extrabold tracking-tight text-ink sm:text-[30px]">{t("gh_breathe")}</h1>
                <p className="mx-auto mt-1.5 max-w-md text-[14px] text-ink-2">{t("gh_breathe_sub")}</p>
              </div>

              <a href="tel:1930" className="flex items-center justify-center gap-2 rounded-2xl bg-danger px-5 py-3.5 text-[15px] font-bold text-white shadow-[0_8px_20px_-10px_rgba(214,69,69,.8)]">
                <Phone className="h-4 w-4" aria-hidden />{t("gh_call_now")}
              </a>

              <Card className="p-4 sm:p-5">
                <label htmlFor="gh-story" className="mb-2 block text-[15px] font-bold text-ink">{t("gh_tell")}</label>
                <textarea id="gh-story" value={story} onChange={(e) => setStory(e.target.value)} rows={5}
                  placeholder={t("gh_tell_ph")}
                  className="block min-h-[140px] w-full resize-y rounded-[18px] border border-line bg-surface-2 px-4 py-3.5 text-[15px] leading-relaxed text-ink placeholder:text-muted focus:border-[#C8912B]/60 focus:bg-surface focus:outline-none" />
                <p className="mb-2 mt-3 text-[11.5px] font-semibold text-muted">{t("gh_examples")}</p>
                <div className="flex flex-col gap-2">
                  {EXAMPLES.map((ex) => (
                    <button key={ex} type="button" onClick={() => setStory(ex)}
                      className="rounded-2xl border border-line bg-surface px-3.5 py-2.5 text-left text-[12.5px] leading-snug text-ink-2 transition-colors hover:bg-surface-2">
                      “{ex}”
                    </button>
                  ))}
                </div>
                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                  <div className="sm:w-48">
                    <label htmlFor="gh-when" className="mb-1 block text-[12px] font-semibold text-ink-2">{t("gh_when")}</label>
                    <input id="gh-when" type="time" value={when} onChange={(e) => setWhen(e.target.value)}
                      className="h-11 w-full rounded-[14px] border border-line bg-surface-2 px-3 text-[14px] text-ink focus:border-[#C8912B]/60 focus:outline-none" />
                  </div>
                  <Button size="lg" variant="primary" className="w-full sm:ml-auto sm:w-auto" loading={busy} onClick={start} disabled={!story.trim()}>
                    <HeartHandshake className="h-4 w-4" aria-hidden />{t("gh_start")}
                  </Button>
                </div>
              </Card>
              {err && <ErrorState message={err.message} errorId={err.errorId} onRetry={start} />}
              <p className="text-center text-[11.5px] text-muted">{t("gh_privacy")}</p>
            </motion.div>
          )}
        </AnimatePresence>
      )}
      <p className="pt-2 text-center text-[11px] text-muted">{t("footer")}</p>
    </div>
  );
}

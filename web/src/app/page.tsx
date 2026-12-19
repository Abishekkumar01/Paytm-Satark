"use client";
// Landing + 3-step onboarding: language → meet Rekha → consent → /app.
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Check, Clock3, Headset, MapPin, Mic, Scale, Siren, Store, TrendingUp, Wallet } from "lucide-react";
import { useApp } from "@/components/providers";
import { Logo, LogoMark } from "@/components/brand/logo";
import { Button, Card } from "@/components/ui/primitives";
import { LANGS, useT } from "@/lib/i18n";
import { cn } from "@/lib/format";
import { landingDict } from "@/components/home/landing-i18n";

const spring = { type: "spring" as const, stiffness: 260, damping: 26 };
const fadeUp = (i: number) => ({ initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { ...spring, delay: 0.06 + i * 0.05 } });
const SAMPLE: Record<string, string> = { en: "Aware. Assured. Always.", hi: "सतर्क होकर पे करें।", kn: "ಎಚ್ಚರದಿಂದ ಪಾವತಿಸಿ." };

export default function Landing() {
  const t = useT(landingDict);
  const { lang, setLang } = useApp();
  const router = useRouter();
  const [step, setStep] = React.useState(0);
  // the picker shows the three languages, but the app runs in English for now: picking one only highlights it
  const [picked, setPicked] = React.useState<string>("en");
  React.useEffect(() => { if (lang !== "en") setLang("en"); }, [lang, setLang]);
  const [dir, setDir] = React.useState(1);
  const [consent, setConsent] = React.useState({ data: false, mic: true, privacy: false });
  const go = (n: number) => { setDir(n > step ? 1 : -1); setStep(n); };
  const canEnter = consent.data && consent.privacy;

  const enter = async () => {
    try { localStorage.setItem("sajag.onboarded", JSON.stringify({ at: new Date().toISOString(), mic: consent.mic })); } catch { /* private mode */ }
    if (consent.mic && navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ audio: true }).then((s) => s.getTracks().forEach((tr) => tr.stop())).catch(() => undefined);
    }
    if (lang !== "en") setLang("en");
    router.push("/app");
  };

  const pillars = [
    { icon: Scale, title: t("p1t"), body: t("p1d"), tone: "text-brand bg-brand/10" },
    { icon: Mic, title: t("p2t"), body: t("p2d"), tone: "text-violet bg-violet/10" },
    { icon: Wallet, title: t("p3t"), body: t("p3d"), tone: "text-ok bg-ok/10" },
  ];

  return (
    <div className="relative min-h-dvh overflow-hidden bg-bg">
      <div className="paper pointer-events-none absolute inset-0 opacity-70" aria-hidden />
      <div className="pointer-events-none absolute -right-40 -top-40 h-[520px] w-[520px] rounded-full bg-brand/[.07] blur-3xl" aria-hidden />
      <div className="pointer-events-none absolute -bottom-48 -left-40 h-[460px] w-[460px] rounded-full bg-brand-deep/[.06] blur-3xl" aria-hidden />

      <div className="relative mx-auto flex min-h-dvh max-w-[1200px] flex-col px-5 pb-6 pt-[max(20px,env(safe-area-inset-top))] sm:px-8">
        <header className="flex items-center justify-between py-2">
          <Logo size="md" />
          <Link href="/console" className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-ink-2 hover:bg-ink/5">
            <Headset className="h-4 w-4" aria-hidden />{t("console")}<ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </header>

        <div className="grid flex-1 items-center gap-10 py-8 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:py-12">
          {/* hero */}
          <section>
            <motion.p {...fadeUp(0)} className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[12px] font-semibold text-ink-2 shadow-card">
              <span className="h-1.5 w-1.5 rounded-full bg-ok" aria-hidden />{t("eyebrow")}
            </motion.p>
            <motion.h1 {...fadeUp(1)} className="mt-5 text-[44px] font-extrabold leading-[1.02] tracking-[-0.04em] text-brand-deep sm:text-[60px] lg:text-[68px]">
              {t("h1a")}<br /><span className="text-brand">{t("h1b")}</span>
            </motion.h1>
            <motion.p {...fadeUp(2)} className="mt-5 max-w-[540px] text-[16px] leading-relaxed text-ink-2 sm:text-[17px]">{t("value")}</motion.p>

            <div className="mt-8 grid gap-3 sm:grid-cols-3">
              {pillars.map((p, i) => (
                <motion.div key={p.title} {...fadeUp(3 + i)}>
                  <Card className="h-full p-4">
                    <div className={cn("mb-3 grid h-10 w-10 place-items-center rounded-2xl", p.tone)}><p.icon className="h-5 w-5" aria-hidden /></div>
                    <p className="text-[14.5px] font-bold tracking-tight text-ink">{p.title}</p>
                    <p className="mt-1 text-[12.5px] leading-snug text-muted">{p.body}</p>
                  </Card>
                </motion.div>
              ))}
            </div>

            <motion.dl {...fadeUp(6)} className="mt-8 hidden grid-cols-3 gap-4 border-t border-line pt-6 sm:grid">
              {[["stat1", "stat1d", Clock3], ["stat2", "stat2d", TrendingUp], ["stat3", "stat3d", Siren]].map(([k, d, Icon]) => {
                const I = Icon as typeof Clock3;
                return (
                  <div key={k as string}>
                    <dt className="flex items-center gap-1.5 text-[20px] font-extrabold tracking-tight text-brand-deep tnum"><I className="h-4 w-4 text-brand" aria-hidden />{t(k as "stat1")}</dt>
                    <dd className="mt-1 text-[12px] leading-snug text-muted">{t(d as "stat1d")}</dd>
                  </div>
                );
              })}
            </motion.dl>
          </section>

          {/* onboarding */}
          <motion.section {...fadeUp(2)} aria-label="Onboarding">
            <Card className="relative overflow-hidden p-5 shadow-pop sm:p-7">
              <div className="mb-5 flex items-center justify-between">
                <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">{t("step")} {step + 1} {t("of")} 3</p>
                <div className="flex gap-1.5" aria-hidden>
                  {[0, 1, 2].map((i) => (
                    <motion.span key={i} className="h-1.5 rounded-full" animate={{ width: i === step ? 28 : 8, backgroundColor: i <= step ? "#00A3E0" : "#E7E5DE" }} transition={spring} />
                  ))}
                </div>
              </div>

              <div className="relative min-h-[392px]">
                <AnimatePresence mode="wait" custom={dir} initial={false}>
                  <motion.div key={step} custom={dir}
                    initial={{ opacity: 0, x: dir * 28 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * -28 }}
                    transition={spring}>
                    {step === 0 && (
                      <div>
                        <h2 className="text-[22px] font-extrabold tracking-tight text-ink">{t("s1t")}</h2>
                        <p className="mt-1 text-[14px] text-muted">{t("s1d")}</p>
                        <div className="mt-5 grid gap-3" role="radiogroup" aria-label={t("s1t")}>
                          {LANGS.map((l) => {
                            const on = picked === l.code;
                            return (
                              <button key={l.code} role="radio" aria-checked={on} onClick={() => setPicked(l.code)}
                                className={cn("group flex min-h-[84px] items-center justify-between rounded-[20px] border-2 px-5 text-left transition-all",
                                  on ? "border-brand bg-brand/[.06]" : "border-line bg-surface hover:border-ink/15")}>
                                <span>
                                  <span className="block text-[24px] font-bold leading-tight text-ink">{l.native}</span>
                                  <span className="mt-0.5 block text-[12.5px] text-muted">{l.code === "en" ? l.label : `${l.label} · ${SAMPLE[l.code]}`}</span>
                                </span>
                                <span className={cn("grid h-7 w-7 place-items-center rounded-full border-2 transition-colors", on ? "border-brand bg-brand text-white" : "border-line")}>
                                  {on && <Check className="h-4 w-4" strokeWidth={3} aria-hidden />}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {step === 1 && (
                      <div>
                        <h2 className="text-[22px] font-extrabold tracking-tight text-ink">{t("s2t")}</h2>
                        <p className="mt-1 text-[14px] text-muted">{t("s2d")}</p>
                        <div className="mt-5 overflow-hidden rounded-[22px] bg-brand-deep text-white">
                          <div className="relative p-5">
                            <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-brand/30 blur-2xl" aria-hidden />
                            <div className="relative flex items-center gap-4">
                              <div className="grid h-16 w-16 place-items-center rounded-[20px] bg-white/10 text-[22px] font-extrabold ring-1 ring-white/20">RS</div>
                              <div>
                                <p className="text-[19px] font-bold leading-tight">{t("persona")}</p>
                                <p className="mt-1 flex items-center gap-1.5 text-[13px] text-white/75"><Store className="h-3.5 w-3.5" aria-hidden />{t("biz")}</p>
                                <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-white/75"><MapPin className="h-3.5 w-3.5" aria-hidden />{t("place")}</p>
                              </div>
                            </div>
                            <p className="relative mt-4 text-[13px] text-white/80">{t("langs")}</p>
                          </div>
                          <div className="grid grid-cols-2 divide-x divide-white/10 border-t border-white/10 bg-white/[.04]">
                            <div className="p-4"><p className="text-[11px] font-semibold uppercase tracking-wider text-white/55">{t("income")}</p><p className="mt-1 text-[13.5px] font-semibold leading-snug">{t("incomeV")}</p></div>
                            <div className="p-4"><p className="text-[11px] font-semibold uppercase tracking-wider text-white/55">{t("pain")}</p><p className="mt-1 text-[13.5px] font-semibold leading-snug text-[#ffb4b4]">{t("painV")}</p></div>
                          </div>
                        </div>
                        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-line bg-surface-2 p-3">
                          <LogoMark size={30} />
                          <p className="text-[13px] leading-snug text-ink-2">{t("p1d")}</p>
                        </div>
                      </div>
                    )}

                    {step === 2 && (
                      <div>
                        <h2 className="text-[22px] font-extrabold tracking-tight text-ink">{t("s3t")}</h2>
                        <p className="mt-1 text-[14px] text-muted">{t("s3d")}</p>
                        <div className="mt-5 grid gap-3">
                          {([["data", "c1", "c1d", true], ["mic", "c2", "c2d", false], ["privacy", "c3", "c3d", true]] as const).map(([k, title, desc, req]) => {
                            const on = consent[k];
                            return (
                              <label key={k} className={cn("flex min-h-[72px] cursor-pointer items-start gap-3 rounded-[18px] border-2 p-4 transition-colors", on ? "border-brand/60 bg-brand/[.04]" : "border-line bg-surface hover:border-ink/15")}>
                                <input type="checkbox" className="peer sr-only" checked={on} onChange={(e) => setConsent((c) => ({ ...c, [k]: e.target.checked }))} />
                                <span className={cn("mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-brand", on ? "border-brand bg-brand text-white" : "border-line bg-surface")}>
                                  {on && <Check className="h-3.5 w-3.5" strokeWidth={3.2} aria-hidden />}
                                </span>
                                <span className="flex-1">
                                  <span className="flex flex-wrap items-center gap-2 text-[14.5px] font-semibold text-ink">{t(title)}
                                    <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold", req ? "bg-ink/[.06] text-ink-2" : "bg-ok/10 text-ok")}>{t(req ? "required" : "optional")}</span>
                                  </span>
                                  <span className="mt-0.5 block text-[12.5px] text-muted">{t(desc)}</span>
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>

              <div className="mt-6 flex items-center gap-3">
                {step > 0 && (
                  <Button variant="outline" size="lg" onClick={() => go(step - 1)} aria-label={t("back")} className="w-14 px-0">
                    <ArrowLeft className="h-5 w-5" aria-hidden />
                  </Button>
                )}
                {step < 2 ? (
                  <Button size="lg" className="h-14 flex-1" onClick={() => go(step + 1)}>{t("next")}<ArrowRight className="h-4 w-4" aria-hidden /></Button>
                ) : (
                  <Button variant="brand" size="lg" className="h-14 flex-1" disabled={!canEnter} onClick={enter}>{t("enter")}<ArrowRight className="h-4 w-4" aria-hidden /></Button>
                )}
              </div>
            </Card>
          </motion.section>
        </div>

        <footer className="flex flex-col items-center justify-between gap-2 border-t border-line pt-4 text-[12px] text-muted sm:flex-row">
          <span>{t("footer")}</span>
          <Link href="/console" className="font-semibold text-ink-2 hover:text-brand-deep">{t("console")} →</Link>
        </footer>
      </div>
    </div>
  );
}

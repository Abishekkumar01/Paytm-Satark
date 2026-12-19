"use client";
import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { toast } from "sonner";
import { Check, ChevronRight, Headset, ScrollText, FileText, RotateCcw, Store, MapPin, Scale, Landmark, Siren, ExternalLink, HeartHandshake, Languages } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { User } from "@/lib/types";
import { useApp } from "@/components/providers";
import { Badge, Button, Card, SectionTitle } from "@/components/ui/primitives";
import { meDict } from "@/components/payments/me-i18n";
import { LANGS, useT } from "@/lib/i18n";
import { cn } from "@/lib/format";

// Shown if the backend is not reachable yet, so the page never goes blank (same persona as the seed, SPEC §8).
const FALLBACK: User = {
  id: "u_lakshmi", role: "customer", name: "Anjali Verma", business: "Anjali Tiffin Centre", city: "Jayanagar, Bengaluru", lang: "en",
  avatar_initials: "LD", trusted_contact: { name: "Meena", relation: "sister", phone_masked: "+91 98•••••412" },
};

const spring = { type: "spring" as const, stiffness: 260, damping: 26 };
const rise = (i: number) => ({ initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { ...spring, delay: i * 0.045 } });

function LinkRow({ href, icon, title, sub, external }: { href: string; icon: React.ReactNode; title: string; sub: string; external?: boolean }) {
  const inner = (
    <>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-brand/10 text-brand-deep">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14.5px] font-semibold text-ink">{title}</span>
        <span className="block truncate text-[12.5px] text-muted">{sub}</span>
      </span>
      {external ? <ExternalLink className="h-4 w-4 text-muted" /> : <ChevronRight className="h-4.5 w-4.5 text-muted transition-transform group-hover:translate-x-0.5" />}
    </>
  );
  const cls = "group flex min-h-[64px] items-center gap-3.5 px-4 py-3 transition-colors hover:bg-surface-2";
  return external
    ? <a href={href} target="_blank" rel="noreferrer" className={cls}>{inner}</a>
    : <Link href={href} className={cls}>{inner}</Link>;
}

export default function MePage() {
  const t = useT(meDict);
  const { user, lang, setLang, bump, refreshUser } = useApp();
  const u = user ?? FALLBACK;
  const [resetting, setResetting] = React.useState(false);

  const reset = async () => {
    setResetting(true);
    try {
      await api.reset();
      await refreshUser();
      bump();
      toast.success(t("resetDone"));
    } catch (e) {
      const ae = e instanceof ApiError ? e : null;
      toast.error(ae?.message || "Reset failed", { description: `Error ID: ${ae?.errorId || "ERR-WEB-UNKNOWN"}` });
    } finally { setResetting(false); }
  };

  return (
    <div className="space-y-6 pb-10">
      <motion.h1 {...rise(0)} className="text-[26px] font-extrabold tracking-tight text-ink">{t("title")}</motion.h1>

      {/* Profile */}
      <motion.div {...rise(1)}>
        <Card className="relative overflow-hidden rounded-[28px] bg-brand-deep p-6 text-white">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-brand/25 blur-3xl" aria-hidden />
          <div className="pointer-events-none absolute -bottom-20 left-10 h-40 w-40 rounded-full bg-white/5 blur-2xl" aria-hidden />
          <div className="relative flex items-center gap-4">
            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-[22px] bg-white/10 text-[22px] font-extrabold ring-1 ring-white/20">
              {u.avatar_initials}
            </div>
            <div className="min-w-0">
              <p className="text-[20px] font-bold leading-tight tracking-tight">{u.name}</p>
              {u.business && <p className="mt-1 flex items-center gap-1.5 text-[13.5px] text-white/80"><Store className="h-3.5 w-3.5" />{u.business}</p>}
              {u.city && <p className="mt-0.5 flex items-center gap-1.5 text-[13.5px] text-white/70"><MapPin className="h-3.5 w-3.5" />{u.city}</p>}
            </div>
          </div>
          <div className="relative mt-5 flex flex-wrap gap-2">
            <span className="rounded-full bg-white/10 px-3 py-1 text-[12px] font-semibold">{t("customer")}</span>
            <span className="rounded-full bg-white/10 px-3 py-1 text-[12px] font-semibold">{t("verified")}</span>
            <span className="tnum rounded-full bg-white/10 px-3 py-1 font-mono text-[11.5px]">{u.id}</span>
          </div>
        </Card>
      </motion.div>

      {/* Language */}
      <motion.section {...rise(2)}>
        <SectionTitle title={<span className="flex items-center gap-2"><Languages className="h-4 w-4 text-brand" />{t("language")}</span>} sub={t("languageSub")} />
        <div className="grid grid-cols-3 gap-2.5" role="radiogroup" aria-label={t("language")}>
          {LANGS.map((l) => {
            const on = lang === l.code;
            return (
              <button key={l.code} role="radio" aria-checked={on} onClick={() => setLang(l.code)}
                className={cn("relative flex min-h-[76px] flex-col items-start justify-between rounded-[20px] border p-3.5 text-left transition-all",
                  on ? "border-brand-deep bg-surface shadow-pop" : "border-line bg-surface hover:border-ink/20")}>
                <span className="text-[17px] font-bold text-ink">{l.native}</span>
                <span className="text-[11.5px] font-medium text-muted">{l.label}</span>
                {on && (
                  <motion.span layoutId="me-lang" className="absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full bg-brand-deep text-white" transition={spring}>
                    <Check className="h-3 w-3" />
                  </motion.span>
                )}
              </button>
            );
          })}
        </div>
      </motion.section>

      {/* Trusted contact */}
      {u.trusted_contact && (
        <motion.section {...rise(3)}>
          <SectionTitle title={t("trusted")} sub={t("trustedSub")} />
          <Card className="flex items-center gap-3.5 p-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-violet/10 text-violet"><HeartHandshake className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-[14.5px] font-semibold text-ink">{u.trusted_contact.name} <span className="font-medium capitalize text-muted">· {u.trusted_contact.relation}</span></p>
              <p className="tnum text-[12.5px] text-muted">{u.trusted_contact.phone_masked}</p>
            </div>
            <Badge tone="ok" dot>On</Badge>
          </Card>
        </motion.section>
      )}

      {/* Links */}
      <motion.section {...rise(4)}>
        <SectionTitle title={t("links")} />
        <Card className="divide-y divide-line overflow-hidden p-0">
          <LinkRow href="/app/cases" icon={<FileText className="h-4.5 w-4.5" />} title={t("cases")} sub={t("casesSub")} />
          <LinkRow href="/console" icon={<Headset className="h-4.5 w-4.5" />} title={t("console")} sub={t("consoleSub")} />
          <LinkRow href="/console/audit" icon={<ScrollText className="h-4.5 w-4.5" />} title={t("audit")} sub={t("auditSub")} />
        </Card>
      </motion.section>

      {/* Account tools */}
      <motion.section {...rise(5)}>
        <SectionTitle title={t("tools")} />
        <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <div className="flex flex-1 items-start gap-3.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-warn/12 text-[#a86e00]"><RotateCcw className="h-4.5 w-4.5" /></span>
            <div>
              <p className="text-[14.5px] font-semibold text-ink">{t("reset")}</p>
              <p className="text-[12.5px] text-muted">{t("resetSub")}</p>
            </div>
          </div>
          <Button variant="outline" onClick={reset} loading={resetting} aria-label={t("reset")}>
            {!resetting && <RotateCcw className="h-4 w-4" />}{resetting ? t("resetConfirm") : t("reset")}
          </Button>
        </Card>
      </motion.section>

      {/* About */}
      <motion.section {...rise(6)}>
        <SectionTitle title={t("about")} />
        <Card className="space-y-5 p-5">
          <p className="text-[14px] leading-relaxed text-ink-2">{t("aboutBody")}</p>
          <div>
            <p className="mb-2.5 text-[12px] font-bold uppercase tracking-[0.08em] text-muted">{t("sources")}</p>
            <ul className="space-y-3">
              {[
                { icon: <Scale className="h-4 w-4" />, title: t("src_tat"), d: t("src_tat_d"), href: "https://www.rbi.org.in" },
                { icon: <Landmark className="h-4 w-4" />, title: t("src_ios"), d: t("src_ios_d"), href: "https://cms.rbi.org.in" },
                { icon: <Siren className="h-4 w-4" />, title: t("src_1930"), d: t("src_1930_d"), href: "https://cybercrime.gov.in" },
              ].map((s) => (
                <li key={s.title}>
                  <a href={s.href} target="_blank" rel="noreferrer" className="group flex gap-3 rounded-2xl p-1 hover:bg-surface-2">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ink/[.05] text-ink-2">{s.icon}</span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1 text-[13.5px] font-semibold text-ink">{s.title}<ExternalLink className="h-3 w-3 text-muted opacity-0 transition-opacity group-hover:opacity-100" /></span>
                      <span className="block text-[12.5px] text-muted">{s.d}</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <p className="rounded-2xl bg-ink/[.04] px-4 py-3 text-center text-[12px] font-medium text-ink-2">{t("disclaimer")}</p>
        </Card>
      </motion.section>
    </div>
  );
}

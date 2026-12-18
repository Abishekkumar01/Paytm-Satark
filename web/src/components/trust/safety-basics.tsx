"use client";
// "Safety basics" carousel + "Trusted Circle" concept toggle for the Shield page.
import * as React from "react";
import * as Switch from "@radix-ui/react-switch";
import { toast } from "sonner";
import { ArrowDownLeft, ChevronLeft, ChevronRight, KeyRound, MonitorX, PhoneCall, ScanSearch, ShieldQuestion, Users } from "lucide-react";
import { cn } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useApp } from "@/components/providers";
import { Card } from "@/components/ui/primitives";
import { trustDict, type TrustKey } from "./dict";

const TIPS: { icon: React.ElementType; k: string; tone: string; href?: string }[] = [
  { icon: KeyRound, k: "pin", tone: "bg-danger/10 text-danger" },
  { icon: ArrowDownLeft, k: "receive", tone: "bg-ok/10 text-ok" },
  { icon: MonitorX, k: "remote", tone: "bg-warn/12 text-[#a86e00]" },
  { icon: ScanSearch, k: "upi", tone: "bg-brand/10 text-brand-deep" },
  { icon: ShieldQuestion, k: "chakshu", tone: "bg-violet/10 text-violet", href: "https://sancharsaathi.gov.in" },
  { icon: PhoneCall, k: "1930", tone: "bg-danger/10 text-danger", href: "tel:1930" },
];

export function SafetyBasics() {
  const t = useT(trustDict);
  const ref = React.useRef<HTMLDivElement>(null);
  const scroll = (dir: number) => ref.current?.scrollBy({ left: dir * Math.min(300, ref.current.clientWidth * 0.8), behavior: "smooth" });
  return (
    <section aria-labelledby="safety-basics">
      <div className="mb-3 flex items-end justify-between gap-2">
        <div>
          <h2 id="safety-basics" className="text-[15px] font-bold text-ink">{t("sb_title")}</h2>
          <p className="text-[12.5px] text-muted">{t("sb_sub")}</p>
        </div>
        <div className="flex gap-1.5">
          <button type="button" onClick={() => scroll(-1)} aria-label={t("prev")} className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-surface text-ink-2 hover:bg-surface-2"><ChevronLeft className="h-4 w-4" /></button>
          <button type="button" onClick={() => scroll(1)} aria-label={t("next")} className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-surface text-ink-2 hover:bg-surface-2"><ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>
      <div ref={ref} className="scrollbar-none -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:-mx-0 sm:px-0" role="list">
        {TIPS.map((tip, i) => {
          const Icon = tip.icon;
          const inner = (
            <Card className="flex h-full flex-col p-4">
              <span className={cn("mb-3 grid h-10 w-10 place-items-center rounded-2xl", tip.tone)}><Icon className="h-5 w-5" aria-hidden /></span>
              <p className="text-[11px] font-bold text-muted">{String(i + 1).padStart(2, "0")}</p>
              <p className="mt-0.5 text-[14px] font-bold leading-snug text-ink">{t(("sb_" + tip.k + "_t") as TrustKey)}</p>
              <p className="mt-1 text-[12.5px] leading-snug text-ink-2">{t(("sb_" + tip.k + "_b") as TrustKey)}</p>
            </Card>
          );
          return (
            <div key={tip.k} role="listitem" className="w-[230px] shrink-0 snap-start sm:w-[250px]">
              {tip.href ? <a href={tip.href} target={tip.href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="block h-full rounded-[24px]">{inner}</a> : inner}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function TrustedCircle() {
  const t = useT(trustDict);
  const { user } = useApp();
  const tc = user?.trusted_contact;
  const who = tc ? `${tc.name} (${tc.relation})` : "Meena (sister)";
  const [on, setOn] = React.useState(false);
  React.useEffect(() => { setOn(localStorage.getItem("sajag.trustedCircle") === "1"); }, []);
  const change = (v: boolean) => {
    setOn(v); localStorage.setItem("sajag.trustedCircle", v ? "1" : "0");
    if (v) toast.success(t("tc_on_toast", { who }), { description: t("tc_concept") });
    else toast(t("tc_off_toast"));
  };
  return (
    <Card className="p-5">
      <div className="flex items-start gap-4">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-violet/10 text-violet"><Users className="h-5 w-5" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold text-ink">{t("tc_title")}</p>
          <label htmlFor="trusted-circle" className="mt-0.5 block text-[13px] leading-snug text-ink-2">{t("tc_label", { who })}</label>
          {tc?.phone_masked && <p className="mt-1 text-[11.5px] text-muted tnum">{tc.phone_masked}</p>}
          <p className="mt-1.5 text-[11px] text-muted">{t("tc_concept")}</p>
        </div>
        <Switch.Root id="trusted-circle" checked={on} onCheckedChange={change} aria-label={t("tc_title")}
          className={cn("relative mt-1 h-7 w-12 shrink-0 rounded-full transition-colors", on ? "bg-ok" : "bg-ink/15")}>
          <Switch.Thumb className="block h-6 w-6 translate-x-0.5 rounded-full bg-white shadow-card transition-transform data-[state=checked]:translate-x-[22px]" />
        </Switch.Root>
      </div>
    </Card>
  );
}

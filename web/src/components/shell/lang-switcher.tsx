"use client";
import * as React from "react";
import { motion, AnimatePresence } from "motion/react";
import { Check, Languages } from "lucide-react";
import { useApp } from "@/components/providers";
import { LANGS, useT } from "@/lib/i18n";
import { cn } from "@/lib/format";
import { shellDict } from "./i18n";

const SHORT: Record<string, string> = { en: "EN", hi: "हि", kn: "ಕ" };

/** Inline segmented switcher (desktop rail). */
export function LangSegment({ className }: { className?: string }) {
  const { lang, setLang } = useApp();
  const t = useT(shellDict);
  return (
    <div className={cn("grid grid-cols-3 rounded-2xl bg-ink/[.05] p-1", className)} role="radiogroup" aria-label={t("language")}>
      {LANGS.map((l) => (
        <button
          key={l.code}
          role="radio"
          aria-checked={lang === l.code}
          aria-label={l.label}
          onClick={() => setLang(l.code)}
          className={cn("relative h-9 rounded-xl text-[13px] font-semibold transition-colors", lang === l.code ? "text-ink" : "text-muted hover:text-ink-2")}
        >
          {lang === l.code && (
            <motion.span layoutId="rail-lang" className="absolute inset-0 rounded-xl bg-surface shadow-card" transition={{ type: "spring", stiffness: 380, damping: 30 }} />
          )}
          <span className="relative">{l.native}</span>
        </button>
      ))}
    </div>
  );
}

/** Compact pill with a small menu (phone top bar). */
export function LangPill() {
  const { lang, setLang } = useApp();
  const t = useT(shellDict);
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("language")}
        className="flex h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[13px] font-semibold text-ink-2 shadow-card"
      >
        <Languages className="h-4 w-4 text-brand" aria-hidden />
        {SHORT[lang]}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            className="absolute right-0 top-12 z-50 w-44 overflow-hidden rounded-2xl border border-line bg-surface p-1 shadow-pop"
          >
            {LANGS.map((l) => (
              <button
                key={l.code}
                role="menuitemradio"
                aria-checked={lang === l.code}
                onClick={() => { setLang(l.code); setOpen(false); }}
                className="flex h-11 w-full items-center justify-between rounded-xl px-3 text-left text-sm font-semibold text-ink hover:bg-ink/[.04]"
              >
                <span>{l.native}<span className="ml-2 text-xs font-medium text-muted">{l.label}</span></span>
                {lang === l.code && <Check className="h-4 w-4 text-brand" aria-hidden />}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

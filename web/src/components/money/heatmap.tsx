"use client";
// "Your busiest hours": a hand-built hour × weekday heatmap (Mon..Sun × 6am–10pm). Brand-tinted intensity,
// keyboard/hover tooltip with the average ₹ for that slot. No chart library: just a CSS grid.
import * as React from "react";
import { motion, AnimatePresence } from "motion/react";
import { inr, cn } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { moneyDict } from "./i18n";

const HOURS = Array.from({ length: 17 }, (_, i) => i + 6); // 6..22
const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

const hourLabel = (h: number) => (h === 12 ? "12p" : h > 12 ? `${h - 12}p` : `${h}a`);
const hourLong = (h: number) => `${h === 12 ? 12 : h % 12}:00 ${h >= 12 ? "pm" : "am"}`;

export function HourHeatmap({ grid }: { grid: number[][] }) {
  const t = useT(moneyDict);
  const [hover, setHover] = React.useState<{ d: number; h: number } | null>(null);

  const max = React.useMemo(() => {
    let m = 0;
    for (const row of grid) for (const h of HOURS) m = Math.max(m, row?.[h] ?? 0);
    return m || 1;
  }, [grid]);
  const peak = React.useMemo(() => {
    let best = { d: 0, h: 8, v: -1 };
    grid.forEach((row, d) => HOURS.forEach((h) => { const v = row?.[h] ?? 0; if (v > best.v) best = { d, h, v }; }));
    return best;
  }, [grid]);

  const cell = (v: number) => {
    const x = Math.max(0, Math.min(1, v / max));
    if (x < 0.02) return { background: "rgba(14,26,43,.04)" };
    // ease the scale so mid values stay readable; cyan → navy as it gets busier
    const a = 0.12 + 0.88 * Math.pow(x, 0.85);
    const mix = Math.round(x * 100);
    return { background: `color-mix(in srgb, color-mix(in srgb, #0A2A66 ${mix}%, #00A3E0) ${Math.round(a * 100)}%, transparent)` };
  };

  return (
    <div>
      <div className="relative overflow-x-auto scrollbar-none">
        <div className="min-w-[440px]">
          <div className="grid gap-[3px]" style={{ gridTemplateColumns: `34px repeat(${HOURS.length}, minmax(0,1fr))` }}>
            <span />
            {HOURS.map((h) => (
              <span key={h} className="text-center text-[9.5px] font-medium text-muted">{h % 2 === 0 ? hourLabel(h) : ""}</span>
            ))}
            {DAY_KEYS.map((dk, d) => (
              <React.Fragment key={dk}>
                <span className="flex items-center text-[11px] font-semibold text-ink-2">{t(dk)}</span>
                {HOURS.map((h) => {
                  const v = grid[d]?.[h] ?? 0;
                  const on = hover?.d === d && hover?.h === h;
                  return (
                    <motion.button
                      key={h}
                      type="button"
                      initial={{ opacity: 0, scale: 0.6 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: (d * HOURS.length + h) * 0.003, type: "spring", stiffness: 260, damping: 26 }}
                      onMouseEnter={() => setHover({ d, h })}
                      onMouseLeave={() => setHover(null)}
                      onFocus={() => setHover({ d, h })}
                      onBlur={() => setHover(null)}
                      aria-label={`${t(dk)} ${hourLong(h)}: ${t("heatAvg")} ${inr(v)}`}
                      className={cn("aspect-square w-full rounded-[5px] outline-none transition-shadow", on && "ring-2 ring-ink/70 ring-offset-1")}
                      style={cell(v)}
                    />
                  );
                })}
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 flex min-h-[34px] flex-wrap items-center justify-between gap-3">
        <AnimatePresence mode="wait">
          {hover ? (
            <motion.p key={`${hover.d}-${hover.h}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              className="rounded-xl bg-ink px-3 py-1.5 text-[12px] font-medium text-white">
              {t(DAY_KEYS[hover.d])} · {hourLong(hover.h)}–{hourLong(hover.h + 1)} · {t("heatAvg")} <span className="tnum font-bold">{inr(grid[hover.d]?.[hover.h] ?? 0)}</span>
            </motion.p>
          ) : (
            <motion.p key="peak" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-[12.5px] text-ink-2">
              {t("heatPeak", { day: t(DAY_KEYS[peak.d]), hour: hourLong(peak.h) })}
            </motion.p>
          )}
        </AnimatePresence>
        <div className="flex items-center gap-1.5 text-[10.5px] text-muted" aria-hidden>
          {t("heatLess")}
          {[0.05, 0.25, 0.5, 0.75, 1].map((x) => <span key={x} className="h-3 w-3 rounded-[4px]" style={cell(x * max)} />)}
          {t("heatMore")}
        </div>
      </div>
    </div>
  );
}

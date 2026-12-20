// Paytm Satark brand mark: a plug-in trust module. A shield holding an open eye whose pupil is a check ("aware" +
// "assured"), with plug pins on its side (plug-and-play into the Paytm app). Drawn in SVG; no Paytm logo is used.
import * as React from "react";
import { cn } from "@/lib/format";

export const APP_NAME = "Paytm Satark";

type Size = "sm" | "md" | "lg" | "xl";
const SIZES: Record<Size, { mark: number; text: string; gap: string }> = {
  sm: { mark: 26, text: "text-[15px]", gap: "gap-2" },
  md: { mark: 32, text: "text-[18px]", gap: "gap-2.5" },
  lg: { mark: 44, text: "text-[24px]", gap: "gap-3" },
  xl: { mark: 64, text: "text-[34px]", gap: "gap-3.5" },
};

/** The mark alone: a trust module that plugs into Paytm. Shield = protection, open eye with a check for a pupil =
 *  "aware, assured", two plug pins on the left = a ready-made, plug-and-play feature for the Paytm app.
 *  `tone="light"` for use on navy surfaces. */
export function LogoMark({ size = 32, tone = "default", className }: { size?: number; tone?: "default" | "light"; className?: string }) {
  const id = React.useId().replace(/:/g, "");
  const light = tone === "light";
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className={cn("shrink-0", className)} aria-hidden>
      <defs>
        <linearGradient id={`sg-${id}`} x1="12" y1="4" x2="44" y2="46" gradientUnits="userSpaceOnUse">
          <stop stopColor={light ? "#FFFFFF" : "#0B4AA8"} />
          <stop offset="1" stopColor={light ? "#DCEFFA" : "#012B72"} />
        </linearGradient>
        <linearGradient id={`pg-${id}`} x1="0" y1="0" x2="12" y2="0" gradientUnits="userSpaceOnUse">
          <stop stopColor="#00BAF2" />
          <stop offset="1" stopColor="#0A7FD6" />
        </linearGradient>
      </defs>
      {/* plug pins: the module snaps into the app */}
      <rect x="1" y="17.2" width="10" height="3.6" rx="1.8" fill={`url(#pg-${id})`} />
      <rect x="1" y="26.2" width="10" height="3.6" rx="1.8" fill={`url(#pg-${id})`} />
      {/* shield */}
      <path d="M28 3.5c4.7 2.9 9.6 4.3 14.5 4.4v12.8c0 10.2-5.8 17.9-14.5 21.8-8.7-3.9-14.5-11.6-14.5-21.8V7.9c4.9-.1 9.8-1.5 14.5-4.4Z"
        fill={`url(#sg-${id})`} />
      <path d="M28 3.5c4.7 2.9 9.6 4.3 14.5 4.4v12.8c0 10.2-5.8 17.9-14.5 21.8"
        stroke={light ? "rgba(10,42,102,.14)" : "rgba(255,255,255,.16)"} strokeWidth="1.1" />
      {/* socket where the pins meet the shield */}
      <rect x="10.2" y="15.6" width="4.4" height="15.8" rx="2.2" fill={light ? "#0A2A66" : "#00BAF2"} opacity={light ? 0.9 : 1} />
      {/* eye */}
      <path d="M18.4 22.6c2.6-4.2 5.8-6.3 9.6-6.3s7 2.1 9.6 6.3c-2.6 4.2-5.8 6.3-9.6 6.3s-7-2.1-9.6-6.3Z" fill={light ? "#0A2A66" : "#FFFFFF"} />
      <circle cx="28" cy="22.6" r="4.7" fill="#00A3E0" />
      {/* check pupil */}
      <path d="m25.9 22.7 1.55 1.55 2.95-3.1" stroke="#FFFFFF" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Mark + wordmark "Paytm Satark". */
export function Logo({ size = "md", tone = "default", showMark = true, className }: { size?: Size; tone?: "default" | "light"; showMark?: boolean; className?: string }) {
  const s = SIZES[size];
  return (
    <span className={cn("inline-flex items-center", s.gap, className)} aria-label={APP_NAME}>
      {showMark && <LogoMark size={s.mark} tone={tone} />}
      <span className={cn("inline-flex items-baseline gap-[0.35em] leading-none", s.text)}>
        <span className="font-black lowercase tracking-[-0.045em]" style={{ fontFamily: "'Arial Rounded MT Bold','Nunito','Varela Round',system-ui,sans-serif" }}>
          <span style={{ color: tone === "light" ? "#FFFFFF" : "#012B72" }}>pay</span><span style={{ color: "#00BAF2" }}>tm</span>
        </span>
        <span className={cn("font-black tracking-[0.06em]", tone === "light" ? "text-[#7FDBFF]" : "bg-gradient-to-r from-[#012B72] to-[#00BAF2] bg-clip-text text-transparent")}
          style={{ fontSize: "0.86em" }}>SATARK</span>
      </span>
    </span>
  );
}


/** "paytm" set as outlined type (the name, not the Paytm logo artwork): "pay" in navy, "tm" in sky. */
export function PaytmOutline({ size = 22, weight = 1.4, opacity = 1, solid = false, className }: { size?: number; weight?: number; opacity?: number; solid?: boolean; className?: string }) {
  const st = (c: string): React.CSSProperties => (solid ? { color: c } : { WebkitTextStroke: `${weight}px ${c}`, color: "transparent" });
  return (
    <span aria-label="Paytm" className={cn("inline-block select-none font-black lowercase leading-none tracking-[-0.045em]", className)}
      style={{ fontSize: size, opacity, fontFamily: "'Arial Rounded MT Bold','Nunito','Varela Round',system-ui,sans-serif" }}>
      <span style={st("#012B72")}>pay</span><span style={st("#00BAF2")}>tm</span>
    </span>
  );
}

/** Sidebar / header lockup: plug-in mark, outlined "paytm", bold SATARK, tagline and a "plug-in" badge. */
export function SatarkLockup({ tagline = "Aware. Assured. Always." }: { tagline?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark size={40} />
      <div className="min-w-0">
        <div className="flex items-baseline gap-1.5">
          <PaytmOutline size={20} solid />
          <span className="bg-gradient-to-r from-[#012B72] to-[#00BAF2] bg-clip-text text-[17px] font-black tracking-[0.06em] text-transparent">SATARK</span>
        </div>
        <div className="mt-0.5 flex items-center gap-1.5">
          <span className="truncate text-[10.5px] font-medium text-slate-500">{tagline}</span>
        </div>
        <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-[#BFE6F7] bg-[#EEF9FE] px-1.5 py-[1px] text-[9.5px] font-bold uppercase tracking-[0.08em] text-[#0A7FC0]">
          <span className="size-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,.8)]" />Plug-in for Paytm
        </span>
      </div>
    </div>
  );
}


/** Outlined "paytm SATARK" lockup used as a watermark. */
export function SatarkOutline({ size = 50, weight = 1.3, opacity = 0.3, className }: { size?: number; weight?: number; opacity?: number; className?: string }) {
  return (
    <div aria-hidden className={cn("pointer-events-none flex select-none items-baseline", className)} style={{ gap: size * 0.2, opacity }}>
      <PaytmOutline size={size} weight={weight} />
      <span className="font-black leading-none tracking-[0.08em] text-transparent"
        style={{ fontSize: size * 0.68, WebkitTextStroke: `${weight}px #0A8FD0` }}>SATARK</span>
    </div>
  );
}

/** Page-wide watermark: a large outlined lockup fixed to the lower right, behind every screen. */
export function SatarkWatermark() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[40] overflow-hidden print:hidden">
      <SatarkOutline size={170} weight={1.5} opacity={0.075} className="absolute bottom-[38%] left-1/2 -translate-x-1/2 -rotate-[8deg] max-md:hidden" />
      <SatarkOutline size={70} weight={1.1} opacity={0.08} className="absolute bottom-[40%] left-1/2 -translate-x-1/2 -rotate-[8deg] md:hidden" />
    </div>
  );
}

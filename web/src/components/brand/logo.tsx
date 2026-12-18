// Paytm Satark brand mark: a shield holding an open eye whose pupil is a check: "aware" + "safe". Drawn in SVG; no
// Paytm logo is used (concept demo).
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

/** The mark alone. `tone="light"` for use on navy surfaces. */
export function LogoMark({ size = 32, tone = "default", className }: { size?: number; tone?: "default" | "light"; className?: string }) {
  const id = React.useId().replace(/:/g, "");
  const light = tone === "light";
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className={cn("shrink-0", className)} aria-hidden>
      <defs>
        <linearGradient id={`sg-${id}`} x1="8" y1="4" x2="40" y2="46" gradientUnits="userSpaceOnUse">
          <stop stopColor={light ? "#FFFFFF" : "#0E3A85"} />
          <stop offset="1" stopColor={light ? "#DCEFFA" : "#0A2A66"} />
        </linearGradient>
      </defs>
      {/* shield */}
      <path
        d="M24 3.5c5.6 3.3 11.3 4.9 17 5v13.4c0 10.6-6.8 18.6-17 22.6C13.8 40.5 7 32.5 7 21.9V8.5c5.7-.1 11.4-1.7 17-5Z"
        fill={`url(#sg-${id})`}
      />
      <path
        d="M24 3.5c5.6 3.3 11.3 4.9 17 5v13.4c0 10.6-6.8 18.6-17 22.6"
        stroke={light ? "rgba(10,42,102,.12)" : "rgba(255,255,255,.14)"}
        strokeWidth="1.2"
      />
      {/* eye */}
      <path d="M12.2 23.2c3.1-5 7.1-7.5 11.8-7.5s8.7 2.5 11.8 7.5c-3.1 5-7.1 7.5-11.8 7.5s-8.7-2.5-11.8-7.5Z" fill={light ? "#0A2A66" : "#FFFFFF"} />
      <circle cx="24" cy="23.2" r="5.6" fill="#00A3E0" />
      {/* check pupil */}
      <path d="m21.4 23.3 1.85 1.85 3.5-3.7" stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Mark + wordmark "Paytm Satark". */
export function Logo({ size = "md", tone = "default", showMark = true, className }: { size?: Size; tone?: "default" | "light"; showMark?: boolean; className?: string }) {
  const s = SIZES[size];
  return (
    <span className={cn("inline-flex items-center", s.gap, className)} aria-label={APP_NAME}>
      {showMark && <LogoMark size={s.mark} tone={tone} />}
      <span className={cn("font-extrabold leading-none tracking-[-0.03em]", s.text)}>
        <span className={tone === "light" ? "text-white" : "text-brand-deep"}>Paytm</span>{" "}
        <span className="text-brand">Satark</span>
      </span>
    </span>
  );
}

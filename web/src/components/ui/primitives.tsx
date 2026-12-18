"use client";
// Shared primitives. Owned by the lead; feature agents import, never edit. Matte cards, calm controls (SPEC §9).
import * as React from "react";
import { motion, useMotionValue, useSpring, useTransform, animate } from "motion/react";
import { cva, type VariantProps } from "class-variance-authority";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { cn, inr } from "@/lib/format";

export function Card({ className, children, interactive, ...p }: React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-[24px] border border-line bg-surface shadow-card",
        interactive && "transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-pop active:translate-y-0",
        className,
      )}
      {...p}
    >
      {children}
    </div>
  );
}

const buttonV = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap font-semibold transition-all duration-150 disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98] select-none",
  {
    variants: {
      variant: {
        primary: "bg-brand-deep text-white hover:bg-[#0d3580] shadow-[0_6px_16px_-8px_rgba(10,42,102,.6)]",
        brand: "bg-brand text-white hover:bg-[#0094cc] shadow-[0_6px_16px_-8px_rgba(0,163,224,.7)]",
        soft: "bg-brand/10 text-brand-deep hover:bg-brand/15",
        outline: "border border-line bg-surface text-ink hover:bg-surface-2",
        ghost: "text-ink-2 hover:bg-ink/5",
        danger: "bg-danger text-white hover:bg-[#c03b3b]",
        ok: "bg-ok text-white hover:bg-[#1a8a5d]",
      },
      size: { sm: "h-9 px-3.5 text-[13px] rounded-xl", md: "h-11 px-5 text-sm rounded-[14px]", lg: "h-13 px-6 text-[15px] rounded-2xl", icon: "h-11 w-11 rounded-[14px]" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);
export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonV> & { loading?: boolean };
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, loading, children, disabled, ...p }, ref) => (
  <button ref={ref} className={cn(buttonV({ variant, size }), className)} disabled={disabled || loading} {...p}>
    {loading && <RefreshCw className="h-4 w-4 animate-spin" aria-hidden />}
    {children}
  </button>
));
Button.displayName = "Button";

type Tone = "neutral" | "brand" | "ok" | "warn" | "danger" | "violet";
const toneCls: Record<Tone, string> = {
  neutral: "bg-ink/[.06] text-ink-2",
  brand: "bg-brand/10 text-[#00739e]",
  ok: "bg-ok/10 text-ok",
  warn: "bg-warn/12 text-[#a86e00]",
  danger: "bg-danger/10 text-danger",
  violet: "bg-violet/10 text-violet",
};
export function Badge({ tone = "neutral", className, children, dot, ...p }: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone; dot?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold leading-none", toneCls[tone], className)} {...p}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}
export const toneFor = {
  txn: (s: string): Tone => (s === "success" ? "ok" : s === "pending" ? "warn" : s === "failed" ? "danger" : s === "reversed" ? "brand" : "neutral"),
  case: (s: string): Tone =>
    s === "resolved" ? "ok" : s === "rejected" ? "danger" : s === "escalated" ? "violet" : s === "action_required" ? "warn" : "brand",
  verdict: (v: string): Tone => (v === "safe" || v === "yes" || v === "comfortable" ? "ok" : v === "caution" || v === "tight" || v === "stretch" ? "warn" : "danger"),
};

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-2xl bg-ink/[.06]", className)} aria-hidden />;
}

export function SectionTitle({ title, action, sub, className }: { title: React.ReactNode; sub?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-3 flex items-end justify-between gap-3", className)}>
      <div>
        <h2 className="text-[15px] font-bold tracking-tight text-ink">{title}</h2>
        {sub && <p className="mt-0.5 text-[12.5px] text-muted">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

/** Animated rupee/number counter. */
export function CountUp({ value, money = true, compact, className, duration = 0.9 }: { value: number; money?: boolean; compact?: boolean; className?: string; duration?: number }) {
  const mv = useMotionValue(0);
  const [txt, setTxt] = React.useState(money ? inr(0, { compact }) : "0");
  React.useEffect(() => {
    const c = animate(mv, value, { duration, ease: [0.16, 1, 0.3, 1] });
    const un = mv.on("change", (v) => setTxt(money ? inr(Math.round(v), { compact }) : Math.round(v).toLocaleString("en-IN")));
    return () => { c.stop(); un(); };
  }, [value, money, compact, duration, mv]);
  return <span className={cn("tnum", className)}>{txt}</span>;
}

/** Error state that always shows the error id, so it can be found in the logs. */
export function ErrorState({ message, errorId, onRetry, className }: { message: string; errorId?: string; onRetry?: () => void; className?: string }) {
  return (
    <Card className={cn("flex flex-col items-start gap-3 p-5", className)} role="alert">
      <div className="flex items-center gap-2 text-danger"><AlertTriangle className="h-5 w-5" /><span className="font-semibold">Something went wrong</span></div>
      <p className="text-sm text-ink-2">{message}</p>
      {errorId && <code className="rounded-lg bg-ink/5 px-2 py-1 text-[11.5px] text-ink-2">Error ID: {errorId}</code>}
      {onRetry && <Button size="sm" variant="outline" onClick={onRetry}><RefreshCw className="h-3.5 w-3.5" />Try again</Button>}
    </Card>
  );
}

export function EmptyState({ icon, title, sub, action }: { icon?: React.ReactNode; title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      {icon && <div className="mb-1 grid h-12 w-12 place-items-center rounded-2xl bg-ink/5 text-ink-2">{icon}</div>}
      <p className="font-semibold text-ink">{title}</p>
      {sub && <p className="max-w-xs text-sm text-muted">{sub}</p>}
      {action}
    </div>
  );
}

/** Segmented control (tabs-like pills). */
export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[]; className?: string }) {
  const id = React.useId();
  return (
    <div className={cn("inline-flex rounded-2xl bg-ink/[.05] p-1", className)} role="tablist">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}
          className={cn("relative rounded-xl px-3.5 py-1.5 text-[13px] font-semibold transition-colors", value === o.value ? "text-ink" : "text-muted hover:text-ink-2")}>
          {value === o.value && <motion.span layoutId={id} className="absolute inset-0 rounded-xl bg-surface shadow-card" transition={{ type: "spring", stiffness: 380, damping: 30 }} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Thin progress bar with a spring. */
export function Progress({ value, tone = "brand", className }: { value: number; tone?: "brand" | "ok" | "warn" | "danger" | "violet"; className?: string }) {
  const color = { brand: "bg-brand", ok: "bg-ok", warn: "bg-warn", danger: "bg-danger", violet: "bg-violet" }[tone];
  return (
    <div className={cn("h-2 overflow-hidden rounded-full bg-ink/[.06]", className)}>
      <motion.div className={cn("h-full rounded-full", color)} initial={{ width: 0 }} animate={{ width: `${Math.max(0, Math.min(100, value))}%` }} transition={{ type: "spring", stiffness: 120, damping: 22 }} />
    </div>
  );
}

/** Staggered fade-up list container. */
export const Stagger = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <motion.div className={className} initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.045 } } }}>{children}</motion.div>
);
export const Item = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <motion.div className={className} variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 260, damping: 26 } } }}>{children}</motion.div>
);

/** 3D tilt-on-hover wrapper (subtle) for hero cards. */
export function Tilt({ children, className }: { children: React.ReactNode; className?: string }) {
  const x = useMotionValue(0), y = useMotionValue(0);
  const rx = useSpring(useTransform(y, [-0.5, 0.5], [4, -4]), { stiffness: 200, damping: 20 });
  const ry = useSpring(useTransform(x, [-0.5, 0.5], [-4, 4]), { stiffness: 200, damping: 20 });
  return (
    <motion.div className={className} style={{ rotateX: rx, rotateY: ry, transformPerspective: 900 }}
      onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); x.set((e.clientX - r.left) / r.width - 0.5); y.set((e.clientY - r.top) / r.height - 0.5); }}
      onPointerLeave={() => { x.set(0); y.set(0); }}>
      {children}
    </motion.div>
  );
}

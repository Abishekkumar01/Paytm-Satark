"use client";

/**
 * VizStage — speech-synchronised chart stage.
 *
 * Charts build while the assistant speaks: every item is revealed the moment
 * its label shows up in `spoken`, with safety-net flushes so nothing is ever
 * left hidden. All per-frame work runs through motion values (no React
 * re-render per animation frame).
 */

import * as React from "react";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  type MotionValue,
} from "motion/react";
import { BarChart3, Donut, LineChart, Map as MapIcon, X } from "lucide-react";
import clsx from "clsx";

/* ────────────────────────────────────────────────────────────────────────── */
/* Public API                                                                  */
/* ────────────────────────────────────────────────────────────────────────── */

export type VizItem = {
  label: string;
  value: number;
  tone?: "ok" | "warn" | "bad" | "info" | "vio";
  unit?: string;
  code?: string;
  col?: number;
  row?: number;
  [k: string]: unknown;
};
export type VizCardSpec = {
  type: "bars" | "race" | "line" | "donut" | "tiles" | "kpi" | "map";
  title: string;
  unit?: string;
  subtitle?: string;
  items: VizItem[];
};
export type VizSpec = { title: string; insight?: string | null; cards: VizCardSpec[] };

type StageProps = {
  spec: VizSpec;
  spoken: string;
  done: boolean;
  onClose?: () => void;
  onAsk?: (q: string) => void;
  className?: string;
};

/* ────────────────────────────────────────────────────────────────────────── */
/* Palette, formatting, maths                                                  */
/* ────────────────────────────────────────────────────────────────────────── */

const TONES = {
  ok: { base: "#0e9f6e", light: "#34d399", dark: "#06734f", top: "#a7f3d0", tint: "#e8f7f0" },
  teal: { base: "#14b8a6", light: "#5eead4", dark: "#0f766e", top: "#99f6e4", tint: "#e6f8f6" },
  info: { base: "#2563eb", light: "#60a5fa", dark: "#1e40af", top: "#bfdbfe", tint: "#eaf1fd" },
  vio: { base: "#7c3aed", light: "#a78bfa", dark: "#5b21b6", top: "#ddd6fe", tint: "#f2ecfd" },
  warn: { base: "#ea6a22", light: "#fb923c", dark: "#b44f16", top: "#fed7aa", tint: "#fdf1e8" },
  bad: { base: "#e03b4c", light: "#f87171", dark: "#a92434", top: "#fecaca", tint: "#fdedef" },
  slate: { base: "#64748b", light: "#94a3b8", dark: "#334155", top: "#e2e8f0", tint: "#eef2f6" },
} as const;
type ToneKey = keyof typeof TONES;
const DONUT_CYCLE: ToneKey[] = ["ok", "teal", "info", "vio", "warn", "bad", "slate"];
const toneOf = (it: VizItem, fallback: ToneKey = "ok"): ToneKey => (it.tone && it.tone in TONES ? it.tone : fallback);

const EASE_OUT_CUBIC: [number, number, number, number] = [0.33, 1, 0.68, 1];
const EASE_BACK: [number, number, number, number] = [0.34, 1.36, 0.64, 1];
const SQ3 = Math.sqrt(3);

const nfCache = new Map<number, Intl.NumberFormat>();
function fmtNum(v: number, d = 0): string {
  let f = nfCache.get(d);
  if (!f) {
    f = new Intl.NumberFormat("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });
    nfCache.set(d, f);
  }
  return f.format(v);
}
const decimalsFor = (v: number) => (Number.isInteger(v) ? 0 : Math.abs(v) < 10 ? 2 : 1);

function splitUnit(unit?: string): { pre: string; post: string } {
  const u = (unit ?? "").trim();
  if (!u) return { pre: "", post: "" };
  if (u.startsWith("₹")) return { pre: "₹", post: u.slice(1).trim() };
  if (u === "$") return { pre: "$", post: "" };
  return { pre: "", post: u };
}
function withUnit(s: string, unit?: string): string {
  const { pre, post } = splitUnit(unit);
  if (!post) return pre + s;
  return pre + s + (post === "%" ? "%" : " " + post);
}
/** Only short units fit above a bar. */
const shortUnit = (unit?: string) => {
  const { pre, post } = splitUnit(unit);
  return post.length <= 3 ? unit : pre || undefined;
};
function compact(v: number): string {
  const a = Math.abs(v);
  const t = (x: number) => fmtNum(x, Number.isInteger(x) ? 0 : x < 10 ? 1 : 0);
  if (a >= 1e7) return t(+(v / 1e7).toFixed(1)) + "Cr";
  if (a >= 1e5) return t(+(v / 1e5).toFixed(1)) + "L";
  if (a >= 1e3) return t(+(v / 1e3).toFixed(1)) + "k";
  return t(+v.toFixed(2));
}

function niceTicks(lo: number, hi: number, count = 4): number[] {
  if (!(hi > lo)) hi = lo + 1;
  const raw = (hi - lo) / Math.max(1, count);
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / p;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  const a = Math.floor(lo / step) * step;
  const b = Math.ceil(hi / step) * step;
  const out: number[] = [];
  for (let v = a; v <= b + step * 1e-6; v += step) out.push(+v.toFixed(10));
  return out;
}

function hexToRgb(h: string): [number, number, number] {
  const n = parseInt(h.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mixHex(a: string, b: string, t: number): string {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  const c = A.map((x, i) => Math.round(x + (B[i] - x) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
function mixRgb(rgb: string, toward: string, t: number): string {
  const m = rgb.match(/\d+/g);
  if (!m) return rgb;
  const B = hexToRgb(toward);
  const c = m.slice(0, 3).map((x, i) => Math.round(+x + (B[i] - +x) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/* ── speech matching ───────────────────────────────────────────────────── */

// Unicode aware so Kannada / Devanagari labels also match (marks kept).
const NON_WORD = new RegExp("[^\\p{L}\\p{M}\\p{N}]+", "gu");
const norm = (s: string) => s.toLowerCase().replace(NON_WORD, " ").trim().replace(/\s+/g, " ");

type Matcher = { words: string[]; joined: string[] };
function buildMatcher(label: string): Matcher {
  const n = norm(label);
  const words: string[] = n ? [n] : [];
  const joined: string[] = [];
  const squashed = n.replace(/ /g, "");
  if (squashed.length >= 6 && squashed !== n) joined.push(squashed);
  const parts = n.split(" ");
  if (parts.length > 1 && parts[0].length >= 5) words.push(parts[0]);
  return { words, joined };
}
function matches(m: Matcher, spokenPadded: string, spokenSquashed: string): boolean {
  for (const w of m.words) if (spokenPadded.includes(" " + w + " ")) return true;
  for (const j of m.joined) if (spokenSquashed.includes(j)) return true;
  return false;
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Hooks                                                                        */
/* ────────────────────────────────────────────────────────────────────────── */

const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = (w: number, h: number) =>
      setSize((p) => (Math.abs(p.w - w) < 1 && Math.abs(p.h - h) < 1 ? p : { w: Math.round(w), h: Math.round(h) }));
    apply(el.clientWidth, el.clientHeight);
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r) apply(r.width, r.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

function useUid(): string {
  return useId().replace(/[^a-zA-Z0-9_-]/g, "");
}

/** A motion value derived from another through a (re-captured) function — no React renders per frame. */
function useDerived<T>(src: MotionValue<number>, fn: (v: number) => T): MotionValue<T> {
  const fnRef = useRef(fn);
  const out = useMotionValue<T>(fn(src.get()));
  useIsoLayoutEffect(() => {
    fnRef.current = fn;
    out.set(fn(src.get()));
  });
  useEffect(() => src.on("change", (v) => out.set(fnRef.current(v))), [src, out]);
  return out;
}

/** RAF-driven tween (motion's animate) that stops on completion; returns a cancel fn. */
function tween(
  mv: MotionValue<number>,
  to: number,
  duration: number,
  reduced: boolean,
  opts: { delay?: number; onComplete?: () => void } = {},
): () => void {
  if (reduced || duration <= 0) {
    mv.set(to);
    opts.onComplete?.();
    return () => {};
  }
  const c = animate(mv, to, { duration, delay: opts.delay ?? 0, ease: EASE_OUT_CUBIC, onComplete: opts.onComplete });
  return () => c.stop();
}

type RevealOpts = { onAll?: () => void; stagger?: number; order?: number[] };
type Reveal = { revealed: boolean[]; lastNamed: number; count: number; all: boolean };

/**
 * Reveal items as their labels are spoken.
 * Safety nets: >5 items → flush after 450 ms; nothing named in 3 s → flush;
 * 3.2 s after the last spoken reveal → flush; done → staggered flush (≤ ~1 s).
 */
function useReveal(items: VizItem[], spoken: string, done: boolean, opts: RevealOpts = {}): Reveal {
  const n = items.length;
  const [revealed, setRevealed] = useState<boolean[]>(() => new Array(n).fill(false));
  const [lastNamed, setLastNamed] = useState(-1);
  const revealedRef = useRef(revealed);
  revealedRef.current = revealed;
  const scheduled = useRef<boolean[]>(new Array(n).fill(false));
  const timers = useRef<number[]>([]);
  const lastTimer = useRef<number | null>(null);
  const anyNamed = useRef(false);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const matchers = useMemo(() => items.map((it) => buildMatcher(it.label)), [items]);

  const revealIdx = useCallback((idxs: number[]) => {
    setRevealed((prev) => {
      if (idxs.every((i) => prev[i])) return prev;
      const next = prev.slice();
      for (const i of idxs) next[i] = true;
      return next;
    });
  }, []);

  const flush = useCallback(() => {
    const order = optsRef.current.order ?? items.map((_, i) => i);
    const rest = order.filter((i) => !scheduled.current[i]);
    if (!rest.length) return;
    for (const i of rest) scheduled.current[i] = true;
    const maxStep = optsRef.current.stagger ?? 110;
    const step = Math.min(maxStep, 1000 / rest.length);
    if (step <= 0) {
      revealIdx(rest);
      return;
    }
    rest.forEach((i, k) => {
      timers.current.push(window.setTimeout(() => revealIdx([i]), k * step));
    });
  }, [items, revealIdx]);

  // mount: safety-net timers
  useEffect(() => {
    if (n > 5) timers.current.push(window.setTimeout(flush, 450));
    timers.current.push(
      window.setTimeout(() => {
        if (!anyNamed.current) flush();
      }, 3000),
    );
    const t = timers;
    const lt = lastTimer;
    return () => {
      t.current.forEach((id) => window.clearTimeout(id));
      t.current = [];
      if (lt.current) window.clearTimeout(lt.current);
      lt.current = null;
      // allow re-scheduling of anything that did not land yet (StrictMode remounts)
      scheduled.current = revealedRef.current.slice();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // speech matching
  useEffect(() => {
    if (!spoken) return;
    const sn = norm(spoken);
    const padded = " " + sn + " ";
    const squashed = sn.replace(/ /g, "");
    const hits: number[] = [];
    matchers.forEach((m, i) => {
      if (!scheduled.current[i] && matches(m, padded, squashed)) hits.push(i);
    });
    if (!hits.length) return;
    for (const i of hits) scheduled.current[i] = true;
    anyNamed.current = true;
    revealIdx(hits);
    setLastNamed(hits[hits.length - 1]);
    if (lastTimer.current) window.clearTimeout(lastTimer.current);
    lastTimer.current = window.setTimeout(flush, 3200);
  }, [spoken, matchers, revealIdx, flush]);

  useEffect(() => {
    if (done) flush();
  }, [done, flush]);

  const count = revealed.reduce((a, b) => a + (b ? 1 : 0), 0);
  const all = n === 0 || count === n;
  const firedAll = useRef(false);
  useEffect(() => {
    if (all && !firedAll.current) {
      firedAll.current = true;
      optsRef.current.onAll?.();
    }
  }, [all]);

  return { revealed, lastNamed, count, all };
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Small building blocks                                                       */
/* ────────────────────────────────────────────────────────────────────────── */

function CountUp({
  value,
  revealed = true,
  unit,
  duration = 1.4,
  reduced,
  className,
  style,
  placeholder = "—",
  decimals,
}: {
  value: number;
  revealed?: boolean;
  unit?: string;
  duration?: number;
  reduced: boolean;
  className?: string;
  style?: React.CSSProperties;
  placeholder?: string;
  decimals?: number;
}) {
  const mv = useMotionValue(0);
  const d = decimals ?? decimalsFor(value);
  const txt = useDerived(mv, (v) => withUnit(fmtNum(v, d), unit));
  useEffect(() => {
    if (!revealed) return;
    return tween(mv, value, duration, reduced);
  }, [revealed, value, duration, reduced, mv]);
  if (!revealed)
    return (
      <span className={className} style={style}>
        {placeholder}
      </span>
    );
  return (
    <motion.span className={clsx("tabular-nums", className)} style={style}>
      {txt}
    </motion.span>
  );
}

type ChartProps = {
  card: VizCardSpec;
  spoken: string;
  done: boolean;
  onAsk?: (q: string) => void;
  onAll: () => void;
  reduced: boolean;
};

const ask = (onAsk: ((q: string) => void) | undefined, label: string) => () => onAsk?.(`Tell me more about ${label}`);
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, Math.max(1, n - 1)) + "…" : s);

/* ────────────────────────────────────────────────────────────────────────── */
/* Bars (extruded 3D)                                                          */
/* ────────────────────────────────────────────────────────────────────────── */

function Bar3D(p: {
  i: number;
  x: number;
  base: number;
  bw: number;
  dx: number;
  dy: number;
  target: number;
  value: number;
  tone: ToneKey;
  uid: string;
  unit?: string;
  revealed: boolean;
  glow: boolean;
  reduced: boolean;
  onClick?: () => void;
}) {
  const { x, base, bw, dx, dy, target, value, tone, uid, revealed, reduced } = p;
  const h = useMotionValue(0);
  const [burst, setBurst] = useState(false);
  const finished = useRef(false);
  const geo = useRef({ x, base, bw, dx, dy, target, value });
  geo.current = { x, base, bw, dx, dy, target, value };

  useEffect(() => {
    if (!revealed) return;
    if (finished.current) {
      h.set(target);
      return;
    }
    return tween(h, target, 1.25 + Math.min(0.5, target / 800), reduced, {
      onComplete: () => {
        finished.current = true;
        if (!reduced) setBurst(true);
      },
    });
  }, [revealed, target, reduced, h]);

  useEffect(() => {
    if (!burst) return;
    const t = window.setTimeout(() => setBurst(false), 900);
    return () => window.clearTimeout(t);
  }, [burst]);

  const front = useDerived(h, (v) => {
    const g = geo.current;
    return `M${g.x} ${g.base}L${g.x + g.bw} ${g.base}L${g.x + g.bw} ${g.base - v}L${g.x} ${g.base - v}Z`;
  });
  const topFace = useDerived(h, (v) => {
    const g = geo.current;
    const y = g.base - v;
    return `M${g.x} ${y}L${g.x + g.dx} ${y - g.dy}L${g.x + g.bw + g.dx} ${y - g.dy}L${g.x + g.bw} ${y}Z`;
  });
  const side = useDerived(h, (v) => {
    const g = geo.current;
    const r = g.x + g.bw;
    return `M${r} ${g.base}L${r + g.dx} ${g.base - g.dy}L${r + g.dx} ${g.base - v - g.dy}L${r} ${g.base - v}Z`;
  });
  const labelY = useDerived(h, (v) => geo.current.base - v - geo.current.dy - 8);
  const d = decimalsFor(value);
  const u = shortUnit(p.unit);
  const labelTxt = useDerived(h, (v) => {
    const g = geo.current;
    const val = g.target > 0 ? (v / g.target) * g.value : 0;
    return withUnit(Math.abs(g.value) >= 1e5 ? compact(val) : fmtNum(val, d), u);
  });
  const c = TONES[tone];
  const cx = x + bw / 2 + dx / 2;

  return (
    <g
      onClick={p.onClick}
      style={{ cursor: p.onClick ? "pointer" : undefined }}
      className="vs-bar"
      role={p.onClick ? "button" : undefined}
      aria-label={`${value}`}
    >
      {/* placeholder */}
      <motion.rect
        x={x}
        y={base - target}
        width={bw}
        height={Math.max(0, target)}
        rx={3}
        fill="rgba(148,163,184,0.07)"
        stroke="#94a3b8"
        strokeWidth={1}
        strokeDasharray="4 4"
        initial={false}
        animate={{ opacity: revealed ? 0 : 0.75 }}
        transition={{ duration: 0.5 }}
      />
      {revealed && (
        <>
          <ellipse cx={cx} cy={base + 3} rx={bw * 0.75} ry={4} fill={c.base} opacity={0.14} />
          <motion.path d={side} fill={c.dark} />
          <motion.path d={front} fill={`url(#${uid}-f-${tone})`} />
          <motion.path d={topFace} fill={c.top} stroke="rgba(255,255,255,0.7)" strokeWidth={0.6} />
          <motion.text
            x={cx}
            y={labelY}
            textAnchor="middle"
            className="tabular-nums"
            fontSize={12}
            fontWeight={700}
            fill={c.dark}
            style={{ filter: `drop-shadow(0 0 ${p.glow ? 8 : 4}px ${c.light}${p.glow ? "" : "99"})` }}
          >
            {labelTxt}
          </motion.text>
        </>
      )}
      {burst &&
        Array.from({ length: 9 }, (_, k) => {
          const a = (k / 9) * Math.PI * 2 - Math.PI / 2;
          const y0 = base - target - dy;
          return (
            <motion.circle
              key={k}
              initial={{ cx, cy: y0, opacity: 1, r: 2.4 }}
              animate={{ cx: cx + Math.cos(a) * 22, cy: y0 + Math.sin(a) * 16 - 6, opacity: 0, r: 0.6 }}
              transition={{ duration: 0.75, ease: EASE_OUT_CUBIC }}
              fill={k % 2 ? c.light : "#fde68a"}
            />
          );
        })}
    </g>
  );
}

function BarsChart({ card, spoken, done, onAsk, onAll, reduced }: ChartProps) {
  const items = card.items;
  const rv = useReveal(items, spoken, done, { onAll });
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const uid = useUid();
  const n = Math.max(1, items.length);
  const max = Math.max(0, ...items.map((i) => i.value));
  const ticks = niceTicks(0, max || 1, 4);
  const top = ticks[ticks.length - 1] || 1;
  const crowded = n > 7 || (w - 72) / n < 66;
  const pad = { l: 46, r: 24, t: 30, b: crowded ? 74 : 30 };
  const iw = Math.max(10, w - pad.l - pad.r);
  const ih = Math.max(10, h - pad.t - pad.b);
  const slot = iw / n;
  const bw = Math.min(58, slot * 0.56);
  const dx = Math.min(14, bw * 0.32);
  const dy = dx * 0.62;
  const base = pad.t + ih;
  const tonesUsed = Array.from(new Set(items.map((it) => toneOf(it))));
  const maxChars = crowded ? 16 : Math.max(4, Math.floor(slot / 6.6));

  return (
    <div ref={ref} className="relative h-full w-full min-h-0">
      {w > 0 && h > 0 && (
        <svg width={w} height={h} className="block overflow-visible">
          <defs>
            {tonesUsed.map((t) => (
              <linearGradient key={t} id={`${uid}-f-${t}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={TONES[t].light} />
                <stop offset="100%" stopColor={TONES[t].base} />
              </linearGradient>
            ))}
            <linearGradient id={`${uid}-floor`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0e9f6e" stopOpacity={0.08} />
              <stop offset="100%" stopColor="#2563eb" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          {/* floor */}
          <path
            d={`M${pad.l} ${base}L${pad.l + dx} ${base - dy}L${pad.l + iw + dx} ${base - dy}L${pad.l + iw} ${base}Z`}
            fill={`url(#${uid}-floor)`}
          />
          {ticks.map((t) => {
            const y = base - (t / top) * ih;
            return (
              <g key={t}>
                <line
                  x1={pad.l}
                  x2={pad.l + iw + dx}
                  y1={y - (t === 0 ? 0 : dy)}
                  y2={y - (t === 0 ? 0 : dy)}
                  stroke={t === 0 ? "#94a3b8" : "#cbd5e1"}
                  strokeWidth={t === 0 ? 1.2 : 1}
                  strokeDasharray={t === 0 ? undefined : "2 5"}
                />
                <text x={pad.l - 8} y={y - (t === 0 ? 0 : dy) + 4} textAnchor="end" fontSize={10.5} fill="#64748b" className="tabular-nums">
                  {compact(t)}
                </text>
              </g>
            );
          })}
          {items.map((it, i) => {
            const x = pad.l + slot * i + (slot - bw - dx) / 2;
            const target = (Math.max(0, it.value) / top) * ih;
            return (
              <Bar3D
                key={i}
                i={i}
                x={x}
                base={base}
                bw={bw}
                dx={dx}
                dy={dy}
                target={target}
                value={it.value}
                tone={toneOf(it)}
                uid={uid}
                unit={it.unit ?? card.unit}
                revealed={rv.revealed[i]}
                glow={rv.lastNamed === i}
                reduced={reduced}
                onClick={onAsk ? ask(onAsk, it.label) : undefined}
              />
            );
          })}
          {items.map((it, i) => {
            const cx = pad.l + slot * i + slot / 2;
            const lab = clip(it.label, maxChars);
            return crowded ? (
              <text
                key={`l${i}`}
                transform={`translate(${cx},${base + 14}) rotate(-35)`}
                textAnchor="end"
                fontSize={10.5}
                fill={rv.revealed[i] ? "#0b1220" : "#94a3b8"}
                fontWeight={rv.lastNamed === i ? 700 : 500}
              >
                <title>{it.label}</title>
                {lab}
              </text>
            ) : (
              <text
                key={`l${i}`}
                x={cx}
                y={base + 18}
                textAnchor="middle"
                fontSize={11}
                fill={rv.revealed[i] ? "#0b1220" : "#94a3b8"}
                fontWeight={rv.lastNamed === i ? 700 : 500}
              >
                <title>{it.label}</title>
                {lab}
              </text>
            );
          })}
        </svg>
      )}
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Race (ranked horizontal bars)                                               */
/* ────────────────────────────────────────────────────────────────────────── */

function RaceChart({ card, spoken, done, onAsk, onAll, reduced }: ChartProps) {
  const items = card.items;
  const order = useMemo(
    () => items.map((it, i) => ({ it, i })).sort((a, b) => b.it.value - a.it.value).map((e) => e.i),
    [items],
  );
  const rv = useReveal(items, spoken, done, { onAll, order, stagger: 120 });
  const max = Math.max(1e-9, ...items.map((i) => i.value));
  return (
    <div className="flex h-full min-h-0 flex-col justify-center gap-[3%] overflow-hidden px-1 py-1">
      {order.map((idx, rank) => {
        const it = items[idx];
        const tone = TONES[toneOf(it)];
        const on = rv.revealed[idx];
        const named = rv.lastNamed === idx;
        return (
          <div
            key={idx}
            onClick={onAsk ? ask(onAsk, it.label) : undefined}
            className={clsx(
              "grid min-h-0 flex-1 basis-0 grid-cols-[26px_minmax(0,9.5rem)_minmax(0,1fr)_auto] items-center gap-2.5 rounded-xl px-2 transition-[background,box-shadow] duration-500",
              onAsk && "cursor-pointer hover:bg-white/70",
              named && "bg-white/80",
            )}
            style={{
              maxHeight: 46,
              boxShadow: named ? `0 0 0 1px ${tone.base}55, 0 6px 22px -6px ${tone.base}66` : undefined,
            }}
          >
            <span
              className="grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold tabular-nums"
              style={{
                background: rank < 3 && on ? tone.base : "#e2e8f0",
                color: rank < 3 && on ? "#fff" : "#475569",
              }}
            >
              {rank + 1}
            </span>
            <span className={clsx("truncate text-[12.5px] font-medium", on ? "text-[#0b1220]" : "text-slate-400")} title={it.label}>
              {it.label}
            </span>
            <div className="relative h-[60%] max-h-5 min-h-2 overflow-hidden rounded-full bg-slate-200/70">
              <motion.div
                className="absolute inset-y-0 left-0 rounded-full"
                style={{
                  background: `linear-gradient(90deg, ${tone.light}, ${tone.base})`,
                  boxShadow: named ? `0 0 14px ${tone.light}` : undefined,
                }}
                initial={{ width: "0%" }}
                animate={{ width: on ? `${(Math.max(0, it.value) / max) * 100}%` : "0%" }}
                transition={reduced ? { duration: 0 } : { duration: 1.2, ease: EASE_OUT_CUBIC }}
              />
            </div>
            <CountUp
              value={it.value}
              revealed={on}
              unit={it.unit ?? card.unit}
              reduced={reduced}
              className="min-w-[3.5rem] text-right text-[13px] font-bold text-[#0b1220]"
            />
          </div>
        );
      })}
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Line                                                                         */
/* ────────────────────────────────────────────────────────────────────────── */

function LineChartView({ card, spoken, done, onAsk, onAll, reduced }: ChartProps) {
  const items = card.items;
  const rv = useReveal(items, spoken, done, { onAll });
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const uid = useUid();
  const n = items.length;
  const vals = items.map((i) => i.value);
  const vmax = n ? Math.max(...vals) : 1;
  const vmin = n ? Math.min(...vals) : 0;
  const lo0 = vmin >= 0 && vmin < vmax * 0.5 ? 0 : vmin - (vmax - vmin) * 0.15;
  const ticks = niceTicks(lo0, vmax, 4);
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const pad = { l: 50, r: 22, t: 26, b: 30 };
  const iw = Math.max(10, w - pad.l - pad.r);
  const ih = Math.max(10, h - pad.t - pad.b);
  const base = pad.t + ih;
  const yOf = (v: number) => base - ((v - lo) / (hi - lo || 1)) * ih;
  const pts = items.map((it, i) => ({ x: pad.l + (n <= 1 ? iw / 2 : (i * iw) / (n - 1)), y: yOf(it.value), v: it.value }));
  const ptsRef = useRef(pts);
  ptsRef.current = pts;
  const baseRef = useRef(base);
  baseRef.current = base;

  let F = -1;
  rv.revealed.forEach((r, i) => {
    if (r) F = Math.max(F, i);
  });
  const reach = useMotionValue(-1);
  useEffect(() => {
    if (F < 0) return;
    const from = Math.max(0, reach.get());
    if (reach.get() < 0) reach.set(0);
    return tween(reach, F, Math.min(2, 0.7 + (F - from) * 0.12), reduced);
  }, [F, reduced, reach]);

  const at = (r: number) => {
    const P = ptsRef.current;
    if (!P.length || r < 0) return null;
    const k = Math.min(P.length - 1, Math.floor(r));
    const f = r - k;
    if (f <= 0 || k + 1 >= P.length) return P[k];
    const a = P[k];
    const b = P[k + 1];
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, v: a.v + (b.v - a.v) * f };
  };
  const linePath = (r: number) => {
    const P = ptsRef.current;
    if (!P.length || r < 0) return "";
    const k = Math.min(P.length - 1, Math.floor(r));
    const seg = P.slice(0, k + 1);
    const head = at(r);
    if (head && head !== P[k]) seg.push(head);
    return seg.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("");
  };
  const lineD = useDerived(reach, linePath);
  const areaD = useDerived(reach, (r) => {
    const d = linePath(r);
    const head = at(r);
    const P = ptsRef.current;
    if (!d || !head) return "";
    return `${d}L${head.x} ${baseRef.current}L${P[0].x} ${baseRef.current}Z`;
  });
  const headX = useDerived(reach, (r) => at(r)?.x ?? 0);
  const headY = useDerived(reach, (r) => at(r)?.y ?? 0);
  const headTxt = useDerived(reach, (r) => {
    const v = at(r)?.v ?? 0;
    return withUnit(Math.abs(vmax) >= 1e5 ? compact(v) : fmtNum(v, decimalsFor(vmax)), shortUnit(card.unit));
  });
  const headLabelY = useDerived(reach, (r) => (at(r)?.y ?? 0) - 14);

  const iMax = vals.indexOf(vmax);
  const iMin = vals.indexOf(vmin);
  const step = Math.max(1, Math.ceil(n / Math.max(1, iw / 64)));
  const unitSuffix = splitUnit(card.unit);

  return (
    <div ref={ref} className="relative h-full w-full min-h-0">
      {w > 0 && h > 0 && (
        <svg width={w} height={h} className="block overflow-visible">
          <defs>
            <linearGradient id={`${uid}-area`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#14b8a6" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#14b8a6" stopOpacity={0} />
            </linearGradient>
            <linearGradient id={`${uid}-stroke`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#0e9f6e" />
              <stop offset="100%" stopColor="#2563eb" />
            </linearGradient>
            <filter id={`${uid}-glow`} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3.2" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={pad.l + iw} y1={yOf(t)} y2={yOf(t)} stroke="#cbd5e1" strokeDasharray={t === lo ? undefined : "2 5"} />
              <text x={pad.l - 8} y={yOf(t) + 4} textAnchor="end" fontSize={10.5} fill="#64748b" className="tabular-nums">
                {unitSuffix.pre}
                {compact(t)}
                {unitSuffix.post === "%" ? "%" : unitSuffix.post && unitSuffix.post.length <= 3 ? ` ${unitSuffix.post}` : ""}
              </text>
            </g>
          ))}
          {items.map((it, i) =>
            i % step === 0 || i === n - 1 ? (
              <text
                key={`x${i}`}
                x={pts[i].x}
                y={base + 18}
                textAnchor="middle"
                fontSize={10.5}
                fill={rv.revealed[i] ? "#334155" : "#94a3b8"}
              >
                {clip(it.label, 10)}
              </text>
            ) : null,
          )}
          <motion.path d={areaD} fill={`url(#${uid}-area)`} />
          <motion.path
            d={lineD}
            fill="none"
            stroke={`url(#${uid}-stroke)`}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
            filter={`url(#${uid}-glow)`}
          />
          {/* extremes */}
          {[
            { i: iMax, c: "#f59e0b" },
            { i: iMin, c: "#06b6d4" },
          ].map(({ i, c }) =>
            i >= 0 && F >= i && (c === "#f59e0b" || iMin !== iMax) ? (
              <motion.circle
                key={`${c}`}
                cx={pts[i].x}
                cy={pts[i].y}
                fill="none"
                stroke={c}
                strokeWidth={2.2}
                initial={{ r: 0, opacity: 0 }}
                animate={{ r: 9, opacity: 1 }}
                transition={{ duration: reduced ? 0 : 0.6, delay: reduced ? 0 : 0.5 }}
                style={{ filter: `drop-shadow(0 0 6px ${c})` }}
              />
            ) : null,
          )}
          {pts.map((p, i) => (
            <circle
              key={`p${i}`}
              cx={p.x}
              cy={p.y}
              r={rv.revealed[i] ? 3.2 : 0}
              fill="#fff"
              stroke="#0e9f6e"
              strokeWidth={1.8}
              style={{ transition: "r .4s" }}
            />
          ))}
          {onAsk &&
            pts.map((p, i) => (
              <circle key={`h${i}`} cx={p.x} cy={p.y} r={14} fill="transparent" style={{ cursor: "pointer" }} onClick={ask(onAsk, items[i].label)}>
                <title>
                  {items[i].label}: {fmtNum(items[i].value, decimalsFor(items[i].value))}
                </title>
              </circle>
            ))}
          {F >= 0 && (
            <g pointerEvents="none">
              <motion.circle cx={headX} cy={headY} r={11} fill="#14b8a6" opacity={0.18} className={reduced ? undefined : "vs-pulse"} />
              <motion.circle cx={headX} cy={headY} r={5.5} fill="#fff" stroke="#0e9f6e" strokeWidth={3} style={{ filter: "drop-shadow(0 0 6px #34d399)" }} />
              <motion.text x={headX} y={headLabelY} textAnchor="middle" fontSize={12} fontWeight={700} fill="#06734f" className="tabular-nums">
                {headTxt}
              </motion.text>
            </g>
          )}
        </svg>
      )}
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Donut                                                                        */
/* ────────────────────────────────────────────────────────────────────────── */

function arcPath(cx: number, cy: number, R: number, r: number, a0: number, a1: number): string {
  let sweep = a1 - a0;
  if (sweep < 0.0005) return "";
  if (sweep > Math.PI * 2 - 0.0002) sweep = Math.PI * 2 - 0.0002;
  const e = a0 + sweep;
  const large = sweep > Math.PI ? 1 : 0;
  const P = (rad: number, a: number) => `${(cx + rad * Math.cos(a)).toFixed(2)} ${(cy + rad * Math.sin(a)).toFixed(2)}`;
  return `M${P(R, a0)}A${R} ${R} 0 ${large} 1 ${P(R, e)}L${P(r, e)}A${r} ${r} 0 ${large} 0 ${P(r, a0)}Z`;
}

function DonutSeg(p: {
  cx: number;
  cy: number;
  R: number;
  r: number;
  a0: number;
  a1: number;
  fill: string;
  revealed: boolean;
  reduced: boolean;
  lift?: boolean;
  onClick?: () => void;
  title?: string;
}) {
  const prog = useMotionValue(0);
  const geo = useRef(p);
  geo.current = p;
  useEffect(() => {
    if (!p.revealed) return;
    return tween(prog, 1, 1.3, p.reduced);
  }, [p.revealed, p.reduced, prog]);
  const d = useDerived(prog, (t) => {
    const g = geo.current;
    return arcPath(g.cx, g.cy, g.R, g.r, g.a0, g.a0 + (g.a1 - g.a0) * t);
  });
  return (
    <motion.path
      d={d}
      fill={p.fill}
      onClick={p.onClick}
      className={p.onClick ? "vs-seg" : undefined}
      style={{ cursor: p.onClick ? "pointer" : undefined, filter: p.lift ? `drop-shadow(0 0 8px ${p.fill})` : undefined }}
    >
      {p.title && <title>{p.title}</title>}
    </motion.path>
  );
}

function DonutChart({ card, spoken, done, onAsk, onAll, reduced }: ChartProps) {
  const items = card.items;
  const rv = useReveal(items, spoken, done, { onAll });
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const [outerRef, outer] = useSize<HTMLDivElement>();
  const total = items.reduce((a, b) => a + Math.max(0, b.value), 0) || 1;
  const revealedSum = items.reduce((a, b, i) => a + (rv.revealed[i] ? Math.max(0, b.value) : 0), 0);
  const tones = items.map((it, i) => (it.tone ? toneOf(it) : DONUT_CYCLE[i % DONUT_CYCLE.length]));
  const depth = 9;
  const size = Math.max(40, Math.min(w, h - depth - 6));
  const R = size / 2 - 4;
  const r = R * 0.62;
  const cx = w / 2;
  const cy = (h - depth) / 2;
  const segs: { a0: number; a1: number }[] = [];
  let acc = -Math.PI / 2;
  const gap = items.length > 1 ? 0.014 : 0;
  for (const it of items) {
    const sw = (Math.max(0, it.value) / total) * Math.PI * 2;
    segs.push({ a0: acc + gap / 2, a1: acc + sw - gap / 2 });
    acc += sw;
  }
  const row = outer.w >= 440;
  const d = decimalsFor(total);

  return (
    <div ref={outerRef} className={clsx("flex h-full min-h-0 gap-4", row ? "flex-row items-center" : "flex-col")}>
      <div ref={ref} className={clsx("relative min-h-0 min-w-0", row ? "h-full flex-[1.1]" : "flex-1")}>
        {w > 0 && h > 0 && (
          <>
            <svg width={w} height={h} className="block overflow-visible">
              <ellipse cx={cx} cy={cy + depth + R * 0.9} rx={R * 0.85} ry={R * 0.12} fill="#0b1220" opacity={0.07} />
              {[depth, depth * 0.66, depth * 0.33].map((off) =>
                items.map((it, i) => (
                  <DonutSeg
                    key={`s${off}-${i}`}
                    cx={cx}
                    cy={cy + off}
                    R={R}
                    r={r}
                    a0={segs[i].a0}
                    a1={segs[i].a1}
                    fill={TONES[tones[i]].dark}
                    revealed={rv.revealed[i]}
                    reduced={reduced}
                  />
                )),
              )}
              <circle cx={cx} cy={cy} r={(R + r) / 2} fill="none" stroke="#e2e8f0" strokeWidth={R - r} strokeDasharray="3 5" opacity={0.6} />
              {items.map((it, i) => (
                <DonutSeg
                  key={`t${i}`}
                  cx={cx}
                  cy={cy}
                  R={R}
                  r={r}
                  a0={segs[i].a0}
                  a1={segs[i].a1}
                  fill={TONES[tones[i]].base}
                  revealed={rv.revealed[i]}
                  reduced={reduced}
                  lift={rv.lastNamed === i}
                  onClick={onAsk ? ask(onAsk, it.label) : undefined}
                  title={`${it.label}: ${fmtNum(it.value, decimalsFor(it.value))}`}
                />
              ))}
              <circle cx={cx} cy={cy} r={r - 1} fill="rgba(255,255,255,0.78)" />
            </svg>
            <div className="pointer-events-none absolute grid place-items-center text-center" style={{ left: cx - r, top: cy - r, width: r * 2, height: r * 2 }}>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">Total</div>
                <CountUp
                  value={revealedSum}
                  decimals={d}
                  unit={shortUnit(card.unit)}
                  reduced={reduced}
                  duration={1}
                  className="block font-bold leading-tight text-[#0b1220]"
                  style={{ fontSize: Math.max(14, Math.min(30, r * 0.38)) }}
                />
              </div>
            </div>
          </>
        )}
      </div>
      <div className={clsx("min-h-0 overflow-auto", row ? "flex-1" : "max-h-[40%]")}>
        <ul className="flex flex-col gap-1">
          {items.map((it, i) => {
            const on = rv.revealed[i];
            const t = TONES[tones[i]];
            return (
              <li
                key={i}
                onClick={onAsk ? ask(onAsk, it.label) : undefined}
                className={clsx(
                  "grid grid-cols-[10px_minmax(0,1fr)_auto_auto] items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] transition-all duration-500",
                  onAsk && "cursor-pointer hover:bg-white",
                )}
                style={{ opacity: on ? 1 : 0.38, background: on ? t.tint : "transparent", boxShadow: rv.lastNamed === i ? `inset 0 0 0 1px ${t.base}55` : undefined }}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: t.base, boxShadow: on ? `0 0 8px ${t.light}` : undefined }} />
                <span className="truncate font-medium text-[#0b1220]" title={it.label}>
                  {it.label}
                </span>
                <CountUp value={it.value} revealed={on} unit={shortUnit(it.unit ?? card.unit)} reduced={reduced} className="font-semibold text-[#0b1220]" />
                <span className="w-11 text-right text-[11.5px] font-semibold tabular-nums" style={{ color: t.dark }}>
                  {on ? `${fmtNum((Math.max(0, it.value) / total) * 100, 1)}%` : "—"}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Tiles & KPI                                                                  */
/* ────────────────────────────────────────────────────────────────────────── */

function TilesChart({ card, spoken, done, onAsk, onAll, reduced }: ChartProps) {
  const items = card.items;
  const rv = useReveal(items, spoken, done, { onAll });
  const n = items.length;
  const cols = n <= 1 ? 1 : n === 2 ? 2 : n === 3 ? 3 : n === 4 ? 2 : 4;
  return (
    <div className="grid h-full min-h-0 auto-rows-fr gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}>
      {items.map((it, i) => {
        const t = TONES[toneOf(it, "info")];
        const on = rv.revealed[i];
        const { pre, post } = splitUnit(it.unit ?? card.unit);
        return (
          <motion.button
            type="button"
            key={i}
            onClick={onAsk ? ask(onAsk, it.label) : undefined}
            disabled={!onAsk}
            className="relative flex min-h-0 flex-col justify-center overflow-hidden rounded-2xl border pl-5 pr-3 py-2 text-left disabled:cursor-default"
            style={{ background: t.tint, borderColor: `${t.base}22` }}
            initial={false}
            animate={{ scale: on ? 1 : 0.97, boxShadow: on ? `0 10px 26px -14px ${t.base}aa` : "0 0 0 0 rgba(0,0,0,0)" }}
            transition={{ duration: reduced ? 0 : 0.6, ease: EASE_OUT_CUBIC }}
            whileHover={onAsk && !reduced ? { y: -2 } : undefined}
          >
            <span className="absolute inset-y-2 left-2 w-[4px] rounded-full" style={{ background: `linear-gradient(${t.light}, ${t.base})` }} />
            <div className="flex items-baseline gap-1 leading-none" style={{ color: t.dark }}>
              {pre && <span className="text-[20px] font-semibold">{pre}</span>}
              <CountUp value={it.value} revealed={on} reduced={reduced} className="text-[clamp(20px,2.2vw,36px)] font-bold tracking-tight" />
              {post && on && <span className="text-[14px] font-semibold opacity-80">{post}</span>}
            </div>
            <div className="mt-1.5 truncate text-[12px] font-medium text-slate-600" title={it.label}>
              {it.label}
            </div>
          </motion.button>
        );
      })}
    </div>
  );
}

function KpiChart({ card, spoken, done, onAll, reduced }: ChartProps) {
  const items = card.items.slice(0, 1);
  const rv = useReveal(items, spoken, done, { onAll });
  const it = items[0];
  if (!it) return <div />;
  const t = TONES[toneOf(it, "ok")];
  const { pre, post } = splitUnit(it.unit ?? card.unit);
  return (
    <div className="flex h-full min-h-0 flex-col items-center justify-center text-center">
      <div className="flex items-baseline gap-1.5" style={{ color: t.dark, filter: `drop-shadow(0 0 18px ${t.light}66)` }}>
        {pre && <span className="text-[32px] font-semibold">{pre}</span>}
        <CountUp value={it.value} revealed={rv.revealed[0]} reduced={reduced} duration={1.8} className="text-[64px] font-extrabold leading-none tracking-tight" />
        {post && <span className="text-[20px] font-semibold opacity-80">{post}</span>}
      </div>
      <div className="mt-3 text-[13px] font-medium text-slate-600">{it.label}</div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Map — hex-tile cartogram                                                    */
/* ────────────────────────────────────────────────────────────────────────── */

const MAP_LO = "#e6f6ef";
const MAP_HI = "#047857";

function hexPts(cx: number, cy: number, r: number): [number, number][] {
  const out: [number, number][] = [];
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 180) * (60 * k - 90);
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out; // T, UR, LR, B, LL, UL
}
const ptsToD = (p: [number, number][]) => p.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("") + "Z";

function MapChart({ card, spoken, done, onAsk, onAll, reduced }: ChartProps) {
  const items = card.items;
  const rv = useReveal(items, spoken, done, { onAll, stagger: 0 });
  const [outerRef, outer] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const wide = outer.w >= 600;
  const aw = Math.max(10, outer.w - (wide ? 236 : 0));
  const ah = Math.max(10, outer.h - (wide ? 0 : 46));

  const valid = items.map((it) => typeof it.col === "number" && typeof it.row === "number");
  const cs = items.filter((_, i) => valid[i]).map((it) => it.col as number);
  const rs = items.filter((_, i) => valid[i]).map((it) => it.row as number);
  const minC = cs.length ? Math.min(...cs) : 0;
  const maxC = cs.length ? Math.max(...cs) : 0;
  const minR = rs.length ? Math.min(...rs) : 0;
  const maxR = rs.length ? Math.max(...rs) : 0;
  const cols = maxC - minC + 1;
  const rows = maxR - minR + 1;
  const chipPad = 30;
  const r0 = Math.min((aw - 8) / ((cols + 0.5) * SQ3), (ah - 16 - chipPad - 6) / ((rows - 1) * 1.5 + 2));
  const r = Math.max(6, r0);
  const depth = Math.min(16, r * 0.45);
  const W = SQ3 * r;
  const gridW = (cols + 0.5) * W;
  const gridH = ((rows - 1) * 1.5 + 2) * r + depth;
  const ox = (aw - gridW) / 2 + W / 2;
  const oy = chipPad + Math.max(0, (ah - chipPad - gridH) / 2) + r;

  const vals = items.map((i) => i.value);
  const vmax = vals.length ? Math.max(...vals) : 1;
  const vmin = vals.length ? Math.min(...vals) : 0;
  const tOf = (v: number) => Math.sqrt(Math.max(0, (v - vmin) / (vmax - vmin || 1)));
  const fillOf = (v: number) => mixHex(MAP_LO, MAP_HI, tOf(v));

  const centers = items.map((it) => {
    const c = (it.col ?? 0) - minC;
    const rr = it.row ?? 0;
    return { x: ox + c * W + (Math.abs(rr) % 2 === 1 ? W / 2 : 0), y: oy + (rr - minR) * 1.5 * r };
  });
  const iTop = vals.indexOf(vmax);
  const ranked = items.map((_, i) => i).sort((a, b) => items[b].value - items[a].value);
  const top5 = new Set(ranked.slice(0, 5));
  const drawOrder = items
    .map((_, i) => i)
    .filter((i) => valid[i])
    .sort((a, b) => (items[a].row ?? 0) - (items[b].row ?? 0) || (items[a].col ?? 0) - (items[b].col ?? 0));
  const total = items.reduce((a, b) => a + b.value, 0);
  const revealedTotal = items.reduce((a, b, i) => a + (rv.revealed[i] ? b.value : 0), 0);
  const unit = card.unit;
  const fs = Math.max(8, Math.min(13, r * 0.34));

  const delayOf = (i: number) => {
    if (reduced || iTop < 0) return 0;
    const a = centers[i];
    const b = centers[iTop];
    return Math.min(1.1, (Math.hypot(a.x - b.x, a.y - b.y) / W) * 0.085);
  };
  const extras = (it: VizItem) =>
    Object.entries(it).filter(([k, v]) => typeof v === "number" && !["value", "col", "row"].includes(k)) as [string, number][];

  const hv = hover != null ? items[hover] : null;

  return (
    <div ref={outerRef} className={clsx("flex h-full min-h-0 gap-3", wide ? "flex-row" : "flex-col")}>
      <div className="relative min-h-0 min-w-0 flex-1">
        {aw > 10 && ah > 10 && (
          <svg width={aw} height={ah} className="block overflow-visible" onPointerLeave={() => setHover(null)}>
            {/* ghost outline of the state */}
            {drawOrder.map((i) => (
              <path
                key={`g${i}`}
                d={ptsToD(hexPts(centers[i].x, centers[i].y + depth * 0.5, r * 0.92))}
                fill="rgba(148,163,184,0.06)"
                stroke="#cbd5e1"
                strokeDasharray="3 4"
              />
            ))}
            {drawOrder.map((i) => {
              const it = items[i];
              const { x, y } = centers[i];
              const P = hexPts(x, y, r * 0.93);
              const [T, UR, LR, B, LL, UL] = P;
              const sideD = ptsToD([T, UR, [LR[0], LR[1] + depth], [B[0], B[1] + depth], [LL[0], LL[1] + depth], UL]);
              const fill = fillOf(it.value);
              const side = mixRgb(fill, "#022c22", 0.38);
              const tt = tOf(it.value);
              const on = rv.revealed[i];
              const isHover = hover === i;
              return (
                <motion.g
                  key={i}
                  initial={{ opacity: 0, y: 26 }}
                  animate={on ? { opacity: 1, y: 0 } : { opacity: 0, y: 26 }}
                  transition={reduced ? { duration: 0 } : { duration: 0.75, delay: delayOf(i), ease: EASE_BACK }}
                  onPointerEnter={() => setHover(i)}
                  onClick={onAsk ? ask(onAsk, it.label) : undefined}
                  style={{ cursor: onAsk ? "pointer" : "default" }}
                >
                  <g style={{ transform: isHover ? "translateY(-5px)" : "translateY(0px)", transition: "transform .25s ease" }}>
                    <path d={sideD} fill={side} />
                    <path
                      d={ptsToD(P)}
                      fill={fill}
                      stroke={isHover ? "#0b1220" : "rgba(255,255,255,0.9)"}
                      strokeWidth={isHover ? 1.6 : 1.2}
                      style={{ filter: isHover ? "drop-shadow(0 6px 10px rgba(4,120,87,.35))" : undefined }}
                    />
                    <path d={ptsToD(hexPts(x, y - r * 0.1, r * 0.62))} fill="#fff" opacity={0.08} />
                    <text
                      x={x}
                      y={y + fs * 0.36}
                      textAnchor="middle"
                      fontSize={fs}
                      fontWeight={700}
                      fill={tt > 0.55 ? "#ffffff" : "#065f46"}
                      pointerEvents="none"
                      style={{ letterSpacing: "0.02em" }}
                    >
                      {(it.code ?? it.label.replace(NON_WORD, "").slice(0, 4)).toUpperCase()}
                    </text>
                  </g>
                </motion.g>
              );
            })}
            {iTop >= 0 && valid[iTop] && rv.revealed[iTop] && (
              <path
                d={ptsToD(hexPts(centers[iTop].x, centers[iTop].y, r * 1.08))}
                fill="none"
                stroke="#0e9f6e"
                strokeWidth={2.2}
                className={reduced ? undefined : "vs-breathe"}
                pointerEvents="none"
                style={{ filter: "drop-shadow(0 0 6px #34d399)" }}
              />
            )}
            {ranked
              .filter((i) => top5.has(i) && valid[i] && rv.revealed[i])
              .map((i) => {
                const it = items[i];
                const txt = `${it.label} ${fmtNum(it.value, decimalsFor(it.value))}`;
                const tw = txt.length * 6.1 + 18;
                const cx = Math.min(aw - tw / 2 - 2, Math.max(tw / 2 + 2, centers[i].x));
                const cy = centers[i].y - r - 8;
                return (
                  <motion.g
                    key={`c${i}`}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: hover != null && hover !== i ? 0.35 : 1, y: 0 }}
                    transition={{ duration: reduced ? 0 : 0.5, delay: reduced ? 0 : delayOf(i) + 0.55 }}
                    pointerEvents="none"
                  >
                    <line x1={centers[i].x} x2={centers[i].x} y1={cy} y2={centers[i].y - r * 0.6} stroke="#047857" strokeWidth={1} opacity={0.5} />
                    <rect x={cx - tw / 2} y={cy - 19} width={tw} height={19} rx={9.5} fill="rgba(255,255,255,0.94)" stroke="#a7f3d0" style={{ filter: "drop-shadow(0 4px 8px rgba(4,120,87,.18))" }} />
                    <text x={cx} y={cy - 5.5} textAnchor="middle" fontSize={10.5} fontWeight={600} fill="#0b1220" className="tabular-nums">
                      {txt}
                    </text>
                  </motion.g>
                );
              })}
          </svg>
        )}
        <AnimatePresence>
          {hv && hover != null && (
            <motion.div
              key="tip"
              className="pointer-events-none absolute z-10 min-w-[150px] rounded-xl border border-white/80 bg-white/95 px-3 py-2 text-[12px] shadow-[0_12px_30px_-12px_rgba(11,18,32,.35)] backdrop-blur"
              style={{ left: Math.min(aw - 80, Math.max(80, centers[hover].x)), top: centers[hover].y - r - 10, x: "-50%", y: "-100%" }}
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              transition={{ duration: 0.15 }}
            >
              <div className="font-semibold text-[#0b1220]">{hv.label}</div>
              <div className="mt-0.5 flex justify-between gap-4 tabular-nums">
                <span className="text-slate-500">{card.title.length < 22 ? card.title : "Value"}</span>
                <span className="font-bold text-[#047857]">{withUnit(fmtNum(hv.value, decimalsFor(hv.value)), unit)}</span>
              </div>
              {extras(hv).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 tabular-nums">
                  <span className="capitalize text-slate-500">{k.replace(/_/g, " ")}</span>
                  <span className="font-semibold text-[#0b1220]">{fmtNum(v, decimalsFor(v))}</span>
                </div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {wide ? (
        <aside className="flex w-[224px] shrink-0 flex-col gap-3 overflow-hidden rounded-2xl border border-white/70 bg-white/60 p-3">
          <div className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#0e9f6e]">Top districts</div>
          <ol className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-auto">
            {ranked.slice(0, 8).map((i, k) => {
              const it = items[i];
              const on = rv.revealed[i];
              return (
                <li
                  key={i}
                  onClick={onAsk ? ask(onAsk, it.label) : undefined}
                  onPointerEnter={() => setHover(i)}
                  onPointerLeave={() => setHover(null)}
                  className={clsx("rounded-lg px-1.5 py-1 transition-colors", onAsk && "cursor-pointer", hover === i && "bg-emerald-50")}
                >
                  <div className="flex items-center gap-2 text-[12px]">
                    <span className="w-4 text-right font-bold tabular-nums text-slate-400">{k + 1}</span>
                    <span className="min-w-0 flex-1 truncate font-medium text-[#0b1220]" title={it.label}>
                      {it.label}
                    </span>
                    <CountUp value={it.value} revealed={on} reduced={reduced} className="font-bold text-[#047857]" />
                  </div>
                  <div className="ml-6 mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200/70">
                    <motion.div
                      className="h-full rounded-full"
                      style={{ background: `linear-gradient(90deg, ${MAP_LO}, ${fillOf(it.value)})` }}
                      initial={{ width: "0%" }}
                      animate={{ width: on ? `${(it.value / (vmax || 1)) * 100}%` : "0%" }}
                      transition={{ duration: reduced ? 0 : 1.1, delay: reduced ? 0 : delayOf(i) + 0.2, ease: EASE_OUT_CUBIC }}
                    />
                  </div>
                </li>
              );
            })}
          </ol>
          <MapLegend vmin={vmin} vmax={vmax} />
          <div className="flex items-baseline justify-between border-t border-slate-200/80 pt-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Total</span>
            <CountUp value={revealedTotal} decimals={decimalsFor(total)} unit={shortUnit(unit)} reduced={reduced} duration={1} className="text-[20px] font-bold text-[#0b1220]" />
          </div>
        </aside>
      ) : (
        <div className="flex shrink-0 items-center gap-3">
          <div className="flex-1">
            <MapLegend vmin={vmin} vmax={vmax} />
          </div>
          <CountUp value={revealedTotal} decimals={decimalsFor(total)} unit={shortUnit(unit)} reduced={reduced} duration={1} className="text-[16px] font-bold text-[#0b1220]" />
        </div>
      )}
    </div>
  );
}

function MapLegend({ vmin, vmax }: { vmin: number; vmax: number }) {
  return (
    <div>
      <div className="h-2 rounded-full" style={{ background: `linear-gradient(90deg, ${MAP_LO}, #6fcfa6, ${MAP_HI})` }} />
      <div className="mt-1 flex justify-between text-[10.5px] font-medium tabular-nums text-slate-500">
        <span>{compact(vmin)}</span>
        <span>{compact(vmax)}</span>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Card shell                                                                  */
/* ────────────────────────────────────────────────────────────────────────── */

function CardShell({
  index,
  variant,
  card,
  reduced,
  children,
}: {
  index: number;
  variant: "fly" | "morph";
  card: VizCardSpec;
  reduced: boolean;
  children: React.ReactNode;
}) {
  const mx = useMotionValue(0.5);
  const my = useMotionValue(0.5);
  const rx = useSpring(useTransform(my, [0, 1], [5, -5]), { stiffness: 140, damping: 18 });
  const ry = useSpring(useTransform(mx, [0, 1], [-5, 5]), { stiffness: 140, damping: 18 });
  const gx = useTransform(mx, (v) => v * 100);
  const gy = useTransform(my, (v) => v * 100);
  const glint = useMotionTemplate`radial-gradient(520px circle at ${gx}% ${gy}%, rgba(255,255,255,0.55), rgba(255,255,255,0) 42%)`;
  const glintOpacity = useSpring(0, { stiffness: 120, damping: 20 });
  const delay = variant === "fly" ? index * 0.35 : 0;

  const motionProps = reduced
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.2 } }
    : variant === "fly"
      ? {
          initial: { opacity: 0, x: "-40vw", y: "30vh", rotate: -8, scale: 0.6, filter: "blur(14px)" },
          animate: { opacity: 1, x: "0vw", y: "0vh", rotate: 0, scale: 1, filter: "blur(0px)" },
          exit: { opacity: 0, rotateY: -55, scale: 0.9, filter: "blur(10px)", transition: { duration: 0.42, ease: "easeIn" as const } },
          transition: {
            duration: 1.4,
            delay,
            ease: EASE_BACK,
            opacity: { duration: 0.6, delay },
            filter: { duration: 1.0, delay },
          },
        }
      : {
          initial: { opacity: 0, rotateY: 60, scale: 0.9, filter: "blur(10px)" },
          animate: { opacity: 1, rotateY: 0, scale: 1, filter: "blur(0px)" },
          exit: { opacity: 0, rotateY: -55, scale: 0.9, filter: "blur(10px)", transition: { duration: 0.42, ease: "easeIn" as const } },
          transition: { duration: 0.75, ease: EASE_BACK },
        };

  return (
    <motion.div className="h-full min-h-0 w-full" style={{ perspective: 1400 }} {...motionProps}>
      <motion.div
        className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-[24px] border border-white/80 bg-white/[0.78] shadow-[0_1px_0_rgba(255,255,255,.9)_inset,0_24px_60px_-28px_rgba(11,18,32,.38),0_8px_20px_-12px_rgba(14,159,110,.22)] backdrop-blur-xl"
        style={reduced ? undefined : { rotateX: rx, rotateY: ry, transformStyle: "preserve-3d" }}
        onPointerMove={
          reduced
            ? undefined
            : (e) => {
                const b = e.currentTarget.getBoundingClientRect();
                mx.set((e.clientX - b.left) / b.width);
                my.set((e.clientY - b.top) / b.height);
                glintOpacity.set(1);
              }
        }
        onPointerLeave={
          reduced
            ? undefined
            : () => {
                mx.set(0.5);
                my.set(0.5);
                glintOpacity.set(0);
              }
        }
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px]" style={{ background: "linear-gradient(90deg,#0e9f6e,#14b8a6 45%,#2563eb)" }} />
        {!reduced && (
          <>
            <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[24px]">
              <div
                className="vs-sheen absolute inset-y-0 -left-1/2 w-1/2"
                style={{ animationDelay: `${delay + (variant === "fly" ? 0.95 : 0.4)}s` }}
              />
            </div>
            <motion.div className="pointer-events-none absolute inset-0 z-[1] mix-blend-soft-light" style={{ background: glint, opacity: glintOpacity }} />
          </>
        )}
        <header className="flex shrink-0 items-start justify-between gap-3 px-5 pb-1 pt-4">
          <div className="min-w-0">
            <h3 className="truncate text-[14px] font-semibold text-[#0b1220]">{card.title}</h3>
            {card.subtitle && <p className="mt-0.5 truncate text-[11.5px] text-slate-500">{card.subtitle}</p>}
          </div>
          {card.unit && card.type !== "kpi" && (
            <span className="shrink-0 rounded-full border border-slate-200 bg-white/70 px-2 py-0.5 text-[10.5px] font-semibold text-slate-500">{card.unit}</span>
          )}
        </header>
        <div className="relative z-[2] min-h-0 flex-1 px-4 pb-4 pt-2">{children}</div>
      </motion.div>
    </motion.div>
  );
}

function ChartFor(props: ChartProps) {
  switch (props.card.type) {
    case "bars":
      return <BarsChart {...props} />;
    case "race":
      return <RaceChart {...props} />;
    case "line":
      return <LineChartView {...props} />;
    case "donut":
      return <DonutChart {...props} />;
    case "tiles":
      return <TilesChart {...props} />;
    case "kpi":
      return <KpiChart {...props} />;
    case "map":
      return <MapChart {...props} />;
    default:
      return <BarsChart {...props} />;
  }
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Stage                                                                        */
/* ────────────────────────────────────────────────────────────────────────── */

const STAGE_CSS = `
@keyframes vs-sheen { from { transform: translateX(0) skewX(-18deg); opacity: 0 } 12% { opacity: 1 } to { transform: translateX(420%) skewX(-18deg); opacity: 0 } }
.vs-sheen { background: linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,.75) 50%, rgba(255,255,255,0)); opacity: 0; animation: vs-sheen 1.5s cubic-bezier(.33,1,.68,1) 1 both; }
@keyframes vs-breathe { 0%,100% { transform: scale(1); opacity: .95 } 50% { transform: scale(1.09); opacity: .35 } }
.vs-breathe { transform-box: fill-box; transform-origin: center; animation: vs-breathe 2.2s ease-in-out infinite; }
@keyframes vs-pulse { 0%,100% { transform: scale(.8); opacity: .35 } 50% { transform: scale(1.5); opacity: .1 } }
.vs-pulse { transform-box: fill-box; transform-origin: center; animation: vs-pulse 1.6s ease-in-out infinite; }
@keyframes vs-dot { 0%,100% { box-shadow: 0 0 0 0 rgba(14,159,110,.55), 0 0 10px rgba(14,159,110,.7) } 50% { box-shadow: 0 0 0 6px rgba(14,159,110,0), 0 0 14px rgba(14,159,110,.9) } }
.vs-dot { animation: vs-dot 1.8s ease-in-out infinite; }
.vs-bar:hover path { filter: brightness(1.06) drop-shadow(0 0 6px rgba(52,211,153,.55)); }
.vs-seg { transition: filter .2s; }
.vs-seg:hover { filter: brightness(1.08) drop-shadow(0 0 6px rgba(20,184,166,.6)); }
@media (prefers-reduced-motion: reduce) { .vs-sheen, .vs-breathe, .vs-pulse, .vs-dot { animation: none !important; } }
`;

type MorphType = "bars" | "line" | "donut" | "map";

function specKeyOf(spec: VizSpec): string {
  return (
    spec.title +
    "§" +
    spec.cards.map((c) => `${c.type}|${c.title}|${c.items.map((i) => `${i.label}:${i.value}`).join(",")}`).join("¶")
  );
}

export function VizStage(props: StageProps): React.JSX.Element {
  const key = useMemo(() => specKeyOf(props.spec), [props.spec]);
  return <StageInner key={key} {...props} />;
}

function StageInner({ spec, spoken, done, onClose, onAsk, className }: StageProps) {
  const reduced = !!useReducedMotion();
  const cards = spec.cards;
  const fi = cards.findIndex((c) => c.type !== "tiles" && c.type !== "kpi");
  const [override, setOverride] = useState<MorphType | null>(null);
  const [morphed, setMorphed] = useState(false);
  const [complete, setComplete] = useState<Record<string, boolean>>({});
  const [gridRef, grid] = useSize<HTMLDivElement>();

  const eff = cards.map((c, i) => (i === fi && override ? { ...c, type: override } : c));
  const canMap = fi >= 0 && cards[fi].items.length > 0 && cards[fi].items.every((it) => typeof it.col === "number" && typeof it.row === "number");
  const current = fi >= 0 ? eff[fi].type : null;
  const allDone = cards.length > 0 && eff.every((c, i) => complete[`${i}:${c.type}`]);

  const markDone = useCallback((k: string) => setComplete((p) => (p[k] ? p : { ...p, [k]: true })), []);
  const doneCbs = useRef<Record<string, () => void>>({});
  const cbFor = (k: string) => (doneCbs.current[k] ??= () => markDone(k));

  // layout
  const n = eff.length;
  const narrow = grid.w > 0 && grid.w < 760;
  const mapIdx = eff.findIndex((c) => c.type === "map");
  let gridStyle: React.CSSProperties = {};
  const cellStyle = (i: number): React.CSSProperties => {
    if (narrow || n <= 1) return {};
    if (mapIdx >= 0) return i === mapIdx ? { gridColumn: "1", gridRow: `1 / span ${Math.max(1, n - 1)}` } : { gridColumn: "2" };
    return {};
  };
  if (n <= 1) gridStyle = { gridTemplateColumns: "minmax(0,1fr)", gridTemplateRows: "minmax(0,1fr)" };
  else if (narrow) gridStyle = { gridTemplateColumns: "minmax(0,1fr)", gridAutoRows: "minmax(340px, 1fr)" };
  else if (mapIdx >= 0)
    gridStyle = { gridTemplateColumns: "minmax(0,2.2fr) minmax(0,1fr)", gridTemplateRows: `repeat(${Math.max(1, n - 1)}, minmax(0,1fr))` };
  else {
    const c = n === 2 ? 2 : n === 3 ? 3 : 2;
    gridStyle = { gridTemplateColumns: `repeat(${c}, minmax(0,1fr))`, gridTemplateRows: `repeat(${Math.ceil(n / c)}, minmax(0,1fr))` };
  }

  const options: { k: MorphType; label: string; icon: React.ReactNode }[] = [
    { k: "bars", label: "Bars", icon: <BarChart3 className="h-3.5 w-3.5" /> },
    { k: "line", label: "Line", icon: <LineChart className="h-3.5 w-3.5" /> },
    { k: "donut", label: "Donut", icon: <Donut className="h-3.5 w-3.5" /> },
    ...(canMap ? [{ k: "map" as const, label: "Map", icon: <MapIcon className="h-3.5 w-3.5" /> }] : []),
  ];

  return (
    <div className={clsx("relative flex h-full min-h-0 w-full flex-col gap-3 text-[#0b1220]", className)}>
      <style>{STAGE_CSS}</style>
      {/* header row */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-1">
        <div className="relative min-w-0 pb-1.5">
          <div className="flex items-center gap-2">
            <span className="vs-dot h-2 w-2 shrink-0 rounded-full bg-[#0e9f6e]" />
            <span className="truncate text-[12px] font-bold uppercase tracking-[0.18em] text-[#0e9f6e]">{spec.title}</span>
          </div>
          <motion.div
            className="absolute bottom-0 left-0 h-[2px] w-full origin-left rounded-full"
            style={{ background: "linear-gradient(90deg,#0e9f6e,#14b8a6,rgba(37,99,235,0))" }}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: reduced ? 0 : 1.1, delay: reduced ? 0 : 0.2, ease: EASE_OUT_CUBIC }}
          />
        </div>
        <AnimatePresence>
          {spec.insight && allDone && (
            <motion.div
              key="insight"
              initial={{ opacity: 0, y: 6, filter: "blur(6px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduced ? 0 : 0.6, ease: EASE_OUT_CUBIC }}
              className="flex min-w-0 max-w-[560px] items-center gap-2 rounded-full border border-emerald-200/80 bg-white/80 px-3 py-1 text-[12.5px] font-medium text-[#065f46] shadow-[0_8px_24px_-14px_rgba(14,159,110,.6)] backdrop-blur"
            >
              <span className="text-[#0e9f6e]">✦</span>
              <span className="truncate" title={spec.insight}>
                {spec.insight}
              </span>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="ml-auto flex items-center gap-2">
          {fi >= 0 && (
            <div className="flex items-center gap-1 rounded-full border border-white/80 bg-white/70 p-1 shadow-[0_6px_18px_-12px_rgba(11,18,32,.4)] backdrop-blur" role="radiogroup" aria-label="Show as">
              <span className="pl-2 pr-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">Show as</span>
              {options.map((o) => {
                const active = current === o.k;
                return (
                  <button
                    key={o.k}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      if (o.k === current) return;
                      setMorphed(true);
                      setOverride(o.k === cards[fi].type ? null : o.k);
                    }}
                    className={clsx(
                      "relative flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold transition-colors",
                      active ? "text-white" : "text-slate-600 hover:text-[#0b1220]",
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="vs-switch-pill"
                        className="absolute inset-0 rounded-full"
                        style={{ background: "linear-gradient(135deg,#0e9f6e,#14b8a6)", boxShadow: "0 4px 14px -4px rgba(14,159,110,.7)" }}
                        transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      />
                    )}
                    <span className="relative flex items-center gap-1">
                      {o.icon}
                      {o.label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="grid h-8 w-8 place-items-center rounded-full border border-white/80 bg-white/75 text-slate-500 shadow-[0_6px_18px_-12px_rgba(11,18,32,.4)] backdrop-blur transition hover:text-[#e03b4c]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* cards */}
      <div className={clsx("min-h-0 flex-1", narrow && n > 1 ? "overflow-y-auto" : "overflow-visible")}>
        <div
          ref={gridRef}
          className={clsx("grid h-full min-h-0 gap-4", n === 1 && "mx-auto w-full max-w-[900px]")}
          style={gridStyle}
        >
          {eff.map((c, i) => {
            const ck = `${i}:${c.type}`;
            return (
              <div key={i} className="min-h-0 min-w-0" style={cellStyle(i)}>
                <AnimatePresence mode="wait">
                  <CardShell key={ck} index={i} variant={i === fi && morphed ? "morph" : "fly"} card={c} reduced={reduced}>
                    <ChartFor card={c} spoken={spoken} done={done} onAsk={onAsk} onAll={cbFor(ck)} reduced={reduced} />
                  </CardShell>
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default VizStage;

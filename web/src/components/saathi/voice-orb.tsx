"use client";
// Vani's orb: a 3D particle sphere (Fibonacci lattice, slowly rotating, depth-shaded) with a constellation mesh,
// wrapped in a ring of radial waveform bars driven by the live audio level. Canvas + rAF, DPR-aware, pauses
// off-screen, a single still frame for prefers-reduced-motion.
//   listening → slow breathing · hearing → bars follow the mic · thinking/connecting → a sweeping arc
//   speaking → bars follow Vani's voice, warm accent · muted/off → grey · error → red ring
import * as React from "react";
import { cn } from "@/lib/format";

export type OrbState = "off" | "connecting" | "listening" | "hearing" | "thinking" | "speaking" | "muted" | "error";

type RGB = [number, number, number];
const PAL: Record<"live" | "speak" | "grey" | "error", { a: RGB; b: RGB; c: RGB; glow: RGB }> = {
  live: { a: [0, 186, 242], b: [18, 184, 134], c: [10, 42, 102], glow: [0, 186, 242] },
  speak: { a: [0, 186, 242], b: [255, 122, 89], c: [18, 184, 134], glow: [18, 184, 134] },
  grey: { a: [148, 158, 172], b: [176, 184, 196], c: [120, 130, 146], glow: [160, 168, 180] },
  error: { a: [214, 69, 69], b: [240, 120, 100], c: [150, 40, 40], glow: [214, 69, 69] },
};
const palFor = (s: OrbState) => (s === "off" || s === "muted" ? PAL.grey : s === "error" ? PAL.error : s === "speaking" ? PAL.speak : PAL.live);
const rgba = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mix = (x: RGB, y: RGB, t: number): RGB => [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t];

function lattice(n: number) {
  const pts: [number, number, number][] = [];
  const g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2, r = Math.sqrt(1 - y * y), th = g * i;
    pts.push([Math.cos(th) * r, y, Math.sin(th) * r]);
  }
  return pts;
}

export function VoiceOrb({ state, level = 0, size = 120, className, label }: { state: OrbState; level?: number; size?: number; className?: string; label?: string }) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const live = React.useRef({ state, level });
  live.current = { state, level };

  React.useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const ctx = cv.getContext("2d"); if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = size * dpr; cv.height = size * dpr; ctx.scale(dpr, dpr);
    const small = size < 90;
    const N = small ? 140 : size < 160 ? 320 : 520;
    const pts = lattice(N);
    const BARS = small ? 48 : 112;
    const seeds = Array.from({ length: BARS }, (_, i) => 0.55 + 0.45 * Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1));
    const bars = new Float32Array(BARS);
    // neighbours for the constellation mesh (precomputed once on the unit sphere)
    const edges: [number, number][] = [];
    if (!small) for (let i = 0; i < N; i += 3) {
      let best = -1, bd = 9;
      for (let j = 0; j < N; j += 2) { if (j === i) continue; const d = (pts[i][0] - pts[j][0]) ** 2 + (pts[i][1] - pts[j][1]) ** 2 + (pts[i][2] - pts[j][2]) ** 2; if (d < bd && d > 0.004) { bd = d; best = j; } }
      if (best >= 0 && bd < 0.05) edges.push([i, best]);
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t0 = performance.now();
    let raf = 0, visible = true, smooth = 0, rot = 0;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !raf) raf = requestAnimationFrame(draw); });
    io.observe(cv);

    function draw(now: number) {
      raf = 0;
      const { state: st, level: lv } = live.current;
      const t = (now - t0) / 1000;
      const p = palFor(st);
      const active = st === "hearing" || st === "speaking";
      const target = active ? Math.min(1, lv * 1.4) : st === "listening" ? 0.08 + 0.05 * Math.sin(t * 1.6) : st === "thinking" || st === "connecting" ? 0.12 : 0.02;
      smooth += (target - smooth) * 0.18;
      rot += (st === "thinking" || st === "connecting" ? 0.012 : 0.004) + smooth * 0.02;

      const W = size, C = W / 2;
      const R = W * (small ? 0.36 : 0.3) * (1 + smooth * 0.06);
      ctx!.clearRect(0, 0, W, W);

      // soft glow
      const g = ctx!.createRadialGradient(C, C, R * 0.2, C, C, R * 1.75);
      g.addColorStop(0, rgba(p.glow, 0.2 + smooth * 0.15)); g.addColorStop(0.55, rgba(p.glow, 0.07)); g.addColorStop(1, rgba(p.glow, 0));
      ctx!.fillStyle = g; ctx!.beginPath(); ctx!.arc(C, C, R * 1.75, 0, Math.PI * 2); ctx!.fill();

      // sphere body
      const body = ctx!.createRadialGradient(C - R * 0.35, C - R * 0.4, R * 0.1, C, C, R * 1.05);
      body.addColorStop(0, "rgba(255,255,255,0.9)"); body.addColorStop(0.6, rgba(mix(p.a, [255, 255, 255], 0.8), 0.55)); body.addColorStop(1, rgba(p.a, 0.18));
      ctx!.fillStyle = body; ctx!.beginPath(); ctx!.arc(C, C, R * 1.02, 0, Math.PI * 2); ctx!.fill();

      // rotate + project particles
      const cy = Math.cos(rot), sy = Math.sin(rot), tilt = 0.35, ct = Math.cos(tilt), stt = Math.sin(tilt);
      const proj: [number, number, number][] = new Array(N);
      for (let i = 0; i < N; i++) {
        const [x0, y0, z0] = pts[i];
        const wob = 1 + smooth * 0.08 * Math.sin(t * 6 + i * 0.7);
        const x = x0 * cy - z0 * sy; let z = x0 * sy + z0 * cy; let y = y0;
        const y2 = y * ct - z * stt; z = y * stt + z * ct; y = y2;
        proj[i] = [C + x * R * wob, C + y * R * wob, z];
      }
      // constellation lines
      ctx!.lineWidth = 0.6;
      for (const [a, b] of edges) {
        const A = proj[a], B = proj[b]; const z = (A[2] + B[2]) / 2;
        if (z < -0.2) continue;
        ctx!.strokeStyle = rgba(p.c, 0.1 + 0.18 * (z + 1) / 2);
        ctx!.beginPath(); ctx!.moveTo(A[0], A[1]); ctx!.lineTo(B[0], B[1]); ctx!.stroke();
      }
      // dots (back to front)
      for (let i = 0; i < N; i++) {
        const [x, y, z] = proj[i]; const d = (z + 1) / 2;
        const col = mix(p.c, i % 7 === 0 ? p.b : p.a, d);
        ctx!.fillStyle = rgba(col, 0.15 + d * 0.75);
        const r = (small ? 0.7 : 0.9) + d * (small ? 0.8 : 1.3);
        ctx!.beginPath(); ctx!.arc(x, y, r, 0, Math.PI * 2); ctx!.fill();
      }

      // radial waveform ring
      const inner = R * 1.18, maxLen = R * (small ? 0.32 : 0.42);
      const sweep = (t * 2.4) % (Math.PI * 2);
      ctx!.lineCap = "round"; ctx!.lineWidth = small ? 1.4 : W > 200 ? 2.2 : 1.8;
      for (let i = 0; i < BARS; i++) {
        const ang = (i / BARS) * Math.PI * 2 - Math.PI / 2;
        let amp: number;
        if (st === "thinking" || st === "connecting") {
          const dd = Math.abs(((ang - sweep + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
          amp = Math.max(0.06, 1 - dd / 0.9) * 0.7;
        } else {
          const n = 0.5 + 0.5 * Math.sin(t * (3 + seeds[i] * 4) + i * 0.9) * Math.sin(t * 1.3 + i * 0.37);
          amp = 0.07 + smooth * seeds[i] * (0.4 + 0.9 * n);
        }
        bars[i] += (amp - bars[i]) * 0.25;
        const len = 2 + bars[i] * maxLen;
        const warm = st === "speaking" && i % 5 === 0;
        ctx!.strokeStyle = rgba(warm ? p.b : mix(p.b, p.a, (Math.sin(ang * 2 + t) + 1) / 2), 0.35 + bars[i] * 0.65);
        const cx = Math.cos(ang), sn = Math.sin(ang);
        ctx!.beginPath(); ctx!.moveTo(C + cx * inner, C + sn * inner); ctx!.lineTo(C + cx * (inner + len), C + sn * (inner + len)); ctx!.stroke();
      }
      if (st === "error") { ctx!.strokeStyle = rgba(PAL.error.a, 0.8); ctx!.lineWidth = 2; ctx!.beginPath(); ctx!.arc(C, C, inner + maxLen * 0.6, 0, Math.PI * 2); ctx!.stroke(); }

      if (!reduce && visible) raf = requestAnimationFrame(draw);
    }
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); io.disconnect(); };
  }, [size]);

  return (
    <canvas ref={ref} role="img" aria-label={label || `Vani is ${state}`} className={cn("block shrink-0", className)} style={{ width: size, height: size }} />
  );
}

/** A static, cheap orb for avatars and tiny places (no canvas, no rAF). */
export function OrbAvatar({ size = 28, className, live }: { size?: number; className?: string; live?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn("relative inline-block shrink-0 rounded-full", className)}
      style={{
        width: size,
        height: size,
        background:
          "radial-gradient(circle at 32% 28%, rgba(255,255,255,.55), rgba(255,255,255,0) 46%), radial-gradient(circle at 70% 72%, #12b886 0%, rgba(18,184,134,0) 58%), radial-gradient(circle at 28% 75%, #00baf2 0%, rgba(0,186,242,0) 60%), linear-gradient(140deg, #0a2a66, #00a3e0)",
        boxShadow: "0 2px 8px -2px rgba(0,186,242,.45)",
      }}
    >
      {live && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-ok" />}
    </span>
  );
}

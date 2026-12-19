"use client";
// Meera's orb: a 3D particle sphere (Fibonacci lattice, slowly rotating, depth-shaded) with a constellation mesh,
// wrapped in a ring of radial waveform bars driven by the live audio level. Canvas + rAF, DPR-aware, pauses
// off-screen. It always moves (the OS "reduce motion" switch is ignored on purpose).
//   listening → slow breathing · hearing → bars follow the mic · thinking/connecting → a sweeping arc
//   speaking → bars follow Meera's voice, warm accent · muted/off → grey · error → red ring
import * as React from "react";
import { cn } from "@/lib/format";

export type OrbState = "off" | "connecting" | "listening" | "hearing" | "thinking" | "speaking" | "muted" | "error";

type RGB = [number, number, number];
// Meera core: fibonacci particle sphere + frequency halo + orbit rings + sparks,
// re-tuned for Paytm Satark: Paytm cyan / navy with a teal accent, inked particles on a light page.
const PAL: Record<OrbState, [RGB, RGB]> = {
  off: [[118, 122, 136], [150, 156, 170]],
  muted: [[118, 122, 136], [150, 156, 170]],
  connecting: [[0, 186, 242], [10, 42, 102]],
  listening: [[0, 186, 242], [18, 184, 134]],
  hearing: [[0, 160, 220], [18, 184, 134]],
  thinking: [[107, 91, 214], [0, 186, 242]],
  speaking: [[18, 184, 134], [0, 186, 242]],
  error: [[214, 69, 69], [240, 120, 100]],
};
const rgba = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const deep = (c: RGB): RGB => [c[0] * 0.78, c[1] * 0.78, c[2] * 0.78];
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const mixC = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

export function VoiceOrb({ state, level = 0, size = 120, className, label, glow = false, calm = false }: { state: OrbState; level?: number; size?: number; className?: string; label?: string; glow?: boolean; calm?: boolean }) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const live = React.useRef({ state, level, glow, calm });
  live.current = { state, level, glow, calm };

  React.useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const ctx = cv.getContext("2d"); if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = size * dpr; cv.height = size * dpr;
    const small = size < 90;
    const N = small ? 260 : size < 180 ? 900 : 1500;
    const pts: { x: number; y: number; z: number; s: number; k: number }[] = [];
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = Math.PI * (3 - Math.sqrt(5)) * i;
      pts.push({ x: Math.cos(th) * r, y, z: Math.sin(th) * r, s: Math.random(), k: Math.random() * 6.28 });
    }
    const sparks = Array.from({ length: small ? 18 : 60 }, () => ({ a: Math.random() * 6.28, r: 1.25 + Math.random() * 0.7, v: 0.1 + Math.random() * 0.4, y: (Math.random() - 0.5) * 0.8, s: Math.random() }));
    const NB = small ? 64 : 120;
    const bands = new Float32Array(64);
    const col: [RGB, RGB] = [[...PAL.listening[0]] as RGB, [...PAL.listening[1]] as RGB];
    const NB_A = 8, batch: number[][] = Array.from({ length: 2 * NB_A }, () => []);
    let ringRot = 0, rotY = 0, rotX = 0.35, spin = 0.12, smooth = 0, raf = 0, visible = true, wake = 0, prev = "", breath = 0, tf = 0;
    const GLOWC: Record<string, [RGB, RGB]> = { listening: [[60, 214, 255], [40, 230, 170]], hearing: [[110, 230, 255], [40, 200, 255]], thinking: [[170, 140, 255], [255, 170, 70]], connecting: [[120, 160, 255], [60, 214, 255]], speaking: [[40, 235, 170], [80, 200, 255]], muted: [[130, 136, 150], [90, 96, 110]], off: [[90, 150, 200], [60, 110, 160]], error: [[255, 180, 90], [90, 150, 220]] };
    // calm: Paytm navy + sky ink on a white page, slow colour fades, no flashes
    const CALM: Record<string, [RGB, RGB]> = { listening: [[0, 70, 160], [0, 186, 242]], hearing: [[0, 200, 235], [0, 215, 180]], thinking: [[86, 70, 220], [0, 160, 240]], connecting: [[60, 80, 200], [0, 170, 240]], speaking: [[0, 92, 220], [0, 200, 245]], muted: [[120, 130, 150], [150, 160, 175]], off: [[60, 90, 140], [110, 150, 200]], error: [[60, 90, 140], [110, 150, 200]] };
    const ripples: { r: number; a: number; c: RGB }[] = [];
    let slowLv = 0, lastBurst = 0, orbT = 0;
    const ACC: RGB = [0, 215, 190]; // a teal accent swept around the crown
    const t0 = performance.now();
    const P = { over: false, down: false, x: 0, y: 0, lx: 0, vx: 0, vy: 0 };
    const pos = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); P.x = (e.clientX - r.left) * dpr; P.y = (e.clientY - r.top) * dpr; };
    const onEnter = (e: PointerEvent) => { P.over = true; pos(e); };
    const onLeave = () => { P.over = false; };
    const onDown = (e: PointerEvent) => { P.down = true; pos(e); P.lx = P.x; };
    const onMove = (e: PointerEvent) => { pos(e); if (P.down) { const mx = P.x - P.lx; P.lx = P.x; P.vy = lerp(P.vy, mx / (size * dpr * 0.25) * 2.2, 0.5); } };
    const onUp = () => { P.down = false; };
    cv.addEventListener("pointerenter", onEnter); cv.addEventListener("pointerleave", onLeave);
    cv.addEventListener("pointerdown", onDown); window.addEventListener("pointermove", onMove); window.addEventListener("pointerup", onUp);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(cv);

    function frame() {
      raf = requestAnimationFrame(frame);
      if (!visible || document.hidden) return;
      const { state, level, glow, calm } = live.current;
      const now = performance.now(), t = (now - t0) / 1000;
      if (state !== prev) { if (prev) wake = calm ? 0.75 : 1; if (calm && (state === "hearing" || state === "speaking" || state === "thinking")) ripples.push({ r: 1.1, a: 0.8, c: [...col[1]] as RGB }); prev = state; }
      wake *= 0.94;
      // speaking with no audio level (a typed reply being read out) still moves like a voice
      let lv = Math.max(0, Math.min(1, level || 0));
      if (state === "speaking" && lv < 0.03) lv = 0.2 + 0.4 * Math.abs(Math.sin(t * 6.3) * Math.sin(t * 2.1 + 1)) + 0.1 * Math.abs(Math.sin(t * 11.7));
      if (state === "hearing" && lv < 0.03) lv = 0.14 + 0.18 * Math.abs(Math.sin(t * 5));
      breath = state === "listening" || state === "off" ? Math.sin(t * 1.6) * 0.03 : state === "thinking" || state === "connecting" ? Math.sin(t * 4) * 0.022 : 0;
      const W = cv!.width, H = cv!.height, cx = W / 2, cy = H / 2;
      const R = Math.min(W, H) * (calm ? 0.19 : 0.25) * (1 + breath + smooth * (calm ? 0.1 : 0.22) + wake * 0.05);
      smooth += (lv - smooth) * (lv > smooth ? 0.34 : 0.07);
      slowLv += (smooth - slowLv) * 0.03;
      if (calm && (state === "hearing" || state === "speaking") && smooth - slowLv > 0.14 && t - lastBurst > 0.5) { ripples.push({ r: 1.1, a: 0.55 + smooth * 0.3, c: [...col[0]] as RGB }); lastBurst = t; }
      const active = state === "speaking" || state === "hearing" || state === "listening";
      for (let i = 0; i < 64; i++) {
        const target = active ? smooth * (0.3 + 0.7 * Math.abs(Math.sin(i * 0.7 + t * (3 + (i % 5))) * Math.cos(i * 1.3 - t * (2 + (i % 3))))) * (1.15 - i / 110) : 0;
        bands[i] = lerp(bands[i], target, 0.35);
      }
      const target = (calm ? CALM[state] : glow ? GLOWC[state] : PAL[state]) || PAL.listening;
      for (let j = 0; j < 2; j++) for (let k = 0; k < 3; k++) col[j][k] = lerp(col[j][k], target[j][k], 0.06);
      const spinT = state === "thinking" || state === "connecting" ? (calm ? 1.1 : 2.2) : state === "speaking" ? 0.45 : state === "hearing" ? 0.35 : state === "listening" ? 0.22 : state === "muted" || state === "off" ? 0.04 : 0.1;
      spin = lerp(spin, spinT, 0.03);
      rotY += spin / 60 + P.vy / 6; P.vy *= 0.955;
      rotX = lerp(rotX, 0.35 + Math.sin(t * 0.3) * 0.12, 0.02);
      const hov = P.over && !P.down ? Math.max(0, 1 - Math.hypot(P.x - cx, P.y - cy) / (R * 1.6)) : 0;

      ctx!.clearRect(0, 0, W, H);
      const dk = glow || calm ? (c: RGB): RGB => c : deep;
      // ambient glow (swells with the voice, flashes on a change of state)
      const gl = ctx!.createRadialGradient(cx, cy, R * 0.2, cx, cy, Math.min(W * 0.5, R * (2.1 + smooth * 0.9 + hov * 0.2 + wake * 0.6)));  // fades out inside the canvas: no square edge
      gl.addColorStop(0, rgba(col[0], (glow ? 0.34 : 0.22) + smooth * (calm ? 0.45 : 0.3) + hov * 0.05 + wake * 0.25 + (calm && state === "hearing" ? 0.1 : 0)));
      gl.addColorStop(0.5, rgba(calm ? mixC(col[1], ACC, 0.3 + 0.3 * Math.sin(t * 0.7)) : col[1], 0.09 + smooth * 0.16));
      gl.addColorStop(1, glow ? "rgba(0,0,0,0)" : "rgba(255,255,255,0)");
      ctx!.fillStyle = gl; ctx!.fillRect(0, 0, W, H);
      ctx!.globalCompositeOperation = glow ? "lighter" : "source-over";

      const amp = calm ? (state === "thinking" || state === "connecting" ? 0.035 : 0.022 + smooth * 0.1) : state === "listening" ? 0.045 + Math.sin(t * 1.3) * 0.02 + smooth * 0.3 : state === "thinking" || state === "connecting" ? 0.08 : 0.05 + smooth * 0.42;
      const sy = Math.sin(rotY), cyy = Math.cos(rotY), sx = Math.sin(rotX), cxx = Math.cos(rotX);
      const f = 2.6, hovR = R * 0.5;
      for (const b of batch) b.length = 0;
      for (const p of pts) {
        const n = Math.sin(p.x * 3.1 + t * 1.4 + p.k) * 0.5 + Math.sin(p.y * 4.3 - t * 1.1) * 0.3 + Math.sin(p.z * 5.7 + t * 2.3) * 0.2;
        let d = 1 + n * amp + (!calm && (state === "thinking" || state === "connecting") ? Math.sin(p.y * 10 + t * 6) * 0.028 + Math.sin(Math.atan2(p.z, p.x) * 3 - t * (calm ? 3 : 5)) * 0.03 : 0);
        if (active) d += bands[(p.s * 60) | 0] * (calm ? 0.05 : 0.22) * (0.5 + p.s);
        const x = p.x * d, y = p.y * d, z = p.z * d;
        const x1 = x * cyy - z * sy, z1 = x * sy + z * cyy;
        const y1 = y * cxx - z1 * sx, z2 = y * sx + z1 * cxx;
        const sc = f / (f + z2);
        let px = cx + x1 * R * sc, py = cy + y1 * R * sc;
        const depth = (1 - z2) / 2;
        let a = (0.1 + depth * 0.75) * (0.6 + smooth * 0.6), lift = 0;
        if (hov > 0 && depth > 0.4) {
          const ddx = P.x - px, ddy = P.y - py, dd = Math.hypot(ddx, ddy);
          if (dd < hovR) { lift = (1 - dd / hovR) * hov; px += (ddx / (dd + 1)) * lift * R * 0.18; py += (ddy / (dd + 1)) * lift * R * 0.18; a += lift * 0.5; }
        }
        const sz = (0.7 + depth * 1.9 + p.s * 0.6 + lift * 1.4) * dpr * (small ? 0.8 : 1.08);
        const al = Math.min(1, a * 1.05 + 0.05);
        batch[(depth > 0.55 ? 0 : NB_A) + Math.min(NB_A - 1, (al * NB_A) | 0)].push(px - sz / 2, py - sz / 2, sz);
      }
      for (let bi = 0; bi < batch.length; bi++) {
        const b = batch[bi]; if (!b.length) continue;
        ctx!.fillStyle = rgba(dk(bi < NB_A ? col[0] : col[1]), Math.min(1, (((bi % NB_A) + 0.5) / NB_A) * (glow ? 0.8 : calm ? 1.35 : 1)));
        ctx!.beginPath();
        for (let i = 0; i < b.length; i += 3) ctx!.rect(b[i], b[i + 1], b[i + 2], b[i + 2]);
        ctx!.fill();
      }
      // core light
      const core = ctx!.createRadialGradient(cx - R * 0.2, cy - R * 0.25, 0, cx, cy, R * (0.95 + smooth * 0.25));
      core.addColorStop(0, glow ? rgba([255, 255, 255], 0.14 + smooth * 0.3 + wake * 0.2) : rgba(col[0], 0.12 + smooth * 0.16 + hov * 0.05));
      core.addColorStop(0.35, rgba(col[0], (0.1 + smooth * 0.12) * 0.7));
      core.addColorStop(1, glow ? "rgba(0,0,0,0)" : "rgba(255,255,255,0)");
      ctx!.fillStyle = core; ctx!.beginPath(); ctx!.arc(cx, cy, R * 1.25, 0, 6.29); ctx!.fill();
      // frequency halo: a dense crown of fine radial lines that never stops moving. At rest it ripples gently; with
      // your voice or hers each line jumps with its own band, so the crown visibly vibrates and grows.
      const NBH = calm && !small ? 360 : NB;
      const r0 = R * (calm ? 1.12 : 1.42);
      const idle = state === "listening" || state === "muted" || state === "off";
      const think = state === "thinking" || state === "connecting";
      for (let i = 0; i < NBH; i++) {
        const ang = (i / NBH) * 6.283 - 1.5708 + rotY * 0.15;
        const m = i < NBH / 2 ? i : NBH - i;
        let v = bands[3 + (((m * 60) / (NBH / 2)) | 0) % 60] * (calm ? 1.9 : 1);
        if (calm) {
          // a living ripple under everything (three waves at different speeds), so the crown is never still
          const rip = (Math.sin(i * 0.105 + t * 2.1) + Math.sin(i * 0.262 - t * 3.3) + Math.sin(i * 0.052 + t * 1.2)) / 6 + 0.5;
          const floor = state === "muted" || state === "off" ? 0.08 + rip * 0.05 : idle ? 0.16 + rip * 0.14 : think ? 0.14 + ((Math.sin(t * 5 - i * 0.105) + 1) / 2) * 0.3 : 0.22 + rip * 0.2;
          v = Math.max(v * (0.7 + rip * 0.6), floor);
        } else {
          v = Math.max(v, idle ? 0.03 + (Math.sin(t * 2 + i * 0.3) + 1) * 0.015 : think ? (Math.sin(t * 8 - i * 0.4) + 1) * 0.07 : 0.02);
        }
        v = Math.min(1, v);
        if (calm && !small) {
          // colour sweeps around the crown: navy → sky → teal, rotating slowly
          const sw = (Math.sin(ang * 1 + t * 0.6) + 1) / 2, sw2 = (Math.sin(ang * 2 - t * 0.9) + 1) / 2;
          const lc = mixC(mixC(col[0], col[1], sw), ACC, sw2 * 0.35);
          const ca = Math.cos(ang), sa = Math.sin(ang);
          const len = R * (0.05 + v * 0.62);
          ctx!.lineCap = "round";
          ctx!.strokeStyle = rgba(lc, 0.3 + v * 0.65); ctx!.lineWidth = (1 + smooth * 1.4) * dpr;
          ctx!.beginPath(); ctx!.moveTo(cx + ca * r0, cy + sa * r0); ctx!.lineTo(cx + ca * (r0 + len), cy + sa * (r0 + len)); ctx!.stroke();
          // the split: a second, finer segment that breaks away from the tip and floats outward with the voice
          if (i % 2 === 0) {
            const gap = R * (0.05 + v * 0.2 + smooth * 0.25), l2 = R * (0.02 + v * 0.22);
            const s0 = r0 + len + gap;
            ctx!.strokeStyle = rgba(lc, 0.12 + v * 0.5); ctx!.lineWidth = 0.9 * dpr;
            ctx!.beginPath(); ctx!.moveTo(cx + ca * s0, cy + sa * s0); ctx!.lineTo(cx + ca * (s0 + l2), cy + sa * (s0 + l2)); ctx!.stroke();
            // a spark at the very end when loud
            if (v > 0.45) { ctx!.fillStyle = rgba(mixC(lc, [255, 255, 255], 0.3), (v - 0.45) * 1.6); ctx!.fillRect(cx + ca * (s0 + l2 + 4 * dpr) - dpr, cy + sa * (s0 + l2 + 4 * dpr) - dpr, 2 * dpr, 2 * dpr); }
          }
          // a short inner tick pointing into the sphere, for depth
          if (i % 3 === 0) {
            const l3 = R * (0.02 + v * 0.07);
            ctx!.strokeStyle = rgba(lc, 0.18 + v * 0.3); ctx!.lineWidth = 0.8 * dpr;
            ctx!.beginPath(); ctx!.moveTo(cx + ca * (r0 - R * 0.03), cy + sa * (r0 - R * 0.03)); ctx!.lineTo(cx + ca * (r0 - R * 0.03 - l3), cy + sa * (r0 - R * 0.03 - l3)); ctx!.stroke();
          }
          continue;
        }
        const len = R * (calm ? 0.05 + v * 0.42 : 0.04 + v * 0.55);
        ctx!.strokeStyle = rgba(dk(i % 2 ? col[0] : col[1]), (calm ? 0.28 : 0.25) + v * 0.68); ctx!.lineWidth = (small ? 1.1 : calm ? 1.2 + smooth * 1.6 : 1.6) * dpr; ctx!.lineCap = "round";
        ctx!.beginPath(); ctx!.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
        ctx!.lineTo(cx + Math.cos(ang) * (r0 + len), cy + Math.sin(ang) * (r0 + len)); ctx!.stroke();
      }
      if (calm && !small) {
        const sp = think ? 2.6 : state === "speaking" ? 0.7 : state === "hearing" ? 0.9 : 0.25;
        ringRot += sp / 60;
        const ra = think ? 0.55 : state === "hearing" ? 0.4 : 0.26;
        ctx!.lineCap = "butt";
        // inner hairline, a perfect circle hugging the sphere
        ctx!.strokeStyle = rgba(col[1], 0.22 + smooth * 0.2); ctx!.lineWidth = 1 * dpr; ctx!.setLineDash([]);
        ctx!.beginPath(); ctx!.arc(cx, cy, R * 1.05, 0, 6.29); ctx!.stroke();
        // dashed ring outside the crown, turning clockwise
        ctx!.strokeStyle = rgba(col[0], ra); ctx!.lineWidth = 1.6 * dpr; ctx!.setLineDash([2 * dpr, 7 * dpr]);
        ctx!.save(); ctx!.translate(cx, cy); ctx!.rotate(ringRot); ctx!.beginPath(); ctx!.arc(0, 0, R * 1.72, 0, 6.29); ctx!.stroke(); ctx!.restore();
        // segmented ring further out, turning the other way
        ctx!.strokeStyle = rgba(col[1], ra * 0.8); ctx!.lineWidth = 2 * dpr; ctx!.setLineDash([R * 0.5, R * 0.22]);
        ctx!.save(); ctx!.translate(cx, cy); ctx!.rotate(-ringRot * 0.7); ctx!.beginPath(); ctx!.arc(0, 0, R * 1.86, 0, 6.29); ctx!.stroke(); ctx!.restore();
        ctx!.setLineDash([]);
        // fine tick ring (a dial), turning slowly, ticks brighten with the voice
        const TK = 96, rT = R * 2.02;
        for (let k = 0; k < TK; k++) {
          const a = (k / TK) * 6.283 + ringRot * 0.35, big = k % 8 === 0;
          const tl = R * (big ? 0.07 : 0.035) * (1 + smooth * 0.8);
          ctx!.strokeStyle = rgba(k % 2 ? col[0] : col[1], (big ? 0.38 : 0.18) + smooth * 0.3); ctx!.lineWidth = (big ? 1.4 : 0.9) * dpr;
          ctx!.beginPath(); ctx!.moveTo(cx + Math.cos(a) * rT, cy + Math.sin(a) * rT); ctx!.lineTo(cx + Math.cos(a) * (rT + tl), cy + Math.sin(a) * (rT + tl)); ctx!.stroke();
        }
        // outer hairline with a travelling gradient highlight
        const gA = ringRot * 1.3, rO = R * 2.2;
        const gH = ctx!.createLinearGradient(cx + Math.cos(gA) * rO, cy + Math.sin(gA) * rO, cx - Math.cos(gA) * rO, cy - Math.sin(gA) * rO);
        gH.addColorStop(0, rgba(col[1], 0.55 + smooth * 0.3)); gH.addColorStop(0.5, rgba(col[0], 0.06)); gH.addColorStop(1, rgba(ACC, 0.4));
        ctx!.strokeStyle = gH; ctx!.lineWidth = 1.2 * dpr;
        ctx!.beginPath(); ctx!.arc(cx, cy, rO, 0, 6.29); ctx!.stroke();
        // acknowledgement ripples: she heard you
        for (let k = ripples.length - 1; k >= 0; k--) {
          const q = ripples[k]; q.r += 0.02 + q.r * 0.004; q.a *= 0.962;
          if (q.a < 0.02 || q.r > 2.5) { ripples.splice(k, 1); continue; }
          ctx!.strokeStyle = rgba(q.c, q.a * 0.6); ctx!.lineWidth = 1.6 * dpr;
          ctx!.beginPath(); ctx!.arc(cx, cy, R * q.r, 0, 6.29); ctx!.stroke();
        }
      }
      // orbit rings
      if (!small && !calm) for (let k = 0; k < 3; k++) {
        ctx!.strokeStyle = rgba(dk(col[k % 2]), 0.16 + (state === "thinking" ? 0.2 : 0) + smooth * 0.1 + hov * 0.06); ctx!.lineWidth = 1 * dpr;
        ctx!.beginPath(); ctx!.ellipse(cx, cy, R * (1.6 + k * 0.18), R * (0.42 + k * 0.1), rotY * (k % 2 ? -1 : 1) * 0.4 + k, 0, 6.29); ctx!.stroke();
      }
      if (!small && calm) {
        // oval orbits: tilted ellipses that fade on their far side (so they wrap the sphere), each carrying a comet.
        // Idle: slow, faint. Thinking: fast and bright. Voice: they open a little wider.
        const busy = state === "thinking" || state === "connecting";
        orbT += (busy ? 0.05 : state === "speaking" || state === "hearing" ? 0.018 : 0.008);
        for (let k = 0; k < 4; k++) {
          const rx = R * (1.5 + k * 0.17) * (1 + smooth * 0.08), ry = rx * (0.24 + k * 0.07);
          const rot = k * 0.8 + rotY * (k % 2 ? -0.25 : 0.25) + Math.sin(t * 0.2 + k) * 0.1;
          ctx!.save(); ctx!.translate(cx, cy); ctx!.rotate(rot);
          const g = ctx!.createLinearGradient(0, -ry, 0, ry);
          const al = 0.14 + tf * 0.3 + smooth * 0.15;
          g.addColorStop(0, rgba(col[k % 2], al * 0.15)); g.addColorStop(0.55, rgba(mixC(col[k % 2], ACC, 0.25), al)); g.addColorStop(1, rgba(col[(k + 1) % 2], al * 1.2));
          ctx!.strokeStyle = g; ctx!.lineWidth = (1 + (k === 0 ? 0.4 : 0)) * dpr;
          ctx!.beginPath(); ctx!.ellipse(0, 0, rx, ry, 0, 0, 6.29); ctx!.stroke();
          // comet with a tapered tail
          const a0 = orbT * (1 + k * 0.35) * (k % 2 ? -1 : 1) + k * 1.9;
          for (let j = 0; j < 22; j++) {
            const a = a0 - (k % 2 ? -1 : 1) * j * 0.04;
            const front = Math.sin(a) > 0 ? 1 : 0.45; // dimmer when behind the sphere
            ctx!.fillStyle = j ? rgba(mixC(col[1], ACC, 0.3), (0.35 + tf * 0.5) * (1 - j / 22) * front) : rgba([255, 255, 255], (0.6 + tf * 0.4) * front);
            ctx!.beginPath(); ctx!.arc(Math.cos(a) * rx, Math.sin(a) * ry, Math.max(0.4, (j ? 2.4 - j * 0.09 : 3) * dpr), 0, 6.29); ctx!.fill();
          }
          ctx!.restore();
        }
      }
      // thinking arcs
      // the arcs fade in and out instead of popping
      tf = lerp(tf, state === "thinking" || state === "connecting" ? 1 : 0, 0.12);
      if (tf > 0.01) for (let k = 0; k < 3; k++) {
        const a0 = t * (2 + k * 0.7) * (k % 2 ? -1 : 1) + k * 1.7;
        const rr = R * (calm ? 1.62 + k * 0.08 : 1.28 + k * 0.07);
        const g = ctx!.createLinearGradient(cx + Math.cos(a0) * rr, cy + Math.sin(a0) * rr, cx + Math.cos(a0 + 1.4) * rr, cy + Math.sin(a0 + 1.4) * rr);
        g.addColorStop(0, rgba(col[k % 2], 0)); g.addColorStop(1, rgba(col[k % 2], 0.95 * tf));
        ctx!.strokeStyle = g; ctx!.lineWidth = (2.6 - k * 0.4) * dpr; ctx!.lineCap = "round";
        ctx!.beginPath(); ctx!.arc(cx, cy, rr, a0, a0 + 1.4); ctx!.stroke();
        ctx!.fillStyle = calm ? rgba(col[k % 2], 0.9 * tf) : rgba([255, 255, 255], (glow ? 0.9 : 0.6) * tf);
        ctx!.beginPath(); ctx!.arc(cx + Math.cos(a0 + 1.4) * rr, cy + Math.sin(a0 + 1.4) * rr, 2.4 * dpr, 0, 6.29); ctx!.fill();
      }
      if (state === "error" && !calm) { ctx!.strokeStyle = rgba(col[0], 0.7); ctx!.lineWidth = 2.5 * dpr; ctx!.beginPath(); ctx!.arc(cx, cy, R * 1.3, 0, 6.29); ctx!.stroke(); }
      // sparks
      for (const s of sparks) {
        s.a += (s.v * (state === "thinking" || state === "connecting" ? 2.6 : state === "speaking" ? 1.6 : state === "hearing" ? 1.4 : 1)) / 60;
        const rr = R * s.r * (1 + smooth * 0.2), x = cx + Math.cos(s.a) * rr, y = cy + Math.sin(s.a) * rr * 0.45 + s.y * R;
        ctx!.fillStyle = rgba(dk(col[s.s > 0.5 ? 0 : 1]), 0.35 + s.s * 0.4); ctx!.fillRect(x, y, 1.6 * dpr, 1.6 * dpr);
      }
      if (wake > 0.02) { ctx!.strokeStyle = rgba(glow ? [255, 255, 255] : col[0], wake * 0.6); ctx!.lineWidth = 2.5 * dpr; ctx!.beginPath(); ctx!.arc(cx, cy, R * (1.1 + (1 - wake) * 1.4), 0, 6.29); ctx!.stroke(); }
      ctx!.globalCompositeOperation = "source-over";
      cv!.style.cursor = P.down ? "grabbing" : hov > 0.05 ? "grab" : "default";
    }
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf); io.disconnect();
      cv.removeEventListener("pointerenter", onEnter); cv.removeEventListener("pointerleave", onLeave);
      cv.removeEventListener("pointerdown", onDown); window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp);
    };
  }, [size]);

  return (
    <canvas ref={ref} role="img" aria-label={label || `Meera is ${state}`} className={cn("block shrink-0 touch-none", className)} style={{ width: size, height: size }} />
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

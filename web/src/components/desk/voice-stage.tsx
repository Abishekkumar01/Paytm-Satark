"use client";
// Meera's full-screen voice stage, in the Paytm house style: a white canvas, Paytm navy (#002E6E) for
// structure and text, Paytm sky blue (#00BAF2) for life. Three columns:
//   left   · the desk's numbers and the charts Meera draws while she talks
//   centre · the orb on a pearl disc (swells with your voice, turns slowly while thinking, pulses as she
//            speaks), captions with the spoken word marked, a voice waveform, the turn stepper, a composer
//   right  · the whole conversation with turn tags, then the follow-up questions
// Everything moves slowly and crossfades: no blinking, no snapping, no fast spinners.
import { LogoMark } from "@/components/brand/logo";
import * as React from "react";
import { AnimatePresence, motion, animate } from "motion/react";
import { Activity, ArrowUp, AudioLines, Brain, Check, ChevronDown, ChevronLeft, ChevronRight, Clock3, Ear, Landmark, MessageSquareWarning, Mic, MicOff, ReceiptIndianRupee, ShieldAlert, Square, Store, Target, TrendingUp, Volume2, VolumeX, Wallet, X, Zap, type LucideIcon } from "lucide-react";
import NumberFlow from "@number-flow/react";
import type { StaffOverview, StaffRole } from "@/lib/api";
import type { SaathiMessage } from "@/components/saathi/saathi-provider";
import { useSaathiLive } from "@/components/saathi/saathi-provider";
import { VoiceOrb, type OrbState } from "@/components/saathi/voice-orb";
import { SaathiCardView } from "@/components/saathi/saathi-cards";
import { UploadShotButton } from "./screen-check";
import { VizStage, type VizSpec } from "./viz-stage";
import { RoleMark } from "@/components/ui/role-mark";

const NAVY = "#002E6E";
const SKY = "#00BAF2";
const LABEL: Record<OrbState, string> = {
  off: "Tap the orb to talk", connecting: "Getting ready", listening: "Listening", hearing: "Hearing you",
  thinking: "Thinking", speaking: "Meera is speaking", muted: "Muted · she still answers", error: "Voice offline · type below",
};
const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const thin = "[scrollbar-width:thin] [scrollbar-color:#cfd9e4_transparent]";

/** hold a voice state a moment before showing it, so quick listening/hearing blips never flicker the screen */
function useSteady(v: OrbState): OrbState {
  const [s, setS] = React.useState(v);
  React.useEffect(() => {
    if (v === s) return;
    const quiet = (x: OrbState) => x === "listening" || x === "hearing";
    const wait = quiet(v) && quiet(s) ? 650 : v === "connecting" ? 900 : v === "listening" ? 350 : 120;
    const id = window.setTimeout(() => setS(v), wait);
    return () => window.clearTimeout(id);
  }, [v, s]);
  return s;
}

/* ------------------------------------------------------------------ backdrop: white canvas, slow washes */
const WASH: Partial<Record<OrbState, string>> = {
  listening: "radial-gradient(60vw 46vh at 50% 40%, rgba(0,186,242,.14), transparent 70%)",
  hearing: "radial-gradient(60vw 46vh at 50% 40%, rgba(0,186,242,.22), transparent 70%)",
  thinking: "radial-gradient(60vw 46vh at 50% 40%, rgba(0,46,110,.10), transparent 70%)",
  speaking: "radial-gradient(60vw 46vh at 50% 40%, rgba(0,186,242,.18), transparent 70%), radial-gradient(40vw 30vh at 50% 85%, rgba(0,46,110,.06), transparent 70%)",
  muted: "radial-gradient(60vw 46vh at 50% 40%, rgba(120,130,150,.1), transparent 70%)",
};
function Backdrop({ state }: { state: OrbState }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const level = useSaathiLive((s) => s.level);
  const mic = useSaathiLive((s) => s.mic);
  const out = useSaathiLive((s) => s.out);
  React.useEffect(() => { ref.current?.style.setProperty("--lvl", String(Math.min(1, Math.max(level * 2, Math.sqrt(Math.max(0, mic - 0.01)) * 2.3, Math.sqrt(Math.max(0, out - 0.005)) * 2.1)))); }, [level, mic, out]);
  return (
    <div ref={ref} className="pointer-events-none absolute inset-0 overflow-hidden bg-[#F5F8FC]" style={{ ["--lvl" as string]: "0" }}>
      <div className="absolute inset-0" style={{ background: "radial-gradient(60vw 55vh at 0% 0%, rgba(0,186,242,.22), transparent 70%), radial-gradient(55vw 55vh at 100% 0%, rgba(0,46,110,.14), transparent 70%), radial-gradient(55vw 60vh at 0% 100%, rgba(0,46,110,.12), transparent 70%), radial-gradient(60vw 60vh at 100% 100%, rgba(0,186,242,.2), transparent 70%)" }} />
      <div className="absolute -left-[20%] -top-[30%] h-[90vh] w-[90vh] rounded-full" style={{ background: "radial-gradient(circle, rgba(0,186,242,.12), transparent 62%)", animation: "pw1 48s ease-in-out infinite alternate" }} />
      <div className="absolute -right-[15%] top-[10%] h-[80vh] w-[80vh] rounded-full" style={{ background: "radial-gradient(circle, rgba(0,46,110,.07), transparent 62%)", animation: "pw2 56s ease-in-out infinite alternate" }} />
      {/* one layer per state, crossfaded (gradients cannot transition, opacity can) */}
      {(Object.keys(WASH) as OrbState[]).map((k) => (
        <div key={k} className="absolute inset-0 transition-opacity duration-[1600ms] ease-in-out" style={{ background: WASH[k], opacity: state === k ? 1 : 0 }} />
      ))}
      {/* a soft bloom that follows the voice */}
      <div className="absolute left-1/2 top-[40%] h-[60vh] w-[60vh] rounded-full transition-[opacity,transform] duration-300 ease-out"
        style={{ background: "radial-gradient(circle, rgba(0,186,242,.16), transparent 64%)", opacity: "calc(var(--lvl) * .9)", transform: "translate(-50%,-50%) scale(calc(.95 + var(--lvl) * .15))" }} />
      {/* the louder the voice, the wider and brighter the blue bloom behind Meera */}
      <div className="absolute left-1/2 top-[40%] h-[78vh] w-[78vh] rounded-full transition-opacity duration-500 ease-out"
        style={{ background: "radial-gradient(circle, rgba(0,140,230,.12), rgba(0,46,110,.05) 45%, transparent 66%)", opacity: "max(0, calc((var(--lvl) - .25) * 1.6))", transform: "translate(-50%,-50%)" }} />
      <div className="absolute left-1/2 top-[40%] h-[62vh] w-[62vh] rounded-full transition-opacity duration-500 ease-out"
        style={{ background: "radial-gradient(circle, rgba(0,186,242,.16), rgba(0,120,200,.06) 40%, transparent 64%)", opacity: "max(0, calc((var(--lvl) - .5) * 2))", transform: "translate(-50%,-50%)" }} />
      <div className="absolute inset-0" style={{ backgroundImage: "radial-gradient(rgba(0,46,110,.08) 1px, transparent 1.2px)", backgroundSize: "22px 22px", maskImage: "radial-gradient(ellipse at 50% 40%, #000 15%, transparent 70%)" }} />
      <style>{`@keyframes pw1{to{transform:translate(10vw,8vh)}}@keyframes pw2{to{transform:translate(-8vw,-6vh)}}@keyframes pdot{0%,100%{opacity:.35;transform:translateY(0)}50%{opacity:1;transform:translateY(-2px)}}@keyframes pbreathe{0%,100%{box-shadow:0 0 0 0 rgba(0,186,242,.35)}50%{box-shadow:0 0 0 6px rgba(0,186,242,0)}}`}</style>
    </div>
  );
}

/* ------------------------------------------------------------------ desk switcher (click, or just say "switch to …") */
function DeskSwitcher({ me, roles, onRole, open, setOpen }: { me?: StaffRole; roles: StaffRole[]; onRole?: (key: string) => void;
  open: boolean; setOpen: React.Dispatch<React.SetStateAction<boolean>> }) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } };
    window.addEventListener("pointerdown", off); window.addEventListener("keydown", esc, true);
    return () => { window.removeEventListener("pointerdown", off); window.removeEventListener("keydown", esc, true); };
  }, [open]);
  const name = (r: StaffRole) => (r.key === "merchant" ? "Merchant" : r.title.split(",")[0]);
  return (
    <div ref={ref} className="relative z-[100]">

      <button onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}
        className={`flex items-center gap-2 rounded-full border bg-white py-1 pl-1 pr-2.5 text-left shadow-sm transition-colors hover:bg-[#F2F7FC] ${open ? "border-[#00BAF2]/60 ring-2 ring-[#00BAF2]/15" : "border-[#E2EAF3]"}`}>
        {me && <RoleMark role={me.key} size={26} active />}
        <span className="leading-tight">
          <span className="block text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#6B7F99]">Desk</span>
          <span className="block text-[12.5px] font-bold text-[#002E6E]">{me ? (me.key === "merchant" ? "Merchant · Rekha Tiffin Centre" : name(me)) : "…"}</span>
        </span>
        <ChevronDown className={`size-4 text-[#6B7F99] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div key="menu" initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.98 }} transition={{ duration: 0.18 }}
            role="listbox" className="absolute left-0 top-[calc(100%+8px)] z-[100] w-[360px] rounded-2xl border border-[#E2EAF3] bg-white p-1.5 shadow-[0_24px_60px_-20px_rgba(0,46,110,.35)] backdrop-blur-xl">
            <div className="px-2.5 pb-1 pt-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#6B7F99]">Switch desk</div>
            {roles.map((r) => {
              const on = r.key === me?.key;
              return (
                <button key={r.key} role="option" aria-selected={on} onClick={() => { setOpen(false); if (!on) onRole?.(r.key); }}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors ${on ? "bg-[#E6F6FD]" : "hover:bg-[#F2F7FC]"}`}>
                  <RoleMark role={r.key} size={30} active={on} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-[#002E6E]">{name(r)}</span>
                    <span className="block truncate text-[11px] text-[#6B7F99]">{r.key === "merchant" ? "Rekha Tiffin Centre" : r.scope}</span>
                  </span>
                  <span className="rounded-md bg-[#F2F7FC] px-1.5 py-0.5 text-[10px] font-bold text-[#3D5272]">{r.level}</span>
                  {on && <Check className="size-4 text-[#0A7FC0]" />}
                </button>
              );
            })}
            <div className="mt-1 border-t border-[#E2EAF3] px-2.5 pb-1 pt-2 text-[11.5px] text-[#5B7090]">
              Or just say: <span className="font-semibold text-[#002E6E]">&ldquo;Switch to Nodal Officer&rdquo;</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ------------------------------------------------------------------ what you just said: shown briefly, then it fades */
function Heard({ text }: { text?: string }) {
  const t = (text || "").trim();
  const short = t.split(/\s+/).length > 9 ? t.split(/\s+/).slice(-9).join(" ") + "…" : t;
  return (
    <AnimatePresence mode="wait">
      {t && (
        <motion.div key={t} initial={{ opacity: 0, y: 6, filter: "blur(4px)" }} animate={{ opacity: [0, 1, 1, 0.35], y: 0, filter: "blur(0px)" }}
          transition={{ duration: 7, times: [0, 0.06, 0.75, 1], ease: "easeOut" }} exit={{ opacity: 0 }}
          className="mx-auto flex max-w-full items-center justify-center gap-1.5 text-[13px] text-[#5B7090]">
          <span className="rounded-full bg-[#E6F6FD] px-1.5 py-px text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#0A7FC0]">You</span>
          <span className="truncate italic" style={{ color: NAVY }}>&ldquo;{short}&rdquo;</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------------ waveform: a slim live strip of the voice */
function Wave({ state }: { state: OrbState }) {
  // A borderless, blended voice ribbon: three layered flowing curves (no box, edges fade into the page).
  // Amplitude follows the live voice (yours while hearing, Meera's while speaking); thinking sends a soft
  // light travelling along a calm line; idle breathes gently.
  const cv = React.useRef<HTMLCanvasElement>(null);
  const lvl = React.useRef({ mic: 0, out: 0 });
  const st = React.useRef(state);
  st.current = state;
  const mic = useSaathiLive((s) => s.mic);
  const out = useSaathiLive((s) => s.out);
  lvl.current = { mic, out };
  React.useEffect(() => {
    const c = cv.current; if (!c) return;
    const ctx = c.getContext("2d"); if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = 560, H = 64; c.width = W * dpr; c.height = H * dpr; ctx.scale(dpr, dpr);
    type C3 = [number, number, number];
    const COL: Record<string, [C3, C3]> = {
      hearing: [[0, 205, 200], [0, 186, 242]], speaking: [[0, 46, 110], [0, 140, 230]],
      thinking: [[92, 88, 222], [0, 186, 242]], listening: [[0, 186, 242], [10, 91, 176]], other: [[150, 165, 185], [180, 192, 208]],
    };
    let raf = 0, t = 0, e = 0;
    let ca: C3 = COL.listening[0], cb: C3 = COL.listening[1];
    const mixc = (x: C3, y: C3, k: number): C3 => [x[0] + (y[0] - x[0]) * k, x[1] + (y[1] - x[1]) * k, x[2] + (y[2] - x[2]) * k];
    const rgba = (q: C3, a: number) => `rgba(${q[0] | 0},${q[1] | 0},${q[2] | 0},${a})`;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      t += 1 / 60;
      const s = st.current, { mic, out } = lvl.current;
      const pal = COL[s] || COL.other;
      ca = mixc(ca, pal[0], 0.06); cb = mixc(cb, pal[1], 0.06);
      let raw = s === "speaking" ? Math.sqrt(Math.max(0, out - 0.005)) * 2.1 : s === "hearing" || s === "listening" ? Math.sqrt(Math.max(0, mic - 0.01)) * 2.3 : 0;
      if (s === "speaking" && out < 0.02) raw = 0.35 + 0.25 * Math.abs(Math.sin(t * 6.1) * Math.cos(t * 2.2));
      raw = Math.min(1, raw);
      e += (raw - e) * (raw > e ? 0.3 : 0.06);
      ctx.clearRect(0, 0, W, H);
      const mid = H / 2, base = s === "thinking" ? 0.06 : 0.05;
      const layers = [
        { f: 1.6, sp: 2.2, a: 1, w: 2.2, al: 0.95 },
        { f: 2.4, sp: -1.7, a: 0.7, w: 1.4, al: 0.55 },
        { f: 3.3, sp: 2.9, a: 0.45, w: 1, al: 0.35 },
      ];
      for (const L of layers) {
        const amp = (base + e * 0.85) * (H / 2 - 4) * L.a;
        const g = ctx.createLinearGradient(0, 0, W, 0);
        g.addColorStop(0, rgba(ca, 0)); g.addColorStop(0.25, rgba(ca, L.al)); g.addColorStop(0.5, rgba(cb, L.al));
        g.addColorStop(0.75, rgba(ca, L.al)); g.addColorStop(1, rgba(ca, 0));
        ctx.strokeStyle = g; ctx.lineWidth = L.w; ctx.lineCap = "round";
        ctx.shadowColor = rgba(cb, 0.5); ctx.shadowBlur = e > 0.08 ? 10 * e : 0;
        ctx.beginPath();
        for (let x = 0; x <= W; x += 3) {
          const u = x / W, env = Math.pow(Math.sin(Math.PI * u), 2.2); // taper at both ends
          const y = mid + Math.sin(u * Math.PI * 2 * L.f + t * L.sp) * amp * env * (0.75 + 0.25 * Math.sin(t * 1.3 + u * 7));
          if (x) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        }
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      if (s === "thinking") {
        // a soft light gliding along the line
        const px = ((t * 0.45) % 1) * W;
        const gl = ctx.createRadialGradient(px, mid, 0, px, mid, 46);
        gl.addColorStop(0, rgba(cb, 0.55)); gl.addColorStop(1, rgba(cb, 0));
        ctx.fillStyle = gl; ctx.fillRect(px - 46, 0, 92, H);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  const who = state === "speaking" ? "Meera is speaking" : state === "hearing" ? "Hearing you" : state === "thinking" ? "Thinking" : state === "listening" ? "Listening" : "Idle";
  const live = state === "hearing" || state === "speaking";
  return (
    <div className="relative flex flex-col items-center">
      <canvas ref={cv} className="h-[64px] w-[min(560px,80vw)]" aria-hidden
        style={{ maskImage: "linear-gradient(90deg, transparent, #000 18%, #000 82%, transparent)", WebkitMaskImage: "linear-gradient(90deg, transparent, #000 18%, #000 82%, transparent)" }} />
      <span className="-mt-1 flex items-center gap-1.5">
        <span className="relative flex size-1.5">
          {live && <span className="absolute inset-0 animate-ping rounded-full opacity-60" style={{ background: state === "speaking" ? NAVY : SKY }} />}
          <span className="relative size-1.5 rounded-full transition-colors duration-500" style={{ background: state === "speaking" ? NAVY : live || state === "listening" ? SKY : "#B4C2D3" }} />
        </span>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={who} initial={{ opacity: 0, y: 3, filter: "blur(3px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -3, filter: "blur(3px)" }} transition={{ duration: 0.3 }}
            className="text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: state === "speaking" ? NAVY : "#3C7DB5" }}>{who}</motion.span>
        </AnimatePresence>
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ duplex meters: you and Meera, both at once */
function Meters() {
  const mic = useSaathiLive((s) => s.mic);
  const out = useSaathiLive((s) => s.out);
  const bar = (v: number, label: string, grad: string) => (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative h-36 w-1.5 overflow-hidden rounded-full bg-[#002E6E]/10">
        <div className="absolute inset-x-0 bottom-0 rounded-full transition-[height] duration-100 ease-out" style={{ height: `${Math.min(100, Math.sqrt(Math.max(0, v - 0.012)) * 190)}%`, background: grad }} />
      </div>
      <span className="text-[9.5px] font-bold uppercase tracking-[0.18em] text-[#5B7090]">{label}</span>
    </div>
  );
  return (
    <div className="pointer-events-none absolute inset-y-0 left-[3%] right-[3%] flex items-center justify-between">
      {bar(mic, "You", "linear-gradient(0deg,#00BAF2,#7FDBFA)")}
      {bar(out, "Meera", "linear-gradient(0deg,#002E6E,#1E6FD9)")}
    </div>
  );
}

/* ------------------------------------------------------------------ captions: spoken words in navy, the current one marked */
function Caption({ text, upto, small }: { text: string; upto: number; small?: boolean }) {
  const words = text.split(/\s+/).filter(Boolean);
  // long answers: keep the word being spoken in view inside the caption box (never push into the waveform)
  
  const n = words.length;
  const size = small ? "text-[15px] leading-snug"
    : n > 85 ? "text-[clamp(15px,2vh,18px)] leading-normal"
    : n > 55 ? "text-[clamp(15.5px,2.1vh,19px)] leading-normal"
    : n > 30 ? "text-[clamp(15.5px,2.05vh,20px)] leading-normal"
    : "text-[clamp(17px,2.3vh,23px)] leading-relaxed";
  return (
    <p className={`${size} font-medium`}>
      {words.map((w, i) => (
        <motion.span key={i + w} className="mr-[.26em] inline-block rounded px-0.5 transition-colors duration-500"
          style={{ color: i < upto ? NAVY : "#9AA9BB", background: i === upto - 1 ? "rgba(0,186,242,.14)" : "transparent" }}
          initial={{ opacity: 0, y: 6, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1], delay: Math.min(i, 30) * 0.018 }}>
          {w}
        </motion.span>
      ))}
    </p>
  );
}

/* ------------------------------------------------------------------ left column: numbers + charts */
function CountUp({ value, fmt }: { value: number; fmt: (n: number) => string }) {
  const [v, setV] = React.useState(value);
  const from = React.useRef(0);
  React.useEffect(() => { const c = animate(from.current, value, { duration: 1.1, ease: "easeOut", onUpdate: setV }); from.current = value; return () => c.stop(); }, [value]);
  return <>{fmt(v)}</>;
}
function kpiFmt(unit: string): (n: number) => string {
  const u = (unit || "").trim();
  if (u === "₹" || u.toLowerCase() === "inr" || u.toLowerCase() === "rs") return inr;
  return (x) => Math.round(x).toLocaleString("en-IN") + (u ? (u === "%" ? "%" : " " + u) : "");
}
const card = "rounded-xl border border-slate-200/70 bg-white/80 backdrop-blur-md shadow-[0_1px_2px_rgba(16,24,40,.04),0_10px_28px_-18px_rgba(0,46,110,.28)]";
const cap = "text-[11px] font-medium text-slate-500";
/** A card with a soft spotlight that follows the pointer (subtle, light-theme). */
function Spot({ className = "", children }: { className?: string; children: React.ReactNode }) {
  const r = React.useRef<HTMLDivElement>(null);
  const move = (ev: React.PointerEvent) => {
    const el = r.current; if (!el) return;
    const b = el.getBoundingClientRect();
    el.style.setProperty("--sx", `${ev.clientX - b.left}px`); el.style.setProperty("--sy", `${ev.clientY - b.top}px`);
  };
  return (
    <div ref={r} onPointerMove={move} className={`group relative overflow-hidden ${card} transition-[border-color,box-shadow] duration-300 hover:border-sky-200 ${className}`}>
      <div className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: "radial-gradient(220px circle at var(--sx,50%) var(--sy,50%), rgba(0,186,242,.10), transparent 70%)" }} />
      <div className="relative">{children}</div>
    </div>
  );
}
const KPI_ICON: [RegExp, LucideIcon][] = [
  [/earn|sales|revenue|collect/i, TrendingUp], [/safe|spend|wallet|balance/i, Wallet], [/pending|due|clock|past|tat|turnaround/i, Clock3],
  [/owed|refund|compensation/i, ReceiptIndianRupee], [/fraud|scam|alert|risk|freeze/i, ShieldAlert], [/complaint|grievance|case|ticket|open/i, MessageSquareWarning],
  [/rbi|cms|ombudsman/i, Landmark], [/visit|beat|merchant|soundbox/i, Store],
];
const kpiIcon = (label: string) => KPI_ICON.find(([re]) => re.test(label))?.[1] ?? Activity;
function KpiTile({ k, i }: { k: { label: string; value: number; unit: string; tone: string }; i: number }) {
  const Icon = kpiIcon(k.label);
  const u = (k.unit || "").trim();
  const money = u === "₹" || /^(inr|rs)$/i.test(u);
  const pct = u === "%";
  const bad = k.tone === "bad" && Number(k.value) > 0;
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.06 + i * 0.06, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}>
      <Spot className="p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[11.5px] font-medium text-slate-500">{k.label}</span>
          <span className={`grid size-6 shrink-0 place-items-center rounded-md border ${bad ? "border-rose-200 bg-rose-50 text-rose-600" : "border-sky-100 bg-sky-50 text-[#0A5BB0]"}`}>
            <Icon className="size-3.5" strokeWidth={1.8} />
          </span>
        </div>
        <div className="mt-1.5 text-[20px] font-semibold leading-none tracking-tight tabular-nums" style={{ color: bad ? "#B42335" : NAVY }}>
          <NumberFlow value={Number(k.value) || 0} locales="en-IN"
            format={money ? { style: "currency", currency: "INR", maximumFractionDigits: 0 } : pct ? { maximumFractionDigits: 1 } : { maximumFractionDigits: 0 }}
            suffix={pct ? "%" : !money && u ? ` ${u}` : undefined} />
        </div>
      </Spot>
    </motion.div>
  );
}
function Bars({ title, items, unit }: { title: string; items: { label: string; value: number }[]; unit?: string }) {
  // A fine area chart: smooth line, gradient fill, hover read-out. Replaces chunky bars.
  const pts = items.slice(-8);
  const [hv, setHv] = React.useState<number | null>(null);
  const W = 300, H = 96, P = 6;
  const max = Math.max(1, ...pts.map((p) => p.value));
  const xy = pts.map((p, i) => [P + (i * (W - 2 * P)) / Math.max(1, pts.length - 1), H - 8 - (p.value / max) * (H - 22)] as [number, number]);
  const path = xy.reduce((d, [x, y], i) => {
    if (!i) return `M${x},${y}`;
    const [px, py] = xy[i - 1], cx = (px + x) / 2;
    return `${d} C${cx},${py} ${cx},${y} ${x},${y}`;
  }, "");
  const total = pts.reduce((a, b) => a + b.value, 0);
  const fmt = (v: number) => (unit === "₹" ? inr(v) : v.toLocaleString("en-IN"));
  const show = hv ?? pts.length - 1;
  return (
    <Spot className="p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className={cap}>{title}</span>
        <span className="text-[11px] text-slate-400">{pts[show]?.label}</span>
      </div>
      <div className="mt-0.5 flex items-baseline gap-2">
        <span className="text-[18px] font-semibold tracking-tight tabular-nums" style={{ color: NAVY }}>{fmt(pts[show]?.value ?? 0)}</span>
        <span className="text-[11px] text-slate-400">total {fmt(total)}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 h-24 w-full overflow-visible" onPointerLeave={() => setHv(null)}
        onPointerMove={(ev) => { const b = (ev.currentTarget as SVGSVGElement).getBoundingClientRect(); const u = (ev.clientX - b.left) / b.width; setHv(Math.max(0, Math.min(pts.length - 1, Math.round(u * (pts.length - 1))))); }}>
        <defs>
          <linearGradient id="vs-area" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={SKY} stopOpacity=".28" /><stop offset="100%" stopColor={SKY} stopOpacity="0" /></linearGradient>
          <linearGradient id="vs-line" x1="0" x2="1"><stop offset="0%" stopColor="#0A5BB0" /><stop offset="100%" stopColor={SKY} /></linearGradient>
        </defs>
        {[0.33, 0.66].map((f) => <line key={f} x1={0} x2={W} y1={H - 8 - f * (H - 22)} y2={H - 8 - f * (H - 22)} stroke="#E8EEF5" strokeDasharray="3 4" />)}
        {xy.length > 1 && <motion.path d={`${path} L${xy[xy.length - 1][0]},${H - 8} L${xy[0][0]},${H - 8} Z`} fill="url(#vs-area)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.9, delay: 0.3 }} />}
        <motion.path d={path} fill="none" stroke="url(#vs-line)" strokeWidth={2} strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, ease: "easeInOut" }} />
        {xy[show] && <>
          <line x1={xy[show][0]} x2={xy[show][0]} y1={6} y2={H - 8} stroke="#CFE6F5" />
          <circle cx={xy[show][0]} cy={xy[show][1]} r={7} fill={SKY} opacity={0.18} />
          <circle cx={xy[show][0]} cy={xy[show][1]} r={3.4} fill="#fff" stroke="#0A5BB0" strokeWidth={2} />
        </>}
      </svg>
      <div className="mt-0.5 flex justify-between px-0.5">
        {pts.map((p, i) => <span key={p.label + i} className={`text-[10px] ${i === show ? "font-semibold text-[#0A5BB0]" : "text-slate-400"}`}>{p.label}</span>)}
      </div>
    </Spot>
  );
}
function Ring({ title, items }: { title: string; items: { label: string; value: number }[] }) {
  const tot = items.reduce((a, b) => a + b.value, 0) || 1;
  const cols = [NAVY, SKY, "#12A383", "#6C7BD9", "#F2A93B", "#94A3B8"];
  let acc = 0;
  return (
    <div className={`${card} p-3`}>
      <div className={`${cap} mb-2`}>{title}</div>
      <div className="flex items-center gap-3">
        <svg viewBox="0 0 42 42" className="size-24 shrink-0 -rotate-90">
          <circle cx="21" cy="21" r="15.9" fill="none" stroke="#EEF3F8" strokeWidth="5" />
          {items.slice(0, 6).map((it, i) => {
            const f = (it.value / tot) * 100, off = acc; acc += f;
            return <motion.circle key={it.label} cx="21" cy="21" r="15.9" fill="none" stroke={cols[i]} strokeWidth="5" strokeDashoffset={-off}
              initial={{ strokeDasharray: "0 100" }} animate={{ strokeDasharray: `${f} ${100 - f}` }} transition={{ duration: 1.1, delay: 0.2 + i * 0.12, ease: "easeOut" }} />;
          })}
        </svg>
        <div className="min-w-0 space-y-1">
          {items.slice(0, 5).map((it, i) => <div key={it.label} className="flex items-center gap-1.5 text-[11px] text-[#3D5272]"><span className="size-2 shrink-0 rounded-full" style={{ background: cols[i] }} /><span className="truncate">{it.label}</span><b className="ml-auto pl-1" style={{ color: NAVY }}>{it.value}</b></div>)}
        </div>
      </div>
    </div>
  );
}
function LeftPanel({ ov, me }: { ov: StaffOverview | null; me?: StaffRole }) {
  if (!ov) return <div className={`${card} h-40`} />;
  const bars = ov.week?.length ? { t: "Sales · last 7 days", i: ov.week, u: "₹" }
    : ov.region?.trend?.length ? { t: "Resolved per day", i: ov.region.trend.map((x) => ({ label: x.label, value: x.resolved })), u: "" }
    : ov.ladder?.length ? { t: "Where the cases sit", i: ov.ladder, u: "" }
    : ov.activations?.length ? { t: "Activations", i: ov.activations, u: "" } : null;
  const ring = ov.region?.by_category?.length ? { t: "Top complaint reasons", i: ov.region.by_category }
    : ov.scam_types?.length ? { t: "Scam types this week", i: ov.scam_types } : null;
  const cases = (ov.cases || []).filter((c) => c.open).slice(0, 3);
  return (
    <div className="space-y-3">
      <div className="px-0.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-slate-400">{me?.title || "Live board"}</div>
      <div className="grid grid-cols-2 gap-2">
        {ov.kpis.slice(0, 4).map((k, i) => <KpiTile key={k.label} k={k} i={i} />)}
      </div>
      {bars && <Bars title={bars.t} items={bars.i} unit={bars.u} />}
      {ring && <Ring title={ring.t} items={ring.i} />}
      {ov.goal && (() => {
        const pc = Math.min(100, (ov.goal.saved / Math.max(1, ov.goal.target)) * 100);
        return (
          <Spot className="p-3">
            <div className="flex items-center gap-2">
              <span className="grid size-6 place-items-center rounded-md border border-sky-100 bg-sky-50 text-[#0A5BB0]"><Target className="size-3.5" strokeWidth={1.8} /></span>
              <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-slate-700">{ov.goal.name}</span>
              <span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-[#0A5BB0]">{Math.round(pc)}%</span>
            </div>
            <div className="relative mt-2.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
              <motion.div className="relative h-full overflow-hidden rounded-full" style={{ background: `linear-gradient(90deg, #0A5BB0, ${SKY})` }} initial={{ width: 0 }} animate={{ width: `${pc}%` }} transition={{ duration: 1.2, ease: "easeOut" }}>
                <span className="absolute inset-y-0 w-10 -skew-x-12 bg-white/50 blur-[2px]" style={{ animation: "vsshine 2.6s ease-in-out infinite" }} />
              </motion.div>
            </div>
            <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-slate-500"><span>{inr(ov.goal.saved)} saved</span><span>of {inr(ov.goal.target)}</span></div>
            <style>{`@keyframes vsshine{0%{left:-40px}60%,100%{left:110%}}`}</style>
          </Spot>
        );
      })()}
      {cases.length > 0 && (
        <Spot className="py-2">
          <div className="flex items-center justify-between px-3 pb-1">
            <span className={cap}>Open complaints</span>
            <span className="rounded-md bg-slate-100 px-1.5 text-[10.5px] font-semibold tabular-nums text-slate-600">{cases.length}</span>
          </div>
          {cases.map((c) => (
            <div key={c.id} className="flex items-center gap-2.5 border-t border-slate-100 px-3 py-1.5 text-[12px] first-of-type:border-t-0">
              <span className={`size-1.5 shrink-0 rounded-full ring-4 ${c.clock === "breached" ? "bg-rose-500 ring-rose-100" : c.clock === "due" ? "bg-amber-400 ring-amber-100" : "bg-emerald-500 ring-emerald-100"}`} />
              <span className="shrink-0 rounded border border-slate-200 bg-slate-50 px-1 font-mono text-[10.5px] font-semibold text-slate-700">{c.id}</span>
              <span className="truncate text-slate-600">{c.title}</span>
              <ChevronRight className="ml-auto size-3.5 shrink-0 text-slate-300" />
            </div>
          ))}
        </Spot>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ right column: conversation */
function Conversation({ messages, onAsk }: { messages: SaathiMessage[]; onAsk: (q: string) => void }) {
  const end = React.useRef<HTMLDivElement>(null);
  // scroll only the conversation box, never the page
  React.useEffect(() => { const box = end.current?.parentElement?.parentElement; if (box) box.scrollTo({ top: box.scrollHeight, behavior: "smooth" }); }, [messages.length, messages[messages.length - 1]?.pending]);
  let turn = 0;
  const shown = messages.slice(-24);
  return (
    <div className="space-y-3">
      {shown.length === 0 && <div className="rounded-xl border border-dashed border-[#CFDBE8] p-4 text-[12.5px] text-[#6B7F99]">Your conversation with Meera shows here, turn by turn.</div>}
      {shown.map((m) => {
        if (m.role === "user") turn += 1;
        const t = turn;
        return (
          <motion.div key={m.id} initial={{ opacity: 0, y: 10, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} className={m.role === "user" ? "ml-8" : "mr-4"}>
            <div className={`mb-0.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] ${m.role === "user" ? "justify-end text-[#5B7090]" : "text-[#0079B8]"}`}>
              {m.role === "user" ? <><span>You · {m.via}</span><span className="rounded bg-[#E8EEF5] px-1 text-[#3D5272]">T{t}</span></> : <><span className="size-1.5 rounded-full" style={{ background: SKY }} /><span>Meera</span>{m.intent && <span className="truncate font-medium normal-case tracking-normal text-[#94A3B8]">· {m.intent.replace(/[._]/g, " ")}</span>}</>}
            </div>
            <div className={`rounded-2xl px-3 py-2 text-[13px] leading-snug ${m.role === "user" ? "rounded-tr-md bg-[#E6F6FD] text-[#002E6E]" : "rounded-tl-md border border-[#E2EAF3] bg-white text-[#24364F] shadow-sm"}`}>
              {m.pending ? <span className="flex gap-1 py-1">{[0, 1, 2].map((i) => <span key={i} className="size-1.5 rounded-full bg-[#8FB8D6]" style={{ animation: `pdot 1.4s ease-in-out ${i * 0.18}s infinite` }} />)}</span>
                : m.error ? <span className="text-rose-600">{m.error.message}</span> : (m.display || m.text)}
            </div>
            {m.role === "saathi" && !m.pending && m.options?.length && !m.answered ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5">{m.options.map((o) => <button key={o} onClick={() => onAsk(o)} className="rounded-full border border-[#00BAF2]/40 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-[#002E6E] transition-colors hover:bg-[#E6F6FD]">{o}</button>)}</div>
            ) : null}
          </motion.div>
        );
      })}
      <div ref={end} />
    </div>
  );
}

/* ------------------------------------------------------------------ the turn as a stepper */
const STEPS = [
  { k: "Listen", I: Ear }, { k: "Hear", I: AudioLines }, { k: "Understand", I: Brain }, { k: "Act", I: Zap }, { k: "Speak", I: Volume2 },
];
function Stepper({ state, intent }: { state: OrbState; intent?: string }) {
  const at = state === "listening" ? 0 : state === "hearing" ? 1 : state === "thinking" ? 2 : state === "speaking" ? 4 : -1;
  return (
    <div className="mx-auto w-full max-w-[600px]">
      <div className="relative flex items-center gap-1 rounded-full border border-white/90 bg-white/55 p-1 shadow-[0_14px_36px_-22px_rgba(0,46,110,.45),inset_0_1px_0_#fff] backdrop-blur-xl">
        {STEPS.map(({ k, I }, i) => {
          const run = i === at, done = at >= 0 && i < at;
          return (
            <div key={k} className="relative flex flex-1 items-center justify-center gap-1.5 rounded-full px-2 py-1">
              {run && (
                <motion.span layoutId="step-glow" className="absolute inset-0 rounded-full"
                  style={{ background: `linear-gradient(135deg, ${NAVY}, #0A5BB0 55%, ${SKY})`, boxShadow: "0 8px 22px -8px rgba(0,120,210,.7), inset 0 1px 0 rgba(255,255,255,.35)" }}
                  transition={{ type: "spring", stiffness: 380, damping: 34 }} />
              )}
              {run && <span className="absolute inset-0 rounded-full" style={{ animation: "pbreathe 2.2s ease-in-out infinite" }} />}
              <span className="relative grid size-5 place-items-center">
                {done
                  ? <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 26 }} className="grid size-5 place-items-center rounded-full" style={{ background: "#E6F6FD" }}><Check className="size-3" style={{ color: "#0A7FC0" }} strokeWidth={3} /></motion.span>
                  : <I className="size-4 transition-colors duration-300" style={{ color: run ? "#fff" : "#9AAFC6" }} />}
              </span>
              <span className="relative text-[11.5px] font-semibold transition-colors duration-300" style={{ color: run ? "#fff" : done ? NAVY : "#8DA0B8" }}>{k}</span>
            </div>
          );
        })}
      </div>
      <div className="mt-1 h-4 text-center text-[10.5px] text-[#6B7F99]">
        <AnimatePresence>{intent && at >= 2 && <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>understood · <b className="font-semibold" style={{ color: NAVY }}>{intent.replace(/[._]/g, " ")}</b></motion.span>}</AnimatePresence>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ the control row */
function Controls(p: { state: OrbState; voiceLive: boolean; muted: boolean; lang: string; text: string; setText: (s: string) => void; submit: () => void;
  onMic: () => void; onStop: () => void; onMute: () => void; onLang: (l: "en" | "kn") => void; showLang?: boolean;
  speakerOff?: boolean; onSpeaker?: () => void; onShot?: (t: string) => void; nudgeShot?: boolean }) {
  const speaking = p.state === "speaking" || p.state === "thinking";
  const micOn = p.voiceLive && !p.muted;
  const round = "grid size-11 shrink-0 place-items-center rounded-full border shadow-sm transition-all duration-300";
  const tag = "mt-1 block text-center text-[10px] font-semibold leading-none";
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2.5">
        {/* YOUR mic: mutes only you (noise in the room is not sent); Meera keeps talking */}
        <div className="flex shrink-0 flex-col items-center">
          <button onClick={p.onMic} title={!p.voiceLive ? "Start talking" : p.muted ? "Turn your mic on (M)" : "Mute your mic (M). Meera keeps talking"} aria-label="Your microphone" aria-pressed={micOn}
            className={`${round} size-12 ${micOn ? "border-transparent text-white shadow-[0_0_0_6px_rgba(0,186,242,.18)]" : p.voiceLive ? "border-rose-200 bg-rose-50 text-rose-600" : "border-transparent text-white"}`}
            style={micOn ? { background: "linear-gradient(135deg,#00BAF2,#0A7FD6)" } : !p.voiceLive ? { background: "#002E6E" } : undefined}>
            {micOn ? <Mic className="size-5" /> : <MicOff className="size-5" />}
          </button>
          <span className={`${tag} ${micOn ? "text-[#0A7FC0]" : p.voiceLive ? "text-rose-600" : "text-[#6B7F99]"}`}>{!p.voiceLive ? "Start" : micOn ? "My mic on" : "My mic off"}</span>
        </div>
        {/* MEERA's voice: silences only her audio here; she still answers on screen, your mic is untouched */}
        <div className="flex shrink-0 flex-col items-center">
          <button onClick={p.onSpeaker} title={p.speakerOff ? "Turn Meera's voice on (V)" : "Mute Meera's voice (V). Your mic stays as it is"} aria-label="Meera's voice" aria-pressed={!p.speakerOff}
            className={`${round} ${p.speakerOff ? "border-rose-200 bg-rose-50 text-rose-600" : "border-[#E2EAF3] bg-white/90 text-[#002E6E] hover:bg-[#F2F7FC]"}`}>{p.speakerOff ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}</button>
          <span className={`${tag} ${p.speakerOff ? "text-rose-600" : "text-[#6B7F99]"}`}>{p.speakerOff ? "Meera muted" : "Meera's voice"}</span>
        </div>
        <div className="flex shrink-0 flex-col items-center">
          <button onClick={p.onStop} disabled={!speaking} title="Stop her current answer (S)" aria-label="Stop Meera's answer"
            className={`${round} ${speaking ? "border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100" : "border-[#E2EAF3] bg-white/80 text-[#B4C2D3]"}`}><Square className="size-4 fill-current" /></button>
          <span className={`${tag} ${speaking ? "text-rose-600" : "text-[#9AA9BB]"}`}>Stop answer</span>
        </div>
        {p.onShot && <UploadShotButton onAsk={p.onShot} nudge={p.nudgeShot} size={48} label />}
        <div className="flex min-w-0 flex-1 items-center gap-2 self-start rounded-full border border-[#D9E4EF] bg-white/90 p-1.5 pl-4 shadow-[0_10px_30px_-18px_rgba(0,46,110,.4)] backdrop-blur transition-shadow focus-within:border-[#00BAF2]/60 focus-within:shadow-[0_0_0_4px_rgba(0,186,242,.12)]">
          <input value={p.text} onChange={(e) => p.setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") p.submit(); }} placeholder="…or type what you would say, then Enter" className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-[#9AA9BB]" style={{ color: NAVY }} />
          <button onClick={p.submit} disabled={!p.text.trim()} className="grid size-9 place-items-center rounded-full text-white transition-opacity disabled:opacity-40" style={{ background: SKY }} title="Send"><ArrowUp className="size-4" /></button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-[#6B7F99]">
        <span className={`flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold ${micOn ? "border-[#00BAF2]/40 bg-[#E6F6FD] text-[#004A80]" : p.voiceLive ? "border-rose-200 bg-rose-50 text-rose-700" : "border-[#E2EAF3] bg-white/70"}`}>
          <span className="size-1.5 rounded-full" style={{ background: micOn ? SKY : p.voiceLive ? "#E11D48" : "#B4C2D3", animation: micOn ? "pbreathe 2.4s ease-in-out infinite" : undefined }} />
          {!p.voiceLive ? "Tap Start to talk" : p.muted ? "Your mic is off: Meera can't hear the room. She keeps talking" : "Hands-free · just talk, interrupt any time"}
        </span>
        <span><b className="text-[#3D5272]">M</b> my mic · <b className="text-[#3D5272]">V</b> Meera&apos;s voice · <b className="text-[#3D5272]">S</b> stop answer · <b className="text-[#3D5272]">Esc</b> close</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ the stage */
export function VoiceStage(props: {
  open: boolean; onClose: () => void; onEnd: () => void;
  state: OrbState; voiceLive: boolean; muted: boolean; onMute: () => void; onOrb: () => void;
  messages: SaathiMessage[]; ov: StaffOverview | null; me?: StaffRole;
  viz: VizSpec | null; spoken: string; vizDone: boolean; onCloseViz: () => void;
  caption: string; heard: string; meeraText: string; upto: number;
  chips: string[]; intent?: string; onAsk: (q: string) => void;
  lang: string; onLang: (l: "en" | "kn") => void; onStopSpeaking: () => void; onMic: () => void;
  showTrace?: boolean; showLang?: boolean;
  roles?: StaffRole[]; onRole?: (key: string) => void;
  speakerOff?: boolean; onSpeaker?: () => void; onShot?: (t: string) => void;
}) {
  const { open, viz } = props;
  const state = useSteady(props.state);
  const level = useSaathiLive((s) => s.level);
  const mic = useSaathiLive((s) => s.mic);
  const out = useSaathiLive((s) => s.out);
  const [text, setText] = React.useState("");
  const [deskOpen, setDeskOpen] = React.useState(false);
  const capWords = (props.meeraText || "").split(/\s+/).filter(Boolean).length;
  // long answers: smaller orb so the whole answer fits without scrolling
  const orbBox = capWords > 85 ? "min(30vh,72vw,330px)" : capWords > 55 ? "min(33vh,78vw,360px)" : capWords > 30 ? "min(34vh,82vw,400px)" : "min(40vh,86vw,440px)";
  const last = [...props.messages].reverse().find((m) => m.role === "saathi" && !m.pending);
  const cards = last?.cards?.length ? last.cards : null;
  const lat = React.useMemo(() => {
    const ms = props.messages;
    for (let i = ms.length - 1; i > 0; i--) if (ms[i].role === "saathi" && !ms[i].pending && ms[i - 1].role === "user") return Math.max(0, ms[i].at - ms[i - 1].at);
    return null;
  }, [props.messages]);
  const turns = props.messages.filter((m) => m.role === "user").length;
  const [clock, setClock] = React.useState("");
  React.useEffect(() => { const f = () => setClock(new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })); f(); const id = window.setInterval(f, 15000); return () => window.clearInterval(id); }, []);
  const submit = () => { if (text.trim()) { props.onAsk(text); setText(""); } };
  const thinking = state === "thinking" || state === "connecting";
  const capKey = last?.id || "hello";

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[70] flex flex-col" style={{ color: NAVY }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.45, ease: "easeOut" }}>
          <Backdrop state={state} />

          <div className="relative z-20 h-[3px] w-full" style={{ background: `linear-gradient(90deg, ${NAVY}, ${SKY})` }} />
          {/* header */}
          <AnimatePresence>{deskOpen && (
            <motion.div key="desk-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
              className="absolute inset-0 z-30 bg-[#0B1B33]/20 backdrop-blur-[3px]" aria-hidden />
          )}</AnimatePresence>
          <div className="relative z-40 flex items-center justify-between gap-3 border-b border-[#E2EAF3] bg-white/80 px-4 py-2.5 backdrop-blur-md">
            <div className="flex items-center gap-3">
              <button onClick={props.onClose} className="flex items-center gap-1 rounded-full border border-[#E2EAF3] bg-white px-3 py-1.5 text-[13px] font-semibold shadow-sm transition-colors hover:bg-[#F2F7FC]"><ChevronLeft className="size-4" />Back to desk</button>
              <div className="hidden leading-tight sm:block">
                <div className="flex items-center gap-2 text-[15px] font-extrabold tracking-tight"><LogoMark size={26} />Meera <span className="font-semibold" style={{ color: SKY }}>· Paytm Satark</span></div>
              </div>
              <DeskSwitcher me={props.me} roles={props.roles || []} onRole={props.onRole} open={deskOpen} setOpen={setDeskOpen} />
            </div>
            <span className={`flex items-center gap-2 rounded-full border px-3 py-1 text-[12px] font-bold ${props.voiceLive ? "border-[#00BAF2]/40 bg-[#E6F6FD] text-[#004A80]" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
              <span className="size-2 rounded-full" style={{ background: props.voiceLive ? SKY : "#F2A93B", animation: props.voiceLive ? "pbreathe 2.4s ease-in-out infinite" : undefined }} />
              {props.voiceLive ? "Live · full duplex" : state === "error" ? "Text mode · voice offline" : "Text mode"}
              {lat !== null && lat > 150 && <span className="font-medium opacity-60">· {(lat / 1000).toFixed(1)} s</span>}
            </span>
            <div className="flex items-center gap-2">
              <span className="hidden rounded-full border border-[#E2EAF3] bg-white px-2.5 py-1 text-[11.5px] font-semibold text-[#5B7090] md:inline">{turns} turns · {clock}</span>
              <button onClick={props.onMute} className={`grid size-9 place-items-center rounded-full border shadow-sm transition-colors ${props.muted ? "border-rose-200 bg-rose-50 text-rose-600" : "border-[#E2EAF3] bg-white hover:bg-[#F2F7FC]"}`} title={props.muted ? "Unmute (M)" : "Mute (M)"}>{props.muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}</button>
              <button onClick={props.onEnd} className="grid size-9 place-items-center rounded-full border border-[#E2EAF3] bg-white shadow-sm transition-colors hover:bg-[#F2F7FC]" title="End voice"><X className="size-4" /></button>
            </div>
          </div>

          {/* three columns */}
          <div className={`relative z-10 grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto overflow-x-hidden px-4 py-3 ${viz ? "lg:grid-cols-1" : "lg:grid-cols-[minmax(260px,320px)_minmax(0,1fr)_minmax(280px,360px)]"} lg:overflow-hidden transition-all duration-500`}>
            <motion.aside initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1, duration: 0.6, ease: "easeOut" }}
              className={`order-2 space-y-3 pr-1 lg:order-1 lg:min-h-0 lg:overflow-y-auto ${thin} ${viz ? "hidden" : ""}`}>
              <AnimatePresence mode="popLayout">
                {cards && !viz && (
                  <motion.div key={last?.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: "easeOut" }}
                    className={`${card} space-y-2 p-2`}>
                    <div className="px-1 text-[10.5px] font-bold uppercase tracking-[0.14em]" style={{ color: "#0079B8" }}>Meera found this</div>
                    {cards.map((c, i) => <SaathiCardView key={i} card={c} onAnswer={props.onAsk} />)}
                  </motion.div>
                )}
              </AnimatePresence>
              <LeftPanel ov={props.ov} me={props.me} />
            </motion.aside>

            <section className="order-1 flex flex-col items-center lg:order-2 lg:min-h-0">
              {viz ? (
                // full-screen chart: the chart takes the stage, Meera moves to a slim rail on the right
                <div className="flex min-h-0 w-full flex-1 gap-4 lg:h-[calc(100vh-170px)]">
                  <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                    className={`${card} relative min-h-[70vh] min-w-0 flex-1 overflow-hidden p-3 lg:min-h-0`}>
                    <VizStage spec={viz} spoken={props.spoken} done={props.vizDone} onClose={props.onCloseViz} onAsk={props.onAsk} className="h-full" />
                    {/* loading sweep: a fine light line scans down once while the chart draws in */}
                    <div key={JSON.stringify(viz).length + (viz.title || "")} className="pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-[inherit]">
                      <div className="absolute inset-x-0 h-[2px]" style={{ background: "linear-gradient(90deg, transparent, rgba(0,186,242,.9) 30%, #fff 50%, rgba(0,186,242,.9) 70%, transparent)", boxShadow: "0 0 18px 4px rgba(0,186,242,.35)", animation: "vsscan 1.3s cubic-bezier(.4,0,.2,1) forwards" }} />
                      <div className="absolute inset-0" style={{ backgroundImage: "linear-gradient(rgba(0,186,242,.07) 1px, transparent 1px), linear-gradient(90deg, rgba(0,186,242,.07) 1px, transparent 1px)", backgroundSize: "28px 28px", animation: "vsgrid 1.4s ease-out forwards" }} />
                      <style>{`@keyframes vsscan{0%{top:0;opacity:0}8%{opacity:1}92%{opacity:1}100%{top:100%;opacity:0}}@keyframes vsgrid{0%{opacity:0}25%{opacity:1}100%{opacity:0}}`}</style>
                    </div>
                  </motion.div>
                  <div className="hidden w-[210px] shrink-0 flex-col items-center lg:flex">
                    <motion.div layoutId="meera-orb" transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                      className="relative mt-3 aspect-square w-[150px] shrink-0 cursor-pointer" onClick={props.onOrb}>
                      <div className="pointer-events-none absolute -inset-[34%]"><VoiceOrb state={state} level={Math.max(level, mic * 2.2, out * 2)} size={300} calm className="!h-full !w-full" /></div>
                    </motion.div>
                    <div className="mt-2 flex h-7 items-center gap-2 rounded-full border border-[#E2EAF3] bg-white/90 px-3 text-[10.5px] font-bold uppercase tracking-[0.16em] shadow-sm" style={{ color: "#0079B8" }}>{LABEL[state]}</div>
                    <Heard text={props.heard} />
                    <div className={`mt-2 min-h-0 w-full flex-1 overflow-y-auto px-1 text-center ${thin}`}><Caption key={capKey} text={props.meeraText} upto={props.upto} small /></div>
                  </div>
                </div>
              ) : (
                <>
                  <motion.div layoutId="meera-orb" transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }} className="relative mt-[1vh] grid aspect-square shrink-0 place-items-center transition-[width,height] duration-700" style={{ width: orbBox, height: orbBox }}>
                    {/* the canvas is far larger than this box and transparent, so the crown, rings and glow spread freely into the page */}
                    <div className="pointer-events-none absolute -inset-[34%]"><VoiceOrb state={state} level={Math.max(level, mic * 2.2, out * 2)} size={840} calm className="!h-full !w-full" /></div>
                    <button aria-label="Meera" className="absolute inset-[18%] cursor-pointer rounded-full" onClick={props.onOrb} />
                  </motion.div>
                  <div className="-mt-3 flex h-7 items-center gap-2 rounded-full border border-[#E2EAF3] bg-white/90 px-3 text-[11px] font-bold uppercase tracking-[0.16em] shadow-sm" style={{ color: "#0079B8" }}>
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span key={state} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>{LABEL[state]}</motion.span>
                    </AnimatePresence>
                    {thinking && <span className="flex gap-0.5">{[0, 1, 2].map((i) => <span key={i} className="size-1 rounded-full bg-current" style={{ animation: `pdot 1.4s ease-in-out ${i * 0.18}s infinite` }} />)}</span>}
                  </div>
                  <div className="mt-2 min-h-[22px]"><Heard text={props.heard} /></div>
                  <div className="relative z-10 mt-1 min-h-[70px] w-full max-w-[860px] px-2 text-center">
                    <Caption key={capKey} text={props.meeraText || "Say hello. Talk over me any time, I'll stop and listen."} upto={props.meeraText ? props.upto : 999} />
                  </div>
                </>
              )}
              <div className={`w-full max-w-[720px] ${viz ? "mt-3 space-y-0" : "mt-2 space-y-3"}`}>
                {!viz && <div className="flex justify-center"><Wave state={state} /></div>}
                <div className="sticky bottom-2 z-10">
                  <Controls state={state} voiceLive={props.voiceLive} muted={props.muted} lang={props.lang} text={text} setText={setText} submit={submit}
                    onMic={props.onMic} onStop={props.onStopSpeaking} onMute={props.onMute} onLang={props.onLang} showLang={props.showLang}
                    speakerOff={props.speakerOff} onSpeaker={props.onSpeaker} onShot={props.onShot} nudgeShot={props.intent === "xray.ask_image"} />
                </div>
                {props.showTrace !== false && !viz && <Stepper state={state} intent={props.intent} />}
              </div>
            </section>

            <motion.aside initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15, duration: 0.6, ease: "easeOut" }}
              className={`${card} order-3 flex max-h-[70vh] flex-col p-3 lg:max-h-none lg:min-h-0 ${viz ? "hidden" : ""}`}>
              <div className={`${cap} mb-2 flex items-center justify-between`}><span>Conversation</span><span>{turns} turns</span></div>
              <div className={`min-h-[200px] flex-1 overflow-y-auto pr-1 ${thin}`}><Conversation messages={props.messages} onAsk={props.onAsk} /></div>
              <div className="mt-2 border-t border-[#E2EAF3] pt-2">
                <div className={`${cap} mb-1.5`}>Ask next</div>
                <div className="flex flex-wrap gap-1.5">
                  {props.chips.slice(0, 8).map((c, i) => (
                    <motion.button key={c} onClick={() => props.onAsk(c)} initial={{ opacity: 0, y: 6, filter: "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.45, delay: i * 0.05 }} className="rounded-full border border-[#D9E4EF] bg-white/90 px-3 py-1.5 text-left text-[12px] font-medium text-[#24364F] transition-colors hover:border-[#00BAF2]/60 hover:bg-[#E6F6FD]">{c}</motion.button>
                  ))}
                </div>
              </div>
            </motion.aside>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

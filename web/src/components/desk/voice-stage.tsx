"use client";
// Meera's full-screen voice stage. Three columns on a living aurora:
//   left   · the desk's numbers and the charts Meera draws while she talks
//   centre · the orb (swells with your voice, swirls while thinking, pulses as she speaks),
//            live captions with the spoken word lit, a voice waveform, the turn pipeline, a composer
//   right  · the whole conversation with turn tags, then the follow-up questions
// The background, the glow and the colours follow the voice state.
import * as React from "react";
import { AnimatePresence, motion, animate } from "motion/react";
import { ArrowUp, ChevronLeft, Mic, MicOff, Sparkles, X } from "lucide-react";
import type { StaffOverview, StaffRole } from "@/lib/api";
import type { SaathiMessage } from "@/components/saathi/saathi-provider";
import { useSaathiLive } from "@/components/saathi/saathi-provider";
import { VoiceOrb, type OrbState } from "@/components/saathi/voice-orb";
import { SaathiCardView } from "@/components/saathi/saathi-cards";
import { VizStage, type VizSpec } from "./viz-stage";

type RGB = [number, number, number];
const TONE: Record<string, { a: RGB; b: RGB; c: RGB; label: string; text: string }> = {
  off: { a: [24, 90, 160], b: [12, 60, 120], c: [30, 140, 170], label: "Tap the orb to talk", text: "text-sky-200" },
  connecting: { a: [70, 90, 220], b: [20, 120, 200], c: [80, 60, 180], label: "Connecting", text: "text-indigo-200" },
  listening: { a: [0, 150, 220], b: [10, 170, 140], c: [20, 70, 170], label: "Listening", text: "text-cyan-200" },
  hearing: { a: [0, 190, 255], b: [40, 120, 255], c: [0, 200, 180], label: "Hearing you", text: "text-cyan-100" },
  thinking: { a: [120, 80, 230], b: [230, 140, 40], c: [70, 60, 200], label: "Thinking", text: "text-violet-200" },
  speaking: { a: [10, 190, 140], b: [0, 160, 230], c: [230, 150, 60], label: "Meera is speaking", text: "text-emerald-200" },
  muted: { a: [80, 86, 100], b: [60, 66, 80], c: [90, 96, 110], label: "Muted · she still answers", text: "text-slate-300" },
  error: { a: [24, 100, 170], b: [12, 70, 130], c: [120, 70, 160], label: "Voice offline · type below", text: "text-amber-200" },
};
const rgb = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

/* ------------------------------------------------------------------ aurora */
function Aurora({ state }: { state: OrbState }) {
  const tn = TONE[state] || TONE.listening;
  const ref = React.useRef<HTMLDivElement>(null);
  const level = useSaathiLive((s) => s.level);
  // brighten with the voice (no re-render of the stage: only this layer reads the level)
  React.useEffect(() => { ref.current?.style.setProperty("--lvl", String(Math.min(1, level * 2.2))); }, [level]);
  const blob = (c: RGB, cls: string, anim: string) => (
    <div className={`absolute rounded-full transition-[background] duration-[1400ms] ${cls}`} style={{ background: `radial-gradient(circle, ${rgb(c, 0.55)}, ${rgb(c, 0)} 65%)`, animation: anim }} />
  );
  return (
    <div ref={ref} className="pointer-events-none absolute inset-0 overflow-hidden bg-[#030a1c]" style={{ ["--lvl" as string]: "0" }}>
      {blob(tn.a, "-left-[15%] -top-[25%] h-[85vh] w-[85vh]", "aur1 22s ease-in-out infinite alternate")}
      {blob(tn.b, "-right-[10%] top-[20%] h-[75vh] w-[75vh]", "aur2 26s ease-in-out infinite alternate")}
      {blob(tn.c, "bottom-[-35%] left-[30%] h-[80vh] w-[80vh]", "aur3 30s ease-in-out infinite alternate")}
      {/* centre bloom that breathes with the voice */}
      <div className="absolute left-1/2 top-[44%] h-[70vh] w-[70vh] -translate-x-1/2 -translate-y-1/2 rounded-full transition-[background] duration-700"
        style={{ background: `radial-gradient(circle, ${rgb(tn.a, 0.35)}, transparent 62%)`, opacity: "calc(.45 + var(--lvl) * .55)", transform: "translate(-50%,-50%) scale(calc(1 + var(--lvl) * .18))" }} />
      <div className="absolute inset-0 opacity-[.13]" style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.5) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.5) 1px,transparent 1px)", backgroundSize: "56px 56px", maskImage: "radial-gradient(ellipse at 50% 45%, #000 20%, transparent 72%)" }} />
      <style>{`@keyframes aur1{to{transform:translate(12vw,10vh) scale(1.15)}}@keyframes aur2{to{transform:translate(-14vw,-8vh) scale(.9)}}@keyframes aur3{to{transform:translate(-10vw,-12vh) scale(1.1)}}@keyframes stspin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}

/* ------------------------------------------------------------------ waveform */
function Wave({ state }: { state: OrbState }) {
  const cv = React.useRef<HTMLCanvasElement>(null);
  const lvl = React.useRef(0);
  const st = React.useRef(state);
  st.current = state;
  const level = useSaathiLive((s) => s.level);
  lvl.current = level;
  React.useEffect(() => {
    const c = cv.current; if (!c) return;
    const ctx = c.getContext("2d"); if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = 640, H = 46; c.width = W * dpr; c.height = H * dpr; ctx.scale(dpr, dpr);
    const N = 84, hist = new Float32Array(N);
    let raf = 0, t = 0, acc = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      t += 1 / 60; acc += 1;
      const s = st.current;
      let v = lvl.current;
      if (s === "speaking" && v < 0.03) v = 0.2 + 0.35 * Math.abs(Math.sin(t * 6.3) * Math.sin(t * 2.1 + 1));
      if (s === "thinking" || s === "connecting") v = 0.06 + 0.05 * Math.sin(t * 6);
      if (s === "listening" || s === "off") v = Math.max(v, 0.025 + 0.02 * Math.sin(t * 2));
      if (acc % 2 === 0) { hist.copyWithin(0, 1); hist[N - 1] = Math.min(1, v * 1.6); }
      ctx.clearRect(0, 0, W, H);
      const tn = TONE[s] || TONE.listening, bw = W / N;
      for (let i = 0; i < N; i++) {
        const h = Math.max(2, hist[i] * (H - 4)), x = i * bw, fade = 0.25 + 0.75 * (i / N);
        const g = ctx.createLinearGradient(0, H / 2 - h / 2, 0, H / 2 + h / 2);
        g.addColorStop(0, rgb(tn.a, fade)); g.addColorStop(1, rgb(tn.b, fade));
        ctx.fillStyle = g;
        const r = Math.min(2, bw / 3);
        ctx.beginPath(); ctx.roundRect(x + 1, H / 2 - h / 2, bw - 2.5, h, r); ctx.fill();
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={cv} className="h-[46px] w-full max-w-[640px]" style={{ width: "min(640px,100%)" }} aria-hidden />;
}

/* ------------------------------------------------------------------ captions with the spoken word lit */
function Caption({ text, upto, small }: { text: string; upto: number; small?: boolean }) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <p className={`${small ? "text-[15px] leading-snug" : "text-[clamp(16px,2.2vh,22px)] leading-relaxed"} font-medium text-white/90`}>
      {words.map((w, i) => (
        <motion.span key={i + w} className={`mr-[.28em] inline-block rounded-md px-0.5 transition-colors duration-200 ${i === upto - 1 ? "bg-emerald-400/25 text-white" : i < upto ? "text-white" : "text-white/35"}`}
          initial={{ opacity: 0, y: 6, filter: "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.35, delay: Math.min(i, 40) * 0.02 }}>
          {w}
        </motion.span>
      ))}
    </p>
  );
}

/* ------------------------------------------------------------------ left column: numbers + charts */
function CountUp({ value, fmt }: { value: number; fmt: (n: number) => string }) {
  const [v, setV] = React.useState(0);
  React.useEffect(() => { const c = animate(0, value, { duration: 1.2, ease: "easeOut", onUpdate: setV }); return () => c.stop(); }, [value]);
  return <>{fmt(v)}</>;
}
function kpiFmt(unit: string): (n: number) => string {
  const u = (unit || "").trim();
  if (u === "₹" || u.toLowerCase() === "inr" || u.toLowerCase() === "rs") return inr;
  return (x) => Math.round(x).toLocaleString("en-IN") + (u ? (u === "%" ? "%" : " " + u) : "");
}
function GlowBars({ title, items, unit }: { title: string; items: { label: string; value: number }[]; unit?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[.06] p-3 backdrop-blur-md">
      <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-white/55">{title}</div>
      <div className="flex h-28 items-end gap-1.5">
        {items.slice(-8).map((it, i) => (
          <div key={it.label + i} className="group flex flex-1 flex-col items-center gap-1">
            <span className="text-[9.5px] font-semibold text-white/60 opacity-0 transition group-hover:opacity-100">{unit === "₹" ? inr(it.value) : it.value}</span>
            <motion.div className="w-full rounded-t-md bg-gradient-to-t from-cyan-500/70 to-emerald-300 shadow-[0_0_14px_rgba(52,211,153,.45)]"
              initial={{ height: 0 }} animate={{ height: `${Math.max(4, (it.value / max) * 88)}px` }} transition={{ duration: 0.9, delay: 0.15 + i * 0.08, ease: [0.2, 0.8, 0.2, 1] }} />
            <span className="w-full truncate text-center text-[9.5px] text-white/50">{it.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
function Ring({ title, items }: { title: string; items: { label: string; value: number }[] }) {
  const tot = items.reduce((a, b) => a + b.value, 0) || 1;
  const cols = ["#34d399", "#22d3ee", "#a78bfa", "#fbbf24", "#f472b6", "#60a5fa"];
  let acc = 0;
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[.06] p-3 backdrop-blur-md">
      <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-white/55">{title}</div>
      <div className="flex items-center gap-3">
        <svg viewBox="0 0 42 42" className="size-24 shrink-0 -rotate-90">
          <circle cx="21" cy="21" r="15.9" fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="5" />
          {items.slice(0, 6).map((it, i) => {
            const f = (it.value / tot) * 100, off = acc; acc += f;
            return <motion.circle key={it.label} cx="21" cy="21" r="15.9" fill="none" stroke={cols[i]} strokeWidth="5" strokeDashoffset={-off}
              initial={{ strokeDasharray: `0 100` }} animate={{ strokeDasharray: `${f} ${100 - f}` }} transition={{ duration: 1, delay: 0.2 + i * 0.12 }} style={{ filter: `drop-shadow(0 0 3px ${cols[i]})` }} />;
          })}
        </svg>
        <div className="min-w-0 space-y-1">
          {items.slice(0, 5).map((it, i) => <div key={it.label} className="flex items-center gap-1.5 text-[11px] text-white/75"><span className="size-2 shrink-0 rounded-full" style={{ background: cols[i] }} /><span className="truncate">{it.label}</span><b className="ml-auto pl-1 text-white">{it.value}</b></div>)}
        </div>
      </div>
    </div>
  );
}
function LeftPanel({ ov, me }: { ov: StaffOverview | null; me?: StaffRole }) {
  if (!ov) return <div className="h-40 animate-pulse rounded-2xl bg-white/5" />;
  const bars = ov.week?.length ? { t: "Sales · last 7 days", i: ov.week, u: "₹" }
    : ov.region?.trend?.length ? { t: "Resolved per day", i: ov.region.trend.map((x) => ({ label: x.label, value: x.resolved })), u: "" }
    : ov.ladder?.length ? { t: "Where the cases sit", i: ov.ladder, u: "" }
    : ov.activations?.length ? { t: "Activations", i: ov.activations, u: "" } : null;
  const ring = ov.region?.by_category?.length ? { t: "Top complaint reasons", i: ov.region.by_category }
    : ov.scam_types?.length ? { t: "Scam types this week", i: ov.scam_types } : null;
  const cases = (ov.cases || []).filter((c) => c.open).slice(0, 3);
  return (
    <div className="space-y-3">
      <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/50">{me?.title || "Live board"}</div>
      <div className="grid grid-cols-2 gap-2">
        {ov.kpis.slice(0, 4).map((k, i) => {
          return (
            <motion.div key={k.label} initial={{ opacity: 0, y: 10, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 0.1 + i * 0.08 }}
              className="rounded-2xl border border-white/10 bg-white/[.07] p-3 shadow-[inset_0_1px_0_rgba(255,255,255,.08)] backdrop-blur-md">
              <div className="truncate text-[10.5px] font-semibold text-white/55">{k.label}</div>
              <div className="mt-0.5 text-[19px] font-extrabold tracking-tight text-white"><CountUp value={Number(k.value) || 0} fmt={kpiFmt(k.unit)} /></div>
            </motion.div>
          );
        })}
      </div>
      {bars && <GlowBars title={bars.t} items={bars.i} unit={bars.u} />}
      {ring && <Ring title={ring.t} items={ring.i} />}
      {ov.goal && (
        <div className="rounded-2xl border border-white/10 bg-white/[.06] p-3 backdrop-blur-md">
          <div className="flex justify-between text-[11px] font-bold uppercase tracking-[0.14em] text-white/55"><span>{ov.goal.name}</span><span>{Math.round((ov.goal.saved / Math.max(1, ov.goal.target)) * 100)}%</span></div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10"><motion.div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-300" initial={{ width: 0 }} animate={{ width: `${Math.min(100, (ov.goal.saved / Math.max(1, ov.goal.target)) * 100)}%` }} transition={{ duration: 1.2 }} /></div>
          <div className="mt-1 text-[11px] text-white/60">{inr(ov.goal.saved)} of {inr(ov.goal.target)}</div>
        </div>
      )}
      {cases.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-white/[.06] p-3 backdrop-blur-md">
          <div className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-white/55">Open complaints</div>
          {cases.map((c) => (
            <div key={c.id} className="flex items-center gap-2 py-1 text-[12px] text-white/80">
              <span className={`size-2 shrink-0 rounded-full ${c.clock === "breached" ? "bg-rose-400 shadow-[0_0_8px_#fb7185]" : c.clock === "due" ? "bg-amber-300 shadow-[0_0_8px_#fcd34d]" : "bg-emerald-300 shadow-[0_0_8px_#6ee7b7]"}`} />
              <b className="shrink-0 whitespace-nowrap text-white">{c.id}</b><span className="truncate">{c.title}</span>
            </div>
          ))}
        </div>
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
    <div className="space-y-2.5">
      {shown.length === 0 && <div className="rounded-2xl border border-dashed border-white/15 p-4 text-[12.5px] text-white/55">Your conversation with Meera shows here, turn by turn.</div>}
      {shown.map((m) => {
        if (m.role === "user") turn += 1;
        const t = turn;
        return (
          <motion.div key={m.id} layout initial={{ opacity: 0, y: 12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 24 }}
            className={m.role === "user" ? "ml-8" : "mr-4"}>
            <div className={`mb-0.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] ${m.role === "user" ? "justify-end text-cyan-200/70" : "text-emerald-200/70"}`}>
              {m.role === "user" ? <><span>You · {m.via}</span><span className="rounded bg-white/10 px-1 text-white/70">T{t}</span></> : <><Sparkles className="size-3" /><span>Meera</span>{m.intent && <span className="truncate font-medium normal-case tracking-normal text-white/40">· {m.intent.replace(/[._]/g, " ")}</span>}</>}
            </div>
            <div className={`rounded-2xl px-3 py-2 text-[13px] leading-snug ${m.role === "user" ? "rounded-tr-md bg-cyan-400/15 text-white ring-1 ring-cyan-300/20" : "rounded-tl-md bg-white/[.08] text-white/90 ring-1 ring-white/10"}`}>
              {m.pending ? <span className="flex gap-1 py-1">{[0, 1, 2].map((i) => <motion.span key={i} className="size-1.5 rounded-full bg-white/70" animate={{ opacity: [0.2, 1, 0.2], y: [0, -3, 0] }} transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }} />)}</span>
                : m.error ? <span className="text-rose-200">{m.error.message}</span> : (m.display || m.text)}
            </div>
            {m.role === "saathi" && !m.pending && m.options?.length && !m.answered ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5">{m.options.map((o) => <button key={o} onClick={() => onAsk(o)} className="rounded-full bg-emerald-400/20 px-2.5 py-1 text-[11.5px] font-semibold text-emerald-100 ring-1 ring-emerald-300/30 hover:bg-emerald-400/30">{o}</button>)}</div>
            ) : null}
          </motion.div>
        );
      })}
      <div ref={end} />
    </div>
  );
}

/* ------------------------------------------------------------------ pipeline trace */
function Trace({ state, intent }: { state: OrbState; intent?: string }) {
  const steps = ["Listen", "Hear", "Understand", "Act", "Speak"];
  const at = state === "listening" ? 0 : state === "hearing" ? 1 : state === "thinking" ? 2 : state === "speaking" ? 4 : -1;
  return (
    <div className="flex flex-wrap justify-center gap-1.5">
      {steps.map((s, i) => {
        const run = i === at, done = at >= 0 && i < at;
        return (
          <span key={s} className={`relative flex items-center gap-1.5 overflow-hidden rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-all duration-300 ${run ? "border-amber-300/60 bg-amber-300/15 text-amber-100" : done ? "border-emerald-300/50 bg-emerald-300/10 text-emerald-100" : "border-white/10 bg-white/5 text-white/40"}`}>
            {run && <motion.span className="absolute inset-0 bg-gradient-to-r from-transparent via-white/15 to-transparent" animate={{ x: ["-100%", "100%"] }} transition={{ duration: 1.2, repeat: Infinity }} />}
            <span className={`size-1.5 rounded-full ${run ? "animate-pulse bg-amber-300 shadow-[0_0_8px_#fcd34d]" : done ? "bg-emerald-300 shadow-[0_0_8px_#6ee7b7]" : "bg-white/25"}`} />
            {s}{s === "Understand" && done && intent ? <b className="font-medium opacity-70">· {intent.replace(/[._]/g, " ")}</b> : null}
          </span>
        );
      })}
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
}) {
  const { open, state, viz } = props;
  const level = useSaathiLive((s) => s.level);
  const [text, setText] = React.useState("");
  const tn = TONE[state] || TONE.listening;
  const last = [...props.messages].reverse().find((m) => m.role === "saathi" && !m.pending);
  const cards = last?.cards?.length ? last.cards : null;
  // reply time: from the last question to the first word of the answer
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

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[70] flex flex-col text-white" initial={{ opacity: 0, scale: 1.02 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 1.02 }} transition={{ duration: 0.35 }}>
          <Aurora state={state} />

          {/* header */}
          <div className="relative z-10 flex items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-2">
              <button onClick={props.onClose} className="flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-[13px] font-semibold ring-1 ring-white/15 backdrop-blur hover:bg-white/15"><ChevronLeft className="size-4" />Back to desk</button>
              <div className="hidden leading-tight sm:block"><div className="text-[14px] font-extrabold tracking-tight">Meera <span className="font-medium text-white/50">· Paytm Satark</span></div><div className="text-[11px] text-white/50">{props.me ? `${props.me.person} · ${props.me.title}` : ""}</div></div>
            </div>
            <motion.span layout className={`flex items-center gap-2 rounded-full px-3 py-1 text-[12px] font-bold ring-1 backdrop-blur ${props.voiceLive ? "bg-emerald-400/15 text-emerald-100 ring-emerald-300/40 shadow-[0_0_28px_rgba(16,185,129,.35)]" : "bg-amber-400/15 text-amber-100 ring-amber-300/30"}`}>
              <span className={`size-2 rounded-full ${props.voiceLive ? "animate-pulse bg-emerald-300" : "bg-amber-300"}`} />
              {props.voiceLive ? "Live · full duplex" : state === "error" ? "Text mode · voice offline" : "Text mode"}
              {lat !== null && lat > 150 && <span className="font-medium text-white/60">· {(lat / 1000).toFixed(1)} s</span>}
            </motion.span>
            <div className="flex items-center gap-2">
              <span className="hidden rounded-full bg-white/10 px-2.5 py-1 text-[11.5px] font-semibold text-white/70 md:inline">{turns} turns · {clock}</span>
              <button onClick={props.onMute} className={`grid size-9 place-items-center rounded-full ring-1 backdrop-blur ${props.muted ? "bg-rose-500/25 ring-rose-300/50" : "bg-white/10 ring-white/15 hover:bg-white/15"}`} title={props.muted ? "Unmute (M)" : "Mute (M)"}>{props.muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}</button>
              <button onClick={props.onEnd} className="grid size-9 place-items-center rounded-full bg-white/10 ring-1 ring-white/15 backdrop-blur hover:bg-white/15" title="End voice"><X className="size-4" /></button>
            </div>
          </div>

          {/* three columns */}
          <div className="relative z-10 grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-x-hidden overflow-y-auto px-4 pb-3 lg:grid-cols-[minmax(260px,320px)_minmax(0,1fr)_minmax(280px,360px)] lg:overflow-hidden">
            {/* left */}
            <motion.aside initial={{ opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15, type: "spring", stiffness: 140, damping: 20 }}
              className="order-2 space-y-3 pr-1 lg:order-1 lg:min-h-0 lg:overflow-y-auto">
              <AnimatePresence>
                {cards && !viz && (
                  <motion.div key={last?.id} initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }}
                    className="space-y-2 rounded-2xl bg-white/95 p-2 text-slate-900 shadow-[0_20px_60px_-20px_rgba(16,185,129,.5)]">
                    <div className="px-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-emerald-700">Meera found this</div>
                    {cards.map((c, i) => <SaathiCardView key={i} card={c} onAnswer={props.onAsk} />)}
                  </motion.div>
                )}
              </AnimatePresence>
              <LeftPanel ov={props.ov} me={props.me} />
            </motion.aside>

            {/* centre */}
            <section className="order-1 flex flex-col items-center lg:order-2 lg:min-h-0">
              {viz ? (
                <div className="flex min-h-[420px] w-full flex-1 flex-col">
                  <div className="mb-2 flex items-center gap-3">
                    <div className="relative size-[88px] shrink-0 cursor-pointer" onClick={props.onOrb}><VoiceOrb state={state} level={level} size={88} glow /></div>
                    <div className="min-w-0 flex-1"><div className={`text-[11px] font-bold uppercase tracking-[0.16em] ${tn.text}`}>{tn.label}</div><Caption text={props.meeraText} upto={props.upto} small /></div>
                  </div>
                  <motion.div initial={{ opacity: 0, y: 30, rotateX: 12 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} transition={{ type: "spring", stiffness: 120, damping: 18 }}
                    className="min-h-0 flex-1 overflow-hidden rounded-3xl bg-white/95 p-2 text-slate-900 shadow-[0_30px_80px_-30px_rgba(34,211,238,.55)]" style={{ transformPerspective: 1200 }}>
                    <VizStage spec={viz} spoken={props.spoken} done={props.vizDone} onClose={props.onCloseViz} onAsk={props.onAsk} className="h-full" />
                  </motion.div>
                </div>
              ) : (
                <>
                  <div className="relative mt-1 grid place-items-center" style={{ width: "min(50vh,86vw,480px)", height: "min(50vh,86vw,480px)" }}>
                    {/* rotating loading ring while she thinks */}
                    <AnimatePresence>
                      {thinking && (
                        <motion.div key="ring" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 1.1 }} className="pointer-events-none absolute inset-[9%] rounded-full"
                          style={{ background: "conic-gradient(from 0deg, transparent 0 60%, rgba(167,139,250,.0) 60%, rgba(167,139,250,.9) 85%, rgba(251,191,36,.95) 100%)", WebkitMask: "radial-gradient(circle, transparent 64%, #000 65.5%, #000 67%, transparent 68.5%)", mask: "radial-gradient(circle, transparent 64%, #000 65.5%, #000 67%, transparent 68.5%)", animation: "stspin 1.1s linear infinite" }} />
                      )}
                    </AnimatePresence>
                    <div className="absolute inset-0 cursor-pointer" onClick={props.onOrb}><VoiceOrb state={state} level={level} size={480} glow className="!h-full !w-full" /></div>
                  </div>
                  <motion.div key={state} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className={`-mt-3 flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] ring-1 ring-white/15 backdrop-blur ${tn.text}`}>
                    {tn.label}{thinking && <span className="flex gap-0.5">{[0, 1, 2].map((i) => <motion.span key={i} className="size-1 rounded-full bg-current" animate={{ opacity: [0.2, 1, 0.2] }} transition={{ duration: 0.8, repeat: Infinity, delay: i * 0.15 }} />)}</span>}
                  </motion.div>
                  <div className="mt-2 min-h-[20px] text-[13px] text-cyan-100/80">{props.heard ? <>you · <span className="text-white">{props.heard}</span></> : null}</div>
                  <div className="mt-1 min-h-[70px] w-full max-w-[720px] text-center">
                    <Caption key={props.meeraText.slice(0, 30)} text={props.meeraText || "Say hello. Talk over me any time, I'll stop and listen."} upto={props.meeraText ? props.upto : 999} />
                  </div>
                </>
              )}
              <div className="mt-2 w-full max-w-[720px] space-y-2">
                <div className="flex justify-center"><Wave state={state} /></div>
                <Trace state={state} intent={props.intent} />
                <div className="flex items-center gap-2 rounded-full bg-white/10 p-1.5 pl-4 ring-1 ring-white/15 backdrop-blur-md focus-within:ring-cyan-300/50">
                  <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} placeholder="Type to Meera, or just talk…" className="min-w-0 flex-1 bg-transparent text-[14px] text-white outline-none placeholder:text-white/40" />
                  <button onClick={submit} disabled={!text.trim()} className="grid size-9 place-items-center rounded-full bg-gradient-to-br from-cyan-400 to-emerald-400 text-slate-900 transition hover:scale-105 disabled:opacity-40"><ArrowUp className="size-4" /></button>
                </div>
              </div>
            </section>

            {/* right */}
            <motion.aside initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2, type: "spring", stiffness: 140, damping: 20 }}
              className="order-3 flex max-h-[70vh] flex-col rounded-3xl lg:max-h-none lg:min-h-0 border border-white/10 bg-white/[.05] p-3 backdrop-blur-md">
              <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.16em] text-white/50"><span>Conversation</span><span>{turns} turns</span></div>
              <div className="min-h-[200px] flex-1 overflow-y-auto pr-1"><Conversation messages={props.messages} onAsk={props.onAsk} /></div>
              <div className="mt-2 border-t border-white/10 pt-2">
                <div className="mb-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-white/45">Ask next</div>
                <div className="flex flex-wrap gap-1.5">
                  {props.chips.slice(0, 5).map((c, i) => (
                    <motion.button key={c} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * i }} onClick={() => props.onAsk(c)}
                      className="rounded-full bg-white/10 px-3 py-1.5 text-left text-[12px] font-medium text-white/85 ring-1 ring-white/10 transition hover:-translate-y-0.5 hover:bg-white/15 hover:ring-cyan-300/40">{c}</motion.button>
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

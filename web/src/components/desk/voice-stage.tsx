"use client";
// Meera's full-screen voice stage, in the Paytm house style: a white canvas, Paytm navy (#002E6E) for
// structure and text, Paytm sky blue (#00BAF2) for life. Three columns:
//   left   · the desk's numbers and the charts Meera draws while she talks
//   centre · the orb on a pearl disc (swells with your voice, turns slowly while thinking, pulses as she
//            speaks), captions with the spoken word marked, a voice waveform, the turn stepper, a composer
//   right  · the whole conversation with turn tags, then the follow-up questions
// Everything moves slowly and crossfades: no blinking, no snapping, no fast spinners.
import * as React from "react";
import { AnimatePresence, motion, animate } from "motion/react";
import { ArrowUp, ChevronLeft, Mic, MicOff, Square, Volume2, VolumeX, X } from "lucide-react";
import type { StaffOverview, StaffRole } from "@/lib/api";
import type { SaathiMessage } from "@/components/saathi/saathi-provider";
import { useSaathiLive } from "@/components/saathi/saathi-provider";
import { VoiceOrb, type OrbState } from "@/components/saathi/voice-orb";
import { SaathiCardView } from "@/components/saathi/saathi-cards";
import { VizStage, type VizSpec } from "./viz-stage";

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
  React.useEffect(() => { ref.current?.style.setProperty("--lvl", String(Math.min(1, level * 2))); }, [level]);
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
      <div className="absolute inset-0" style={{ backgroundImage: "radial-gradient(rgba(0,46,110,.08) 1px, transparent 1.2px)", backgroundSize: "22px 22px", maskImage: "radial-gradient(ellipse at 50% 40%, #000 15%, transparent 70%)" }} />
      <style>{`@keyframes pw1{to{transform:translate(10vw,8vh)}}@keyframes pw2{to{transform:translate(-8vw,-6vh)}}@keyframes pdot{0%,100%{opacity:.35;transform:translateY(0)}50%{opacity:1;transform:translateY(-2px)}}@keyframes pbreathe{0%,100%{box-shadow:0 0 0 0 rgba(0,186,242,.35)}50%{box-shadow:0 0 0 6px rgba(0,186,242,0)}}`}</style>
    </div>
  );
}

/* ------------------------------------------------------------------ waveform: a slim live strip of the voice */
function Wave({ state }: { state: OrbState }) {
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
    const W = 420, H = 26; c.width = W * dpr; c.height = H * dpr; ctx.scale(dpr, dpr);
    const N = 84, hist = new Float32Array(N), who = new Uint8Array(N);
    let raf = 0, t = 0, acc = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      t += 1 / 60; acc += 1;
      const s = st.current, { mic, out } = lvl.current;
      const me = s === "speaking" ? 1 : 0;
      let v = s === "speaking" ? out : mic;
      if (s === "speaking" && v < 0.02) v = 0.12 + 0.12 * Math.abs(Math.sin(t * 7.1) * Math.cos(t * 2.3));
      if (acc % 2 === 0) { hist.copyWithin(0, 1); who.copyWithin(0, 1); hist[N - 1] = Math.min(1, v * 4); who[N - 1] = me; }
      ctx.clearRect(0, 0, W, H);
      const bw = W / N;
      ctx.fillStyle = "rgba(0,46,110,.10)"; ctx.fillRect(0, H / 2 - 0.5, W, 1);
      for (let i = 0; i < N; i++) {
        const h = Math.max(1.5, hist[i] * (H - 2)), a = 0.25 + (i / N) * 0.75;
        ctx.fillStyle = who[i] ? `rgba(0,46,110,${a})` : `rgba(0,186,242,${a})`;
        ctx.fillRect(i * bw + 1, (H - h) / 2, Math.max(1.5, bw - 2.5), h);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  const on = state === "hearing" || state === "speaking" || state === "listening";
  return <canvas ref={cv} className="h-[26px] transition-opacity duration-500" style={{ width: "min(420px,80%)", opacity: on ? 1 : 0.35 }} aria-hidden />;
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
  return (
    <p className={`${small ? "text-[15px] leading-snug" : "text-[clamp(17px,2.3vh,23px)] leading-relaxed"} font-medium`}>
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
const card = "rounded-2xl border border-white/80 bg-white/75 backdrop-blur-xl shadow-[0_12px_34px_-20px_rgba(0,46,110,.38)]";
const cap = "text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#5B7090]";
function Bars({ title, items, unit }: { title: string; items: { label: string; value: number }[]; unit?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className={`${card} p-3`}>
      <div className={`${cap} mb-2`}>{title}</div>
      <div className="flex h-28 items-end gap-1.5">
        {items.slice(-8).map((it, i) => (
          <div key={it.label + i} className="flex flex-1 flex-col items-center gap-1" title={unit === "₹" ? inr(it.value) : String(it.value)}>
            <motion.div className="w-full rounded-t-md" style={{ background: `linear-gradient(180deg, ${SKY}, #0A5BB0)` }}
              initial={{ height: 0 }} animate={{ height: `${Math.max(4, (it.value / max) * 88)}px` }} transition={{ duration: 1, delay: 0.1 + i * 0.07, ease: [0.25, 0.8, 0.25, 1] }} />
            <span className="w-full truncate text-center text-[9.5px] text-[#6B7F99]">{it.label}</span>
          </div>
        ))}
      </div>
    </div>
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
      <div className={cap}>{me?.title || "Live board"}</div>
      <div className="grid grid-cols-2 gap-2">
        {ov.kpis.slice(0, 4).map((k, i) => (
          <motion.div key={k.label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 + i * 0.07, duration: 0.5 }} className={`${card} p-3`}>
            <div className="truncate text-[10.5px] font-semibold text-[#6B7F99]">{k.label}</div>
            <div className="mt-0.5 text-[19px] font-extrabold tracking-tight" style={{ color: NAVY }}><CountUp value={Number(k.value) || 0} fmt={kpiFmt(k.unit)} /></div>
          </motion.div>
        ))}
      </div>
      {bars && <Bars title={bars.t} items={bars.i} unit={bars.u} />}
      {ring && <Ring title={ring.t} items={ring.i} />}
      {ov.goal && (
        <div className={`${card} p-3`}>
          <div className={`${cap} flex justify-between`}><span className="truncate">{ov.goal.name}</span><span>{Math.round((ov.goal.saved / Math.max(1, ov.goal.target)) * 100)}%</span></div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#EEF3F8]"><motion.div className="h-full rounded-full" style={{ background: `linear-gradient(90deg, ${SKY}, #0A5BB0)` }} initial={{ width: 0 }} animate={{ width: `${Math.min(100, (ov.goal.saved / Math.max(1, ov.goal.target)) * 100)}%` }} transition={{ duration: 1.2, ease: "easeOut" }} /></div>
          <div className="mt-1 text-[11px] text-[#5B7090]">{inr(ov.goal.saved)} of {inr(ov.goal.target)}</div>
        </div>
      )}
      {cases.length > 0 && (
        <div className={`${card} p-3`}>
          <div className={`${cap} mb-1.5`}>Open complaints</div>
          {cases.map((c) => (
            <div key={c.id} className="flex items-center gap-2 py-1 text-[12px] text-[#3D5272]">
              <span className={`size-2 shrink-0 rounded-full ${c.clock === "breached" ? "bg-rose-500" : c.clock === "due" ? "bg-amber-400" : "bg-emerald-500"}`} />
              <b className="shrink-0 whitespace-nowrap" style={{ color: NAVY }}>{c.id}</b><span className="truncate">{c.title}</span>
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
function Stepper({ state, intent }: { state: OrbState; intent?: string }) {
  const steps = ["Listen", "Hear", "Understand", "Act", "Speak"];
  const at = state === "listening" ? 0 : state === "hearing" ? 1 : state === "thinking" ? 2 : state === "speaking" ? 4 : -1;
  const pct = at < 0 ? 0 : (at / (steps.length - 1)) * 100;
  return (
    <div className="relative mx-auto w-full max-w-[520px] px-3">
      <div className="absolute left-6 right-6 top-[7px] h-[2px] rounded bg-[#E2EAF3]" />
      <div className="absolute left-6 top-[7px] h-[2px] rounded transition-[width] duration-700 ease-out" style={{ width: `calc((100% - 3rem) * ${pct / 100})`, background: `linear-gradient(90deg, ${NAVY}, ${SKY})` }} />
      <div className="relative flex justify-between">
        {steps.map((s, i) => {
          const run = i === at, done = at >= 0 && i < at;
          return (
            <div key={s} className="flex w-16 flex-col items-center gap-1">
              <span className="size-4 rounded-full border-2 transition-colors duration-500"
                style={{ borderColor: run ? SKY : done ? NAVY : "#D3DEEA", background: done ? NAVY : "#fff", animation: run ? "pbreathe 2.2s ease-in-out infinite" : undefined }} />
              <span className="text-[10.5px] font-semibold transition-colors duration-500" style={{ color: run ? "#0079B8" : done ? NAVY : "#9AA9BB" }}>{s}</span>
              {s === "Understand" && done && intent ? <span className="-mt-0.5 max-w-[90px] truncate text-[9.5px] text-[#6B7F99]">{intent.replace(/[._]/g, " ")}</span> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ the control row */
function Controls(p: { state: OrbState; voiceLive: boolean; muted: boolean; lang: string; text: string; setText: (s: string) => void; submit: () => void;
  onMic: () => void; onStop: () => void; onMute: () => void; onLang: (l: "en" | "kn") => void }) {
  const speaking = p.state === "speaking" || p.state === "thinking";
  const round = "grid size-11 shrink-0 place-items-center rounded-full border shadow-sm transition-all duration-300";
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <button onClick={p.onMic} title={p.voiceLive ? "End voice (Esc)" : "Start talking"} aria-label="Microphone"
          className={`${round} size-12 border-transparent text-white ${p.voiceLive ? "shadow-[0_0_0_6px_rgba(0,186,242,.18)]" : ""}`} style={{ background: p.voiceLive ? "linear-gradient(135deg,#00BAF2,#0A7FD6)" : "#002E6E" }}>
          {p.voiceLive ? <Mic className="size-5" /> : <MicOff className="size-5" />}
        </button>
        <button onClick={p.onStop} disabled={!speaking} title="Stop Meera (S)" aria-label="Stop"
          className={`${round} ${speaking ? "border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100" : "border-[#E2EAF3] bg-white/80 text-[#B4C2D3]"}`}><Square className="size-4 fill-current" /></button>
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-[#D9E4EF] bg-white/90 p-1.5 pl-4 shadow-[0_10px_30px_-18px_rgba(0,46,110,.4)] backdrop-blur transition-shadow focus-within:border-[#00BAF2]/60 focus-within:shadow-[0_0_0_4px_rgba(0,186,242,.12)]">
          <input value={p.text} onChange={(e) => p.setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") p.submit(); }} placeholder={p.lang === "kn" ? "ಮೀರಾಗೆ ಬರೆಯಿರಿ, ಅಥವಾ ಮಾತಾಡಿ…" : "…or type what you would say, then Enter"} className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-[#9AA9BB]" style={{ color: NAVY }} />
          <button onClick={p.submit} disabled={!p.text.trim()} className="grid size-9 place-items-center rounded-full text-white transition-opacity disabled:opacity-40" style={{ background: SKY }} title="Send"><ArrowUp className="size-4" /></button>
        </div>
        <button onClick={p.onMute} title={p.muted ? "Unmute (M)" : "Mute (M)"} aria-label="Mute"
          className={`${round} ${p.muted ? "border-rose-200 bg-rose-50 text-rose-600" : "border-[#E2EAF3] bg-white/90 text-[#002E6E] hover:bg-[#F2F7FC]"}`}>{p.muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}</button>
        <div className="flex shrink-0 rounded-full border border-[#E2EAF3] bg-white/90 p-0.5 text-[12px] font-bold shadow-sm">
          {(["en", "kn"] as const).map((l) => (
            <button key={l} onClick={() => p.onLang(l)} className={`rounded-full px-2.5 py-1.5 transition-colors duration-300 ${p.lang === l ? "text-white" : "text-[#5B7090] hover:text-[#002E6E]"}`} style={{ background: p.lang === l ? NAVY : "transparent" }}>{l === "en" ? "EN" : "ಕನ್ನಡ"}</button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-[#6B7F99]">
        <span className={`flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold ${p.voiceLive && !p.muted ? "border-[#00BAF2]/40 bg-[#E6F6FD] text-[#004A80]" : "border-[#E2EAF3] bg-white/70"}`}>
          <span className="size-1.5 rounded-full" style={{ background: p.voiceLive && !p.muted ? SKY : "#B4C2D3", animation: p.voiceLive && !p.muted ? "pbreathe 2.4s ease-in-out infinite" : undefined }} />
          {p.muted ? "Mic muted" : p.voiceLive ? "Hands-free · just talk, interrupt any time" : "Tap the mic to talk"}
        </span>
        <span><b className="text-[#3D5272]">Esc</b> close · <b className="text-[#3D5272]">M</b> mute · <b className="text-[#3D5272]">S</b> stop her</span>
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
  showTrace?: boolean;
}) {
  const { open, viz } = props;
  const state = useSteady(props.state);
  const level = useSaathiLive((s) => s.level);
  const [text, setText] = React.useState("");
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
          <div className="relative z-10 flex items-center justify-between gap-3 border-b border-[#E2EAF3] bg-white/80 px-4 py-2.5 backdrop-blur-md">
            <div className="flex items-center gap-3">
              <button onClick={props.onClose} className="flex items-center gap-1 rounded-full border border-[#E2EAF3] bg-white px-3 py-1.5 text-[13px] font-semibold shadow-sm transition-colors hover:bg-[#F2F7FC]"><ChevronLeft className="size-4" />Back to desk</button>
              <div className="hidden leading-tight sm:block">
                <div className="text-[15px] font-extrabold tracking-tight">Meera <span className="font-semibold" style={{ color: SKY }}>· Paytm Satark</span></div>
                <div className="text-[11px] text-[#6B7F99]">{props.me ? (props.me.key === "merchant" ? "Merchant · Anjali Tiffin Centre" : props.me.title) : ""}</div>
              </div>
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
          <div className="relative z-10 grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto overflow-x-hidden px-4 py-3 lg:grid-cols-[minmax(260px,320px)_minmax(0,1fr)_minmax(280px,360px)] lg:overflow-hidden">
            <motion.aside initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1, duration: 0.6, ease: "easeOut" }}
              className={`order-2 space-y-3 pr-1 lg:order-1 lg:min-h-0 lg:overflow-y-auto ${thin}`}>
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
                <div className="flex min-h-[420px] w-full flex-1 flex-col">
                  <div className="mb-2 flex items-center gap-3">
                    <div className="relative size-[84px] shrink-0 cursor-pointer rounded-full bg-white shadow-[0_8px_24px_-10px_rgba(0,46,110,.35)]" onClick={props.onOrb}><VoiceOrb state={state} level={level} size={84} calm /></div>
                    <div className="min-w-0 flex-1"><div className="text-[11px] font-bold uppercase tracking-[0.16em]" style={{ color: "#0079B8" }}>{LABEL[state]}</div><Caption key={capKey} text={props.meeraText} upto={props.upto} small /></div>
                  </div>
                  <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: "easeOut" }}
                    className={`${card} min-h-0 flex-1 overflow-hidden p-2`}>
                    <VizStage spec={viz} spoken={props.spoken} done={props.vizDone} onClose={props.onCloseViz} onAsk={props.onAsk} className="h-full" />
                  </motion.div>
                </div>
              ) : (
                <>
                  <div className="relative mt-[4vh] grid place-items-center" style={{ width: "min(46vh,86vw,460px)", height: "min(46vh,86vw,460px)" }}>
                    {/* the canvas is far larger than this box and transparent, so the crown, rings and glow spread freely into the page */}
                    <div className="pointer-events-none absolute -inset-[34%]"><VoiceOrb state={state} level={level} size={840} calm className="!h-full !w-full" /></div>
                    <button aria-label="Meera" className="absolute inset-[18%] cursor-pointer rounded-full" onClick={props.onOrb} />
                    {props.voiceLive && <Meters />}
                  </div>
                  <div className="-mt-3 flex h-7 items-center gap-2 rounded-full border border-[#E2EAF3] bg-white/90 px-3 text-[11px] font-bold uppercase tracking-[0.16em] shadow-sm" style={{ color: "#0079B8" }}>
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span key={state} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>{LABEL[state]}</motion.span>
                    </AnimatePresence>
                    {thinking && <span className="flex gap-0.5">{[0, 1, 2].map((i) => <span key={i} className="size-1 rounded-full bg-current" style={{ animation: `pdot 1.4s ease-in-out ${i * 0.18}s infinite` }} />)}</span>}
                  </div>
                  <div className="mt-2 min-h-[20px] text-[13px] text-[#6B7F99]">{props.heard ? <>you · <span style={{ color: NAVY }}>{props.heard}</span></> : null}</div>
                  <div className="mt-1 min-h-[70px] w-full max-w-[720px] text-center">
                    <Caption key={capKey} text={props.meeraText || "Say hello. Talk over me any time, I'll stop and listen."} upto={props.meeraText ? props.upto : 999} />
                  </div>
                </>
              )}
              <div className="mt-2 w-full max-w-[720px] space-y-3">
                <div className="flex justify-center"><Wave state={state} /></div>
                {props.showTrace !== false && <Stepper state={state} intent={props.intent} />}
                <Controls state={state} voiceLive={props.voiceLive} muted={props.muted} lang={props.lang} text={text} setText={setText} submit={submit}
                  onMic={props.onMic} onStop={props.onStopSpeaking} onMute={props.onMute} onLang={props.onLang} />
              </div>
            </section>

            <motion.aside initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15, duration: 0.6, ease: "easeOut" }}
              className={`${card} order-3 flex max-h-[70vh] flex-col p-3 lg:max-h-none lg:min-h-0`}>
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

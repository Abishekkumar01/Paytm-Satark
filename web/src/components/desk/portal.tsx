"use client";
// Desk switch transition: an iris opens in the destination desk's colour, rings spin, the route
// "from -> to" beams across, then the new desk rises. Plays a short whoosh (WebAudio, no files).
import * as React from "react";
import { AnimatePresence, motion } from "motion/react";

export interface PortalTarget { person: string; title: string; level: string; color: string; initials: string; from?: string }

let ctx: AudioContext | null = null;
export function whoosh() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = ctx || new AC();
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); const f = ctx.createBiquadFilter(); const g = ctx.createGain();
    o.type = "sawtooth"; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(620, t + 0.55);
    f.type = "lowpass"; f.frequency.setValueAtTime(380, t); f.frequency.exponentialRampToValueAtTime(2300, t + 0.55);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.04, t + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    o.connect(f).connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.75);
    const d = ctx.createOscillator(); const dg = ctx.createGain();
    d.type = "sine"; d.frequency.setValueAtTime(880, t + 0.5); d.frequency.exponentialRampToValueAtTime(1320, t + 0.62);
    dg.gain.setValueAtTime(0.0001, t + 0.5); dg.gain.exponentialRampToValueAtTime(0.05, t + 0.53); dg.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
    d.connect(dg).connect(ctx.destination); d.start(t + 0.5); d.stop(t + 1.05);
  } catch { /* audio blocked */ }
}

export function chime(tone: "ok" | "warn" = "ok") {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = ctx || new AC();
    const notes = tone === "ok" ? [784, 1175] : [698, 587];
    notes.forEach((hz, i) => {
      const t = ctx!.currentTime + i * 0.11;
      const o = ctx!.createOscillator(); const g = ctx!.createGain();
      o.type = "sine"; o.frequency.value = hz;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
      o.connect(g).connect(ctx!.destination); o.start(t); o.stop(t + 0.4);
    });
  } catch { /* audio blocked */ }
}

const STREAKS = Array.from({ length: 40 }, (_, i) => ({ a: i * 9 + ((i * 37) % 7), d: (i % 10) * 0.06, l: 30 + ((i * 13) % 40) }));

export function Portal({ target }: { target: PortalTarget | null }) {
  return (
    <AnimatePresence>
      {target && (
        <motion.div
          key={target.person}
          className="fixed inset-0 z-[80] grid place-items-center overflow-hidden"
          initial={{ clipPath: "circle(0% at 14% 50%)" }}
          animate={{ clipPath: "circle(150% at 14% 50%)" }}
          exit={{ clipPath: "circle(0% at 50% 46%)", opacity: 0.6 }}
          transition={{ duration: 0.75, ease: [0.7, 0, 0.2, 1] }}
          style={{ background: `radial-gradient(circle at 50% 46%, ${target.color}55, #0b1220 62%)` }}
        >
          <div className="absolute inset-0 [perspective:700px]">
            <div className="absolute inset-x-[-50%] bottom-[-30%] h-[80%] opacity-40 [transform:rotateX(62deg)] animate-[floor_1.6s_linear_infinite]"
              style={{ backgroundImage: `linear-gradient(${target.color}66 1px, transparent 1px), linear-gradient(90deg, ${target.color}66 1px, transparent 1px)`, backgroundSize: "56px 56px" }} />
          </div>
          {STREAKS.map((s, i) => (
            <span key={i} className="absolute left-1/2 top-[46%] h-[2px] origin-left rounded-full"
              style={{ width: `${s.l}vmax`, transform: `rotate(${s.a}deg)`, background: `linear-gradient(90deg, transparent, ${target.color}, transparent)`,
                animation: `streak 1.1s ${s.d}s cubic-bezier(.2,.8,.2,1) infinite` }} />
          ))}
          <motion.div className="relative z-10 flex flex-col items-center text-center text-white"
            initial={{ scale: 0.7, filter: "blur(14px)", opacity: 0 }} animate={{ scale: 1, filter: "blur(0px)", opacity: 1 }}
            exit={{ scale: 1.25, filter: "blur(16px)", opacity: 0 }} transition={{ duration: 0.8, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}>
            <div className="relative grid size-[200px] place-items-center">
              <span className="absolute inset-0 rounded-full animate-[spin_2.4s_linear_infinite]" style={{ background: `conic-gradient(from 0deg, transparent, ${target.color}, transparent 40%)`, mask: "radial-gradient(circle, transparent 62%, #000 63%, #000 66%, transparent 67%)" }} />
              <span className="absolute inset-4 rounded-full animate-[spin_1.7s_linear_infinite_reverse]" style={{ background: `conic-gradient(from 90deg, transparent, #ffffff, transparent 30%)`, mask: "radial-gradient(circle, transparent 64%, #000 65%, #000 67%, transparent 68%)" }} />
              <span className="absolute -inset-6 rounded-full border border-dashed border-white/25 animate-[spin_9s_linear_infinite]" />
              <motion.span initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ delay: 0.38, duration: 0.7, ease: [0.34, 1.4, 0.64, 1] }}
                className="grid size-24 place-items-center rounded-full text-3xl font-extrabold shadow-[0_0_60px_var(--c)]"
                style={{ background: `radial-gradient(circle at 35% 30%, #fff, ${target.color})`, color: "#0b1220", ["--c" as string]: target.color }}>
                {target.initials}
              </motion.span>
            </div>
            <motion.h2 initial={{ y: 18, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.35 }}
              className="mt-7 text-[clamp(22px,3.2vw,34px)] font-extrabold tracking-tight" style={{ textShadow: `0 0 30px ${target.color}` }}>
              Opening {target.person.split(" ")[0]}&apos;s desk
            </motion.h2>
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.48 }}
              className="mt-2 text-[12px] font-bold uppercase tracking-[0.18em]" style={{ color: target.color }}>
              {target.title} · {target.level} · logged in
            </motion.p>
            {target.from && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.55 }}
                className="mt-5 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-widest text-white/70">
                <span>{target.from}</span>
                <span className="relative h-[3px] w-32 overflow-hidden rounded-full bg-white/15">
                  <span className="absolute inset-y-0 w-10 rounded-full bg-white animate-[beam_1s_ease-in-out_infinite]" />
                </span>
                <span>{target.person.split(" ")[0]}</span>
              </motion.div>
            )}
            <div className="mt-6 h-[3px] w-56 overflow-hidden rounded-full bg-white/15">
              <motion.span className="block h-full rounded-full" style={{ background: target.color }} initial={{ width: 0 }} animate={{ width: "100%" }} transition={{ duration: 1.15, ease: "easeInOut" }} />
            </div>
          </motion.div>
          <style>{`
            @keyframes streak { 0% { opacity:0; transform: rotate(var(--r,0)) } }
            @keyframes floor { to { background-position: 0 56px } }
            @keyframes beam { from { left: -40px } to { left: 128px } }
          `}</style>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

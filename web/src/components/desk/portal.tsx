"use client";
// Desk switch: a light Paytm-blue veil opens from the centre, fine light streaks radiate outwards, the two desks
// (from -> to) sit inside a slowly turning ring, the new desk's name rises in, a hairline progress fills, and the
// veil dissolves into the new desk. Calm and quick (about 1.4 s), with a soft airy whoosh (WebAudio, no files).
import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { ROLE_ICON } from "@/components/ui/role-mark";

export interface PortalTarget { person: string; title: string; level: string; color: string; initials: string; from?: string; fromInitials?: string; fromColor?: string; roleKey?: string; fromKey?: string }

export { whoosh, chime, micTick, goLive } from "@/lib/sound";

const NAVY = "#002E6E", SKY = "#00BAF2";
const STREAKS = Array.from({ length: 28 }, (_, i) => ({ a: i * (360 / 28) + ((i * 37) % 9) - 4, d: (i % 7) * 0.05, l: 26 + ((i * 13) % 22), w: i % 3 === 0 ? 2 : 1 }));
const EASE = [0.22, 1, 0.36, 1] as const;

function Avatar({ text, color, size, delay, ring, role }: { text: string; color: string; size: number; delay: number; ring?: boolean; role?: string }) {
  const Icon = role ? ROLE_ICON[role] : undefined;
  void color;
  return (
    <motion.span initial={{ scale: 0.6, opacity: 0, filter: "blur(8px)" }} animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }} transition={{ delay, duration: 0.6, ease: EASE }}
      className="relative grid shrink-0 place-items-center rounded-[22%] font-extrabold"
      style={{ width: size, height: size, fontSize: size * 0.3, color: ring ? "#fff" : NAVY,
        background: ring ? `linear-gradient(145deg, ${NAVY}, #0A5BB0)` : "#ffffff",
        border: ring ? `1px solid ${NAVY}` : "1px solid rgba(0,46,110,.14)",
        boxShadow: ring ? `0 0 0 4px #fff, 0 0 0 5px ${SKY}66, 0 18px 40px -14px rgba(0,46,110,.55)` : "0 0 0 4px #fff, 0 12px 30px -14px rgba(0,46,110,.35)" }}>
      {Icon ? <Icon strokeWidth={1.6} style={{ width: size * 0.46, height: size * 0.46 }} /> : text}
    </motion.span>
  );
}

export function Portal({ target }: { target: PortalTarget | null }) {
  return (
    <AnimatePresence>
      {target && (
        <motion.div
          key={target.person}
          className="fixed inset-0 z-[80] grid place-items-center overflow-hidden"
          initial={{ opacity: 0, clipPath: "circle(0% at 50% 46%)" }}
          animate={{ opacity: 1, clipPath: "circle(150% at 50% 46%)" }}
          exit={{ opacity: 0, filter: "blur(10px)", scale: 1.04 }}
          transition={{ duration: 0.6, ease: EASE }}
          style={{ background: "radial-gradient(ellipse at 50% 46%, #FFFFFF 0%, #F2F9FE 32%, #DDF2FD 62%, #C7E8FA 100%)" }}
        >
          {/* corner washes in the Paytm blues */}
          <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(50vw 45vh at 0% 0%, rgba(0,186,242,.22), transparent 70%), radial-gradient(50vw 45vh at 100% 100%, rgba(0,186,242,.2), transparent 70%), radial-gradient(45vw 40vh at 100% 0%, rgba(0,46,110,.1), transparent 70%), radial-gradient(45vw 40vh at 0% 100%, rgba(0,46,110,.08), transparent 70%)" }} />
          {/* fine light streaks radiating from the centre */}
          {STREAKS.map((s, i) => (
            <span key={i} className="absolute left-1/2 top-[46%] origin-left"
              style={{ width: `${s.l}vmax`, height: s.w, transform: `rotate(${s.a}deg) translateX(12vmax)`,
                background: `linear-gradient(90deg, transparent, ${i % 2 ? SKY : "#4FC9F5"} 45%, transparent)`, opacity: 0,
                animation: `pstreak 1.3s ${0.1 + s.d}s cubic-bezier(.2,.8,.2,1) forwards` }} />
          ))}
          <motion.div className="relative z-10 flex flex-col items-center text-center"
            initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }} transition={{ duration: 0.6, delay: 0.1, ease: EASE }}>
            <div className="relative grid size-[230px] place-items-center">
              {/* a slowly turning ring: navy to sky with a soft tail */}
              <span className="absolute inset-0 rounded-full" style={{ background: `conic-gradient(from 0deg, transparent 0deg, ${SKY} 70deg, ${NAVY} 140deg, transparent 220deg)`, mask: "radial-gradient(circle, transparent 66%, #000 67%, #000 69%, transparent 70%)", animation: "pspin 2.6s linear infinite" }} />
              <span className="absolute inset-3 rounded-full border border-[#00BAF2]/25" />
              <span className="absolute -inset-5 rounded-full border border-dashed border-[#002E6E]/15" style={{ animation: "pspin 14s linear infinite reverse" }} />
              <span className="absolute inset-8 rounded-full bg-white/60 backdrop-blur-md shadow-[inset_0_1px_0_#fff,0_20px_50px_-24px_rgba(0,46,110,.4)]" />
              <div className="relative flex items-center">
                {target.fromInitials && (
                  <motion.span initial={{ x: 0 }} animate={{ x: -6 }} transition={{ delay: 0.3, duration: 0.6, ease: EASE }}>
                    <Avatar text={target.fromInitials} color={target.fromColor || "#9CCBEA"} size={62} delay={0.12} role={target.fromKey} />
                  </motion.span>
                )}
                <Avatar text={target.initials} color={target.color} size={target.fromInitials ? 78 : 92} delay={0.28} ring role={target.roleKey} />
              </div>
            </div>
            <motion.h2 initial={{ y: 12, opacity: 0, filter: "blur(6px)" }} animate={{ y: 0, opacity: 1, filter: "blur(0px)" }} transition={{ delay: 0.32, duration: 0.55, ease: EASE }}
              className="mt-6 text-[clamp(22px,2.8vw,32px)] font-extrabold tracking-tight" style={{ color: NAVY }}>
              Opening the {target.person} desk
            </motion.h2>
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.45, duration: 0.5 }}
              className="mt-1.5 text-[11.5px] font-bold uppercase tracking-[0.2em]" style={{ color: "#0A7FC0" }}>
              {target.title} · {target.level}
            </motion.p>
            <div className="mt-6 h-[3px] w-52 overflow-hidden rounded-full bg-[#002E6E]/10">
              <motion.span className="block h-full rounded-full" style={{ background: `linear-gradient(90deg, ${NAVY}, ${SKY})` }} initial={{ width: 0 }} animate={{ width: "100%" }} transition={{ duration: 1.1, ease: "easeInOut" }} />
            </div>
          </motion.div>
          <style>{`
            @keyframes pstreak { 0% { opacity: 0; clip-path: inset(0 100% 0 0) } 35% { opacity: .75 } 100% { opacity: 0; clip-path: inset(0 0 0 0) } }
            @keyframes pspin { to { transform: rotate(360deg) } }
          `}</style>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

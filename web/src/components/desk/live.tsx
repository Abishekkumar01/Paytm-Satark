"use client";
// Live layer of the desks: a strip of everything happening right now (new complaints, Golden Hour
// reports, freezes, escalations) and stacked notification cards for what needs this desk's eyes.
import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertOctagon, BellRing, CheckCircle2, ShieldAlert, Sparkles, X } from "lucide-react";

export interface FeedItem { id: string; text: string; tone: "new" | "ok" | "info" | "warn" | "bad"; case_id?: string | null; who?: string | null; at: number }

const TONE: Record<FeedItem["tone"], { rgb: string; icon: typeof BellRing; title: string }> = {
  new: { rgb: "16,185,129", icon: Sparkles, title: "Just in" },
  ok: { rgb: "16,185,129", icon: CheckCircle2, title: "Done" },
  info: { rgb: "14,165,233", icon: BellRing, title: "Update" },
  warn: { rgb: "234,106,34", icon: ShieldAlert, title: "Scam stopped" },
  bad: { rgb: "224,59,76", icon: AlertOctagon, title: "Urgent" },
};

let audio: AudioContext | null = null;
function ding(tone: FeedItem["tone"]) {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audio = audio || new AC();
    const notes = tone === "bad" ? [587, 440] : tone === "warn" ? [698, 587] : [784, 1175];
    notes.forEach((hz, i) => {
      const t = audio!.currentTime + i * 0.11;
      const o = audio!.createOscillator(); const g = audio!.createGain();
      o.type = "sine"; o.frequency.value = hz;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
      o.connect(g).connect(audio!.destination); o.start(t); o.stop(t + 0.4);
    });
  } catch { /* audio blocked until the first tap */ }
}

const ago = (at: number) => { const s = Math.round((Date.now() - at) / 1000); return s < 20 ? "just now" : s < 60 ? `${s}s ago` : `${Math.round(s / 60)} min ago`; };

export function LiveStrip({ items, onPick }: { items: FeedItem[]; onPick?: (f: FeedItem) => void }) {
  return (
    <div className="flex h-9 items-center gap-3 overflow-hidden px-2">
      <span className="flex shrink-0 items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.14em] text-emerald-700">
        <span className="relative flex size-2"><span className="absolute inset-0 animate-ping rounded-full bg-emerald-500 opacity-60" /><span className="relative size-2 rounded-full bg-emerald-500" /></span>
        Live across all desks
      </span>
      <div className="flex min-w-0 flex-1 gap-2 overflow-hidden [mask-image:linear-gradient(90deg,#000_80%,transparent)]">
        <AnimatePresence initial={false}>
          {items.map((f) => (
            <motion.button key={f.id} layout initial={{ opacity: 0, x: -40, filter: "blur(6px)" }} animate={{ opacity: 1, x: 0, filter: "blur(0px)" }} exit={{ opacity: 0 }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }} onClick={() => onPick?.(f)}
              className="flex shrink-0 items-center gap-1.5 rounded-full border bg-white/80 px-2.5 py-1 text-[11.5px] text-slate-700 shadow-sm"
              style={{ borderColor: `rgba(${TONE[f.tone].rgb},.35)` }}>
              <span className="size-1.5 rounded-full" style={{ background: `rgb(${TONE[f.tone].rgb})`, boxShadow: `0 0 6px rgb(${TONE[f.tone].rgb})` }} />
              {f.case_id && <b className="tabular-nums" style={{ color: `rgb(${TONE[f.tone].rgb})` }}>{f.case_id}</b>}
              <span className="max-w-[360px] truncate">{f.case_id ? f.text.replace(f.case_id, "").replace(/^\s*·?\s*/, "") : f.text}</span>
            </motion.button>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

function Notice({ n, i, onClose, onOpen, paused }: { n: FeedItem; i: number; onClose: () => void; onOpen?: () => void; paused: boolean }) {
  const t = TONE[n.tone];
  const Icon = t.icon;
  const dur = n.tone === "bad" ? 16000 : 9000;
  const [left, setLeft] = React.useState(dur);
  React.useEffect(() => {
    if (paused) return;
    const started = Date.now(); const base = left;
    const id = window.setInterval(() => { const r = base - (Date.now() - started); if (r <= 0) { window.clearInterval(id); onClose(); } else setLeft(r); }, 200);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused]);
  return (
    <motion.div layout drag="x" dragConstraints={{ left: 0, right: 0 }} dragElastic={0.6}
      onDragEnd={(_, info) => { if (Math.abs(info.offset.x) > 90) onClose(); }}
      initial={{ x: 420, opacity: 0, scale: 0.86, rotate: 1.5, filter: "blur(14px)" }}
      animate={{ x: 0, opacity: paused || i === 0 ? 1 : i === 1 ? 0.85 : 0.6, scale: paused || i === 0 ? 1 : 1 - i * 0.05, rotate: 0, filter: "blur(0px)",
        marginTop: !paused && i > 0 ? -58 : 0 }}
      exit={{ y: -16, opacity: 0, scale: 0.93, filter: "blur(6px)" }}
      transition={{ type: "spring", stiffness: 260, damping: 24 }}
      style={{ zIndex: 10 - i, ["--tc" as string]: t.rgb }}
      onClick={onOpen}
      className="relative grid cursor-pointer grid-cols-[42px_1fr_20px] items-start gap-3 overflow-hidden rounded-[20px] border border-white/80 bg-white/95 py-3.5 pl-4 pr-3 shadow-[0_18px_46px_rgba(30,45,80,.18),0_0_36px_rgba(var(--tc),.18)]">
      <span className="absolute bottom-3 left-0 top-3 w-[3px] rounded-r" style={{ background: `rgb(${t.rgb})`, boxShadow: `0 0 12px rgb(${t.rgb})` }} />
      <span className="pointer-events-none absolute inset-0 -translate-x-full animate-[ntsheen_1.3s_.35s_ease-out_forwards] bg-[linear-gradient(105deg,transparent_30%,rgba(255,255,255,.7)_48%,transparent_62%)]" />
      <span className="relative grid size-[42px] place-items-center rounded-[14px]" style={{ background: `rgba(${t.rgb},.12)`, color: `rgb(${t.rgb})` }}>
        <Icon className="size-5" />
        <span className="absolute -inset-1 animate-[ntring_1.6s_ease-out_2] rounded-[17px] border" style={{ borderColor: `rgba(${t.rgb},.6)` }} />
      </span>
      <div className="min-w-0">
        <div className="flex items-center gap-2"><b className="text-[13.5px] text-slate-900">{t.title}</b><span className="text-[11px] text-slate-400">{ago(n.at)}</span></div>
        <p className="line-clamp-3 text-[12.5px] leading-snug text-slate-600">{n.text}</p>
      </div>
      <button onClick={(e) => { e.stopPropagation(); onClose(); }} className="text-slate-400 hover:text-slate-700"><X className="size-4" /></button>
      <span className="absolute bottom-0 left-0 h-[2px]" style={{ width: `${(100 * left) / dur}%`, background: `rgb(${t.rgb})`, transition: "width .2s linear" }} />
    </motion.div>
  );
}

export function NoticeStack({ notes, onClose, onOpen }: { notes: FeedItem[]; onClose: (id: string) => void; onOpen?: (n: FeedItem) => void }) {
  const [hover, setHover] = React.useState(false);
  return (
    <div className="fixed left-1/2 top-4 z-[75] flex w-[min(450px,calc(100vw-32px))] -translate-x-1/2 flex-col gap-2.5"
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <AnimatePresence>
        {notes.slice(0, 3).map((n, i) => (
          <Notice key={n.id} n={n} i={i} paused={hover} onClose={() => onClose(n.id)} onOpen={() => onOpen?.(n)} />
        ))}
      </AnimatePresence>
      <style>{`@keyframes ntsheen{to{transform:translateX(120%)}}@keyframes ntring{0%{transform:scale(.9);opacity:1}100%{transform:scale(1.35);opacity:0}}`}</style>
    </div>
  );
}

/** Feed + notices for a desk. Notices pop for what a desk must act on: new complaints, Golden Hour, scams. */
export function useLive() {
  const [feed, setFeed] = React.useState<FeedItem[]>([]);
  const [notes, setNotes] = React.useState<FeedItem[]>([]);
  const push = React.useCallback((p: { text: string; tone?: string; case_id?: string | null; who?: string | null }) => {
    const tone = (["new", "ok", "info", "warn", "bad"].includes(p.tone || "") ? p.tone : "info") as FeedItem["tone"];
    const f: FeedItem = { id: Math.random().toString(36).slice(2), text: p.text, tone, case_id: p.case_id, who: p.who, at: Date.now() };
    setFeed((xs) => [f, ...xs].slice(0, 8));
    if (tone === "new" || tone === "bad" || tone === "warn") { setNotes((xs) => [f, ...xs].slice(0, 6)); ding(tone); }
  }, []);
  const close = React.useCallback((id: string) => setNotes((xs) => xs.filter((x) => x.id !== id)), []);
  return { feed, notes, push, close };
}

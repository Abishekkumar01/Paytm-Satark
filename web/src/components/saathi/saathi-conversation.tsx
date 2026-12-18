"use client";
// The Meera conversation surface, shared by the desktop panel, the phone drawer and the /app/saathi page:
// header (orb + status + language) that grows into a voice stage when full-duplex voice is live, the message list,
// and the composer. High-frequency voice values are read only in leaf components (LiveOrb, Caption, HearingBubble).
import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion, LayoutGroup } from "motion/react";
import {
  AlertTriangle, ArrowUp, Expand, Hand, Languages, Mic, MicOff, PhoneOff, RotateCcw, SquarePen, X, ChevronDown,
} from "lucide-react";
import { cn } from "@/lib/format";
import { useT, LANGS } from "@/lib/i18n";
import { useApp } from "@/components/providers";
import { useSaathi, useSaathiLive, type SaathiMessage, type VoiceState } from "./saathi-provider";
import { VoiceOrb, OrbAvatar } from "./voice-orb";
import { SaathiCardView, ChipIcon } from "./saathi-cards";
import { saathiDict, SUGGESTIONS, type SaathiKey } from "./i18n";

const spring = { type: "spring" as const, stiffness: 260, damping: 26 };
const isLive = (s: VoiceState) => s !== "off" && s !== "error";
const statusKey = (s: VoiceState): SaathiKey => (`st_${s}` as SaathiKey);

// ---------------------------------------------------------------- leaves that read the live store
export function LiveOrb({ size, className, idleState }: { size: number; className?: string; idleState?: VoiceState }) {
  const { voiceState } = useSaathi();
  const level = useSaathiLive((s) => Math.round(s.level * 50) / 50);
  const state = voiceState === "off" && idleState ? idleState : voiceState;
  return <VoiceOrb state={state} level={level} size={size} className={className} />;
}

/** Karaoke caption: the reply's words, with what has been spoken so far in ink and the rest faint. */
function Caption({ className }: { className?: string }) {
  const caption = useSaathiLive((s) => s.caption);
  const say = useSaathiLive((s) => s.say);
  const heard = useSaathiLive((s) => s.heard);
  const { voiceState } = useSaathi();
  const spokenWords = caption.trim() ? caption.trim().split(/\s+/) : [];
  const sayWords = say.trim() ? say.trim().split(/\s+/) : [];
  const useSay = sayWords.length >= spokenWords.length && spokenWords.length > 0;
  const words = useSay ? sayWords : spokenWords;
  const n = spokenWords.length;
  if (!words.length) {
    return (
      <p className={cn("min-h-[3.2em] text-center text-[13px] leading-relaxed text-muted", className)}>
        {voiceState === "hearing" || voiceState === "thinking" ? (heard && voiceState === "thinking" ? `“${heard}”` : "") : ""}
      </p>
    );
  }
  return (
    <p className={cn("min-h-[3.2em] text-center text-[15px] font-medium leading-relaxed", className)} aria-hidden>
      {words.map((w, i) => (
        <motion.span key={i + w} className="inline-block whitespace-pre"
          initial={i < n ? { opacity: 0.25, y: 3, filter: "blur(2px)" } : false}
          animate={{ opacity: i < n ? 1 : 0.28, y: 0, filter: "blur(0px)", color: i < n ? "var(--ink)" : "var(--muted)" }}
          transition={{ duration: 0.22, ease: "easeOut" }}>
          {w}{i < words.length - 1 ? " " : ""}
        </motion.span>
      ))}
    </p>
  );
}

function HearingBubble() {
  const t = useT(saathiDict);
  const mic = useSaathiLive((s) => Math.round(s.mic * 20) / 20);
  return (
    <motion.div layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring}
      className="flex justify-end">
      <div className="flex items-center gap-2.5 rounded-[20px] rounded-br-md border border-dashed border-brand/40 bg-brand/[.06] px-3.5 py-2.5">
        <span className="flex h-4 items-center gap-[3px]" aria-hidden>
          {[0.6, 1, 0.75, 0.9, 0.5].map((k, i) => (
            <motion.span key={i} className="w-[3px] rounded-full bg-brand" animate={{ height: 4 + Math.min(1, mic * k * 1.4) * 12 }} transition={{ type: "spring", stiffness: 500, damping: 30 }} />
          ))}
        </span>
        <span className="text-[13px] font-medium text-brand-deep">{t("st_hearing")}</span>
      </div>
    </motion.div>
  );
}

function Typing() {
  const t = useT(saathiDict);
  return (
    <motion.div layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={spring}
      className="flex items-end gap-2" role="status" aria-label={t("typing")}>
      <OrbAvatar size={26} />
      <div className="flex h-10 items-center gap-1 rounded-[20px] rounded-bl-md border border-line bg-surface px-4 shadow-card">
        {[0, 1, 2].map((i) => (
          <motion.span key={i} className="h-1.5 w-1.5 rounded-full bg-ink/40"
            animate={{ y: [0, -4, 0], opacity: [0.4, 1, 0.4] }} transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15, ease: "easeInOut" }} />
        ))}
      </div>
    </motion.div>
  );
}

// ---------------------------------------------------------------- header + voice stage
function LangChip() {
  const { lang, setLang } = useApp();
  const t = useT(saathiDict);
  const cur = LANGS.find((l) => l.code === lang) || LANGS[0];
  const next = LANGS[(LANGS.findIndex((l) => l.code === lang) + 1) % LANGS.length];
  return (
    <button type="button" onClick={() => setLang(next.code)} aria-label={`${t("language")}: ${cur.label}. → ${next.label}`}
      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-[12px] font-semibold text-ink-2 transition-colors hover:bg-surface-2">
      <Languages className="h-3.5 w-3.5 text-brand" />{cur.native}
    </button>
  );
}

function Header({ variant, onClose }: { variant: "panel" | "sheet" | "page"; onClose?: () => void }) {
  const t = useT(saathiDict);
  const s = useSaathi();
  const live = isLive(s.voiceState);
  return (
    <div className="relative shrink-0 border-b border-line bg-surface/80">
      <div className="flex items-center gap-3 px-4 py-3">
        <div className="relative">
          {live ? <OrbAvatar size={40} live /> : <LiveOrb size={40} idleState="listening" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-[15px] font-bold tracking-tight text-ink">
            {t("name")}
            {live && <span className="inline-flex items-center gap-1 rounded-full bg-ok/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-ok"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ok" />{t("live")}</span>}
          </p>
          <AnimatePresence mode="wait" initial={false}>
            <motion.p key={s.voiceState + (s.busy ? "b" : "")} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16 }}
              className={cn("truncate text-[12px]", s.voiceState === "error" ? "text-danger" : "text-muted")}>
              {s.voiceState === "off" ? (s.busy ? t("st_thinking") : t("st_off")) : t(statusKey(s.voiceState))}
            </motion.p>
          </AnimatePresence>
        </div>
        <LangChip />
        {s.messages.length > 0 && (
          <button type="button" onClick={s.reset} aria-label={t("new_chat")} title={t("new_chat")} className="grid h-9 w-9 place-items-center rounded-xl text-ink-2 hover:bg-ink/5"><SquarePen className="h-4 w-4" /></button>
        )}
        {variant === "panel" && (
          <Link href="/app/saathi" aria-label={t("fullscreen")} title={t("fullscreen")} className="grid h-9 w-9 place-items-center rounded-xl text-ink-2 hover:bg-ink/5"><Expand className="h-4 w-4" /></Link>
        )}
        {onClose && (
          <button type="button" onClick={onClose} aria-label={t("minimise")} className="grid h-9 w-9 place-items-center rounded-xl text-ink-2 hover:bg-ink/5"><ChevronDown className="h-5 w-5" /></button>
        )}
      </div>
      <AnimatePresence initial={false}>
        {live && (
          <motion.div key="stage" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ type: "spring", stiffness: 220, damping: 28 }} className="overflow-hidden">
            <VoiceStage big={variant === "page"} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function VoiceStage({ big }: { big?: boolean }) {
  const t = useT(saathiDict);
  const s = useSaathi();
  const ctl = "flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-[14px] px-3.5 text-[13px] font-semibold transition active:scale-[.97]";
  return (
    <div className="paper flex flex-col items-center gap-2 px-4 pb-4 pt-1">
      <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 200, damping: 18, delay: 0.05 }}>
        <LiveOrb size={big ? 200 : 140} />
      </motion.div>
      <Caption className="max-w-[36ch] px-2" />
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => s.mute()} aria-pressed={s.muted} aria-label={s.muted ? t("unmute") : t("mute")}
          className={cn(ctl, s.muted ? "bg-ink text-white" : "border border-line bg-surface text-ink hover:bg-surface-2")}>
          {s.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}{s.muted ? t("unmute") : t("mute")}
        </button>
        <button type="button" onClick={s.interrupt} aria-label={t("interrupt")} disabled={s.voiceState !== "speaking" && s.voiceState !== "thinking"}
          className={cn(ctl, "border border-line bg-surface text-ink hover:bg-surface-2 disabled:opacity-40")}>
          <Hand className="h-4 w-4" />{t("interrupt")}
        </button>
        <button type="button" onClick={s.stopVoice} aria-label={t("end")} className={cn(ctl, "bg-danger text-white hover:bg-[#c03b3b]")}>
          <PhoneOff className="h-4 w-4" />{t("end")}
        </button>
      </div>
      <p className="text-center text-[10.5px] text-muted">{t("voice_lang_note")}</p>
    </div>
  );
}

// ---------------------------------------------------------------- messages
const YES_NO: Record<string, Partial<Record<"hi" | "kn", string>>> = {
  yes: { hi: "हाँ", kn: "ಹೌದು" }, no: { hi: "नहीं", kn: "ಇಲ್ಲ" },
};

function scanTextFrom(prev?: SaathiMessage) {
  if (!prev) return undefined;
  const m = prev.text.match(/check (?:this )?(?:message|sms|link)?\s*:\s*([\s\S]+)/i);
  return m ? m[1].trim() : undefined;
}

function Bubble({ m, prevUser, isLast, onNavigate }: { m: SaathiMessage; prevUser?: SaathiMessage; isLast: boolean; onNavigate?: () => void }) {
  const t = useT(saathiDict);
  const s = useSaathi();
  const { lang } = useApp();
  if (m.role === "user") {
    return (
      <div className="flex flex-col items-end gap-1">
        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-[20px] rounded-br-md bg-brand-deep px-3.5 py-2.5 text-[14px] leading-relaxed text-white shadow-[0_6px_16px_-10px_rgba(10,42,102,.7)]">
          {m.text}
        </div>
        {m.via === "voice" && <span className="flex items-center gap-1 pr-1 text-[10.5px] text-muted"><Mic className="h-3 w-3" />{t("via_voice")}</span>}
      </div>
    );
  }
  if (m.pending) return <Typing />;
  if (m.error) {
    return (
      <div className="flex items-end gap-2" role="alert">
        <OrbAvatar size={26} />
        <div className="max-w-[85%] rounded-[20px] rounded-bl-md border border-danger/25 bg-danger/[.05] px-3.5 py-2.5">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-danger"><AlertTriangle className="h-4 w-4" />{m.error.message}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="rounded-lg bg-ink/5 px-2 py-1 text-[11px] text-ink-2">{t("error_id")}: {m.error.errorId}</code>
            {m.retryText && (
              <button type="button" onClick={() => s.retry(m.id)} className="inline-flex h-8 items-center gap-1 rounded-xl border border-line bg-surface px-2.5 text-[12px] font-semibold text-ink hover:bg-surface-2">
                <RotateCcw className="h-3.5 w-3.5" />{t("retry")}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
  const hasConfirm = m.cards?.some((c) => c.type === "confirm");
  const scanText = scanTextFrom(prevUser);
  const label = (o: string) => (lang !== "en" && YES_NO[o.toLowerCase()]?.[lang]) || o;
  return (
    <div className="flex items-start gap-2">
      <OrbAvatar size={26} className="mt-1" />
      <div className="min-w-0 max-w-[88%] flex-1 space-y-2">
        {m.text && (
          <div className="w-fit max-w-full whitespace-pre-wrap break-words rounded-[20px] rounded-tl-md border border-line bg-surface px-3.5 py-2.5 text-[14px] leading-relaxed text-ink shadow-card">
            {m.text}
          </div>
        )}
        {m.cards?.map((c, i) => (
          <motion.div key={i} initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ ...spring, delay: 0.08 + i * 0.05 }}>
            <SaathiCardView card={c} scanText={scanText} answered={m.answered} onNavigate={onNavigate}
              onAnswer={(text, display) => s.answer(m.id, text, display)} />
          </motion.div>
        ))}
        {!hasConfirm && m.options && m.options.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {m.options.map((o) => (
              <button key={o} type="button" disabled={m.answered} onClick={() => s.answer(m.id, o, label(o))}
                className="h-10 rounded-full border border-brand/30 bg-brand/[.07] px-4 text-[13px] font-semibold capitalize text-brand-deep transition hover:bg-brand/[.12] active:scale-[.97] disabled:opacity-40">
                {label(o)}
              </button>
            ))}
          </div>
        )}
        {isLast && !hasConfirm && m.suggestions && m.suggestions.filter((q) => !(m.options || []).some((o) => o.toLowerCase() === q.toLowerCase()) && !/^(yes|no|haan|nahi|houdu|illa)$/i.test(q.trim())).length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {m.suggestions.filter((q) => !(m.options || []).some((o) => o.toLowerCase() === q.toLowerCase()) && !/^(yes|no|haan|nahi|houdu|illa)$/i.test(q.trim())).slice(0, 4).map((q) => (
              <button key={q} type="button" onClick={() => s.send(q)}
                className="rounded-full border border-line bg-surface px-3 py-1.5 text-[12px] font-medium text-ink-2 transition hover:border-brand/40 hover:text-ink">
                {q}
              </button>
            ))}
          </div>
        )}
        {m.via === "voice" && <span className="flex items-center gap-1 pl-1 text-[10.5px] text-muted"><Mic className="h-3 w-3" />{t("via_voice")}</span>}
      </div>
    </div>
  );
}

function Welcome() {
  const t = useT(saathiDict);
  const s = useSaathi();
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="flex flex-col items-center px-2 pb-4 pt-6 text-center">
      <button type="button" onClick={() => void s.startVoice()} aria-label={t("mic_start")} className="rounded-full transition-transform active:scale-[.97]">
        <LiveOrb size={148} idleState="listening" />
      </button>
      <p className="mt-3 text-[18px] font-bold tracking-tight text-ink">{t("welcome_title")}</p>
      <p className="mt-1 max-w-[30ch] text-[13px] text-ink-2">{t("welcome_sub")}</p>
      <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-brand/[.08] px-3 py-1.5 text-[12px] font-semibold text-brand-deep">
        <Mic className="h-3.5 w-3.5" />{t("tap_to_talk")}: {t("interrupt_hint").toLowerCase()}
      </p>
      <div className="mt-5 grid w-full grid-cols-2 gap-2">
        {SUGGESTIONS.map((x, i) => (
          <motion.button key={x.key} type="button" onClick={() => s.send(x.query, { display: t(x.key) })}
            initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.1 + i * 0.04 }}
            className="flex min-h-11 items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-2.5 text-left text-[12.5px] font-semibold text-ink shadow-card transition hover:-translate-y-0.5 hover:shadow-pop active:translate-y-0">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-xl bg-ink/[.04]"><ChipIcon kind={x.icon} /></span>
            <span className="min-w-0 leading-snug">{t(x.key)}</span>
          </motion.button>
        ))}
      </div>
    </motion.div>
  );
}

function MessageList({ onNavigate }: { onNavigate?: () => void }) {
  const s = useSaathi();
  const ref = React.useRef<HTMLDivElement>(null);
  const stick = React.useRef(true);
  const showThinking = s.voiceState === "thinking" && !s.messages.some((m) => m.pending);
  const lastSaathi = [...s.messages].reverse().find((m) => m.role === "saathi" && !m.pending && !m.error);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const last = s.messages[s.messages.length - 1];
    if (stick.current || last?.role === "user") {
      requestAnimationFrame(() => el.scrollTo({ top: el.scrollHeight, behavior: "smooth" }));
    }
  }, [s.messages, showThinking, s.voiceState]);

  return (
    <div ref={ref} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4" data-vaul-no-drag>
      {s.messages.length === 0 && !isLive(s.voiceState) ? <Welcome /> : (
        <LayoutGroup>
          <div className="flex flex-col gap-3.5">
            <AnimatePresence initial={false}>
              {s.messages.map((m, i) => {
                let prevUser: SaathiMessage | undefined;
                for (let j = i - 1; j >= 0; j--) if (s.messages[j].role === "user") { prevUser = s.messages[j]; break; }
                return (
                  <motion.div key={m.id} layout="position" initial={{ opacity: 0, y: 14, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98 }} transition={spring} style={{ transformOrigin: m.role === "user" ? "100% 100%" : "0% 100%" }}>
                    <Bubble m={m} prevUser={prevUser} isLast={m.id === lastSaathi?.id && i >= s.messages.length - 2} onNavigate={onNavigate} />
                  </motion.div>
                );
              })}
              {s.voiceState === "hearing" && <HearingBubble key="hearing" />}
              {showThinking && <Typing key="thinking" />}
            </AnimatePresence>
          </div>
        </LayoutGroup>
      )}
      <div className="sr-only" aria-live="polite" aria-atomic="true">{lastSaathi?.text}</div>
    </div>
  );
}

// ---------------------------------------------------------------- composer
function Composer({ focusSignal }: { focusSignal?: number }) {
  const t = useT(saathiDict);
  const s = useSaathi();
  const [text, setText] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);
  const live = isLive(s.voiceState);
  React.useEffect(() => { if (focusSignal) inputRef.current?.focus({ preventScroll: true }); }, [focusSignal]);
  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const v = text.trim();
    if (!v) return;
    s.send(v);
    setText("");
  };
  return (
    <form onSubmit={submit} className="shrink-0 border-t border-line bg-surface/90 px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
      <div className="flex items-center gap-2 rounded-[18px] border border-line bg-bg px-1.5 py-1.5 transition-colors focus-within:border-brand/50">
        <motion.button type="button" whileTap={{ scale: 0.94 }} onClick={() => (live ? s.stopVoice() : void s.startVoice())}
          aria-label={live ? t("mic_stop") : t("mic_start")} aria-pressed={live}
          className={cn("relative grid h-10 w-10 shrink-0 place-items-center rounded-[14px] transition-colors",
            live ? "bg-danger/10 text-danger" : s.voiceState === "error" ? "bg-ink/[.05] text-muted" : "bg-brand/10 text-brand-deep hover:bg-brand/15")}>
          {live && <span className="absolute inset-0 animate-ping rounded-[14px] bg-danger/15 [animation-duration:1.8s]" aria-hidden />}
          {live ? <MicOff className="relative h-[18px] w-[18px]" /> : <Mic className="h-[18px] w-[18px]" />}
        </motion.button>
        <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} placeholder={live ? t("placeholder_voice") : t("placeholder")}
          aria-label={t("placeholder")} enterKeyHint="send" autoComplete="off"
          className="h-10 min-w-0 flex-1 bg-transparent px-1 text-[14px] text-ink outline-none placeholder:text-muted" />
        <motion.button type="submit" whileTap={{ scale: 0.94 }} disabled={!text.trim()} aria-label={t("send")}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-[14px] bg-brand-deep text-white transition-opacity disabled:opacity-30">
          <ArrowUp className="h-[18px] w-[18px]" />
        </motion.button>
      </div>
      {!live && s.messages.length > 0 && <p className="mt-1.5 text-center text-[10.5px] text-muted">{t("status_line")}</p>}
    </form>
  );
}

function VoiceErrorStrip() {
  const t = useT(saathiDict);
  const s = useSaathi();
  return (
    <AnimatePresence initial={false}>
      {s.voiceError && (
        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring} className="shrink-0 overflow-hidden">
          <div className="flex items-start gap-2.5 border-b border-warn/25 bg-warn/[.08] px-4 py-2.5" role="alert">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#a86e00]" />
            <div className="min-w-0 flex-1 text-[12px]">
              <p className="font-semibold text-ink">{t("voice_down")}</p>
              <p className="text-ink-2">{s.voiceError} · {t("voice_error_hint")}</p>
            </div>
            <button type="button" onClick={s.dismissVoiceError} aria-label={t("dismiss")} className="grid h-7 w-7 place-items-center rounded-lg text-ink-2 hover:bg-ink/5"><X className="h-3.5 w-3.5" /></button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function SaathiConversation({ variant, onClose, onNavigate, focusSignal, className }: {
  variant: "panel" | "sheet" | "page"; onClose?: () => void; onNavigate?: () => void; /** change it to focus the composer */ focusSignal?: number; className?: string;
}) {
  return (
    <div className={cn("flex h-full min-h-0 flex-col bg-bg", className)}>
      <Header variant={variant} onClose={onClose} />
      <VoiceErrorStrip />
      <MessageList onNavigate={onNavigate} />
      <Composer focusSignal={focusSignal} />
    </div>
  );
}

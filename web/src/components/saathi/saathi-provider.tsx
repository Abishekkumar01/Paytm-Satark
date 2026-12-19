"use client";
// Meera: the conversation state for chat AND full-duplex voice, plus the UiOps executor ("the voice drives the screen").
// Public API (kept from the lead's stub): SaathiProvider, useSaathi() → { isOpen, open({voice}), close(), ask(text) }.
// Added: messages, voiceState, voiceLive, muted, voiceError, send, startVoice, stopVoice, interrupt, mute, reset, answer.
// High-frequency values (mic/speaker level, the live caption) live in a tiny external store read with
// useSaathiLive(), so the whole app does not re-render 25 times a second.
import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { api, ApiError, ensureBases, setApiUser, voiceBase } from "@/lib/api";
import type { BrainReply, Lang, SaathiCard, UiOp } from "@/lib/types";
import { useApp } from "@/components/providers";
import { alarm, chime, pop, sent } from "@/lib/sound";
import { saathiDict } from "./i18n";

// ---------------------------------------------------------------- types
export type VoiceState = "off" | "connecting" | "listening" | "hearing" | "thinking" | "speaking" | "muted" | "error";

export interface SaathiMessage {
  id: string;
  role: "user" | "saathi";
  text: string;
  display?: string;
  cards?: SaathiCard[];
  options?: string[];
  suggestions?: string[];
  via: "chat" | "voice";
  pending?: boolean;
  error?: { message: string; errorId: string };
  /** quick replies / confirm buttons already used */
  answered?: boolean;
  intent?: string;
  at: number;
  /** for an error bubble: what to resend on Retry */
  retryText?: string;
}

export interface SaathiApi {
  isOpen: boolean;
  open: (opts?: { voice?: boolean }) => void;   // open the assistant panel (voice: start full-duplex voice at once)
  close: () => void;
  ask: (text: string) => void;                  // open the panel and send this text as a user turn
  // additions
  messages: SaathiMessage[];
  /** send a turn (voice if live, else chat). `display` = what the user bubble shows (defaults to text). */
  send: (text: string, opts?: { display?: string }) => void;
  /** answer a quick-reply / confirm on message `id` (marks it answered, then sends) */
  answer: (id: string, text: string, display?: string) => void;
  sendText: (text: string) => void;
  voiceState: VoiceState;
  voiceLive: boolean;
  muted: boolean;
  speakerOff: boolean; toggleSpeaker: () => void;
  greetDesk: () => void;
  voiceError: string | null;
  dismissVoiceError: () => void;
  startVoice: () => Promise<void>;
  /** switch the signed-in user (desk switch by tap) and re-bind chat + voice sessions to it */
  bindUser: (userId: string) => Promise<void>;
  stopVoice: () => void;
  interrupt: () => void;
  mute: (on?: boolean) => void;
  reset: () => void;
  /** resend the text behind an error bubble (replaces that bubble) */
  retry: (id: string) => void;
  busy: boolean;
}

// ---------------------------------------------------------------- live store (level + caption)
export interface SaathiLive { level: number; mic: number; out: number; caption: string; say: string; heard: string }
function createLiveStore() {
  let state: SaathiLive = { level: 0, mic: 0, out: 0, caption: "", say: "", heard: "" };
  const subs = new Set<() => void>();
  return {
    get: () => state,
    set: (p: Partial<SaathiLive>) => { state = { ...state, ...p }; subs.forEach((f) => f()); },
    subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
  };
}
type LiveStore = ReturnType<typeof createLiveStore>;
const LiveCtx = React.createContext<LiveStore | null>(null);
const SERVER_LIVE: SaathiLive = { level: 0, mic: 0, out: 0, caption: "", say: "", heard: "" };
// a bare greeting ("hi", "hello Meera", "good morning"), as the voice engine itself treats one
const GREET_ONLY = /^\W*(hi+|hello+|hey+|hey there|hiya|namaste|namaskar|namaskara|good (morning|afternoon|evening))\b[\s,.!?]*(there\s*)?(meera|mira|mera|meira|myra|maira)?[\s,.!?]*$/i;

export function useSaathiLive<T>(pick: (s: SaathiLive) => T): T {
  const store = React.useContext(LiveCtx);
  return React.useSyncExternalStore(
    store ? store.subscribe : () => () => {},
    () => pick(store ? store.get() : SERVER_LIVE),
    () => pick(SERVER_LIVE),
  );
}

// ---------------------------------------------------------------- FDXVoice typing
interface FDXVoiceOptions {
  url: string; workletUrl?: string; voice?: string;
  onState?: (s: VoiceState) => void; onHeard?: (text: string) => void; onCaption?: (piece: string, full: string) => void;
  onReply?: (m: VoiceReply) => void; onLevel?: (mic: number, out: number) => void; onError?: (message: string) => void;
  onReady?: (m: { session?: string; assistant?: string }) => void;
}
interface FDXVoiceInstance {
  state: VoiceState; session?: string;
  start(): Promise<void>; sendText(t: string): void; say(t: string): void; mute(on: boolean): void; speaker(on: boolean): void; stop(): void; close(keepState?: boolean): void;
}
interface VoiceReply {
  say?: string; kind?: string; options?: string[]; ui?: { ops?: UiOp[] } | null;
  data?: Partial<BrainReply["data"]> & { display?: string; options?: string[]; suggestions?: string[] };
}
declare global { interface Window { FDXVoice?: new (o: FDXVoiceOptions) => FDXVoiceInstance } }

let scriptPromise: Promise<void> | null = null;
function loadVoiceScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  if (window.FDXVoice) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "/fdx-voice.js";
    s.async = true;
    s.onload = () => (window.FDXVoice ? resolve() : reject(new Error("FDXVoice missing")));
    s.onerror = () => { scriptPromise = null; s.remove(); reject(new Error("The voice client could not be loaded.")); };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

// ---------------------------------------------------------------- helpers
const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const SESSION_KEY = "sajag.saathi.session";
const MSGS_KEY = "sajag.saathi.messages";
const isPhone = () => typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches;

/** open_sheet → route, exactly as FRONTEND.md "Deep links". */
export function sheetRoute(op: Extract<UiOp, { op: "open_sheet" }>): string {
  const p = (op.params || {}) as Record<string, unknown>;
  const str = (v: unknown) => (v === undefined || v === null || v === "" ? undefined : String(v));
  const qs = (base: string, q: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined) u.set(k, v);
    const s = u.toString();
    return s ? `${base}${base.includes("?") ? "&" : "?"}${s}` : base;
  };
  switch (op.sheet) {
    case "afford": return qs("/app/money?sheet=afford", { amount: str(p.amount), purpose: str(p.purpose) });
    case "scan": return qs("/app/shield", { text: str(p.text) });
    case "goal": return "/app/grow?tab=savings";
    case "credit": return qs("/app/grow?tab=credit", { amount: str(p.amount), tenure: str(p.tenure ?? p.tenure_months) });
    case "policy": return qs("/app/grow?tab=insurance", { product: str(p.product ?? p.product_id), q: str(p.q ?? p.question) });
    case "golden_hour": return "/app/shield/golden-hour";
    case "case": { const id = str(p.id ?? p.case_id); return id ? `/app/cases/${encodeURIComponent(id)}` : "/app/cases"; }
    default: return "/app";
  }
}

/** The brain may name screens by area ("/app/trust", "/app/savings"); map them onto the app's real routes. */
const ROUTE_ALIASES: Record<string, string> = {
  "/app/trust": "/app/shield", "/app/scan": "/app/shield", "/app/golden-hour": "/app/shield/golden-hour",
  "/app/savings": "/app/grow?tab=savings", "/app/credit": "/app/grow?tab=credit", "/app/insurance": "/app/grow?tab=insurance",
  "/app/settings": "/app/me", "/app/profile": "/app/me", "/app/home": "/app",
};
export function canonicalRoute(route: string): string {
  const [p, q] = route.split("?");
  const mapped = ROUTE_ALIASES[p.replace(/\/$/, "")];
  if (!mapped) return route;
  return q ? mapped + (mapped.includes("?") ? "&" : "?") + q : mapped;
}
const TARGET_ALIASES: Record<string, string> = { today: "today-earnings", week: "today-earnings", "rights": "rights-alert", goal: "goal-card", scan: "scan-input", emi: "emi-verdict" };

function highlightTarget(target: string, delay: number) {
  const started = Date.now();
  const tryIt = () => {
    const el = document.querySelector<HTMLElement>(`[data-saathi-target="${CSS.escape(target)}"]`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.remove("saathi-highlight");
      void el.offsetWidth; // restart the animation if it is already highlighted
      el.classList.add("saathi-highlight");
      window.setTimeout(() => el.classList.remove("saathi-highlight"), 3500);
      return;
    }
    if (Date.now() - started < 4000) window.setTimeout(tryIt, 150);
  };
  window.setTimeout(tryIt, delay);
}

// ---------------------------------------------------------------- context
const noop = () => {};
const DEFAULT: SaathiApi = {
  isOpen: false, open: noop, close: noop, ask: noop, messages: [], send: noop, answer: noop, sendText: noop,
  voiceState: "off", voiceLive: false, muted: false, speakerOff: false, toggleSpeaker: noop, greetDesk: noop, voiceError: null, dismissVoiceError: noop,
  startVoice: async () => {}, bindUser: async () => {}, stopVoice: noop, interrupt: noop, mute: noop, reset: noop, retry: noop, busy: false,
};
const Ctx = React.createContext<SaathiApi>(DEFAULT);
export const useSaathi = () => React.useContext(Ctx);

export function SaathiProvider({ children }: { children: React.ReactNode }) {
  const { lang, bump } = useApp();
  const router = useRouter();
  const pathname = usePathname();
  const [isOpen, setOpen] = React.useState(false);
  const [messages, setMessages] = React.useState<SaathiMessage[]>([]);
  const [voiceState, setVoiceState] = React.useState<VoiceState>("off");
  const [muted, setMuted] = React.useState(false);
  const [speakerOff, setSpeakerOff] = React.useState(false);
  const [voiceError, setVoiceError] = React.useState<string | null>(null);
  const [inflight, setInflight] = React.useState(0);
  const liveRef = React.useRef<LiveStore>(null as unknown as LiveStore);
  if (!liveRef.current) liveRef.current = createLiveStore();
  const live = liveRef.current;

  const sessionRef = React.useRef<string>("");
  const voiceRef = React.useRef<FDXVoiceInstance | null>(null);
  const spokenRef = React.useRef<{ text: string; logged: boolean }>({ text: "", logged: true });
  const bridgeSessionRef = React.useRef<string | null>(null);
  const typedEchoRef = React.useRef<{ text: string; at: number }[]>([]);
  const langRef = React.useRef<Lang>(lang);
  langRef.current = lang;
  const pathRef = React.useRef(pathname);
  pathRef.current = pathname;
  const captionTimer = React.useRef<number | null>(null);
  const bumpRef = React.useRef(bump);
  bumpRef.current = bump;

  // session id (per tab) + restore the conversation after a reload
  React.useEffect(() => {
    try {
      let s = sessionStorage.getItem(SESSION_KEY);
      if (!s) { s = uid(); sessionStorage.setItem(SESSION_KEY, s); }
      sessionRef.current = s;
      const raw = sessionStorage.getItem(MSGS_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as SaathiMessage[];
        if (Array.isArray(saved)) setMessages(saved.filter((m) => !m.pending).slice(-60));
      }
    } catch { sessionRef.current = sessionRef.current || uid(); }
    // warm the voice client so a mic tap starts instantly (keeps the click gesture fresh)
    const idle = window.setTimeout(() => { loadVoiceScript().catch(() => undefined); }, 1200);
    return () => window.clearTimeout(idle);
  }, []);
  React.useEffect(() => {
    const h = window.setTimeout(() => {
      try { sessionStorage.setItem(MSGS_KEY, JSON.stringify(messages.filter((m) => !m.pending).slice(-60))); } catch { /* quota */ }
    }, 400);
    return () => window.clearTimeout(h);
  }, [messages]);

  const push = React.useCallback((m: Omit<SaathiMessage, "id" | "at"> & { id?: string }) => {
    const msg: SaathiMessage = { id: m.id || uid(), at: Date.now(), ...m };
    setMessages((xs) => [...xs, msg]);
    return msg.id;
  }, []);
  const patchMsg = React.useCallback((id: string, p: Partial<SaathiMessage>) => {
    setMessages((xs) => xs.map((m) => (m.id === id ? { ...m, ...p } : m)));
  }, []);

  // ------------------------------------------------ UiOps executor (shared by chat and voice)
  const runOps = React.useCallback((ops: UiOp[] | undefined | null, intent?: string): SaathiCard[] => {
    const cards: SaathiCard[] = [];
    let moved = false;
    for (const op of ops || []) {
      try {
        if (op.op === "card" && op.card) cards.push(op.card);
        else if ((op.op === "navigate" || op.op === "open_sheet" || op.op === "highlight") && (pathRef.current || "").startsWith("/desk")) {
          /* the desk shows answers as cards in place; it does not jump to the older screens */
        } else if (op.op === "navigate" && op.route) {
          const route = canonicalRoute(op.route);
          if (route !== pathRef.current) { router.push(route); moved = true; }
        } else if (op.op === "open_sheet") {
          router.push(sheetRoute(op));
          moved = true;
        } else if (op.op === "highlight" && op.target) {
          highlightTarget(TARGET_ALIASES[op.target] || op.target, moved ? 650 : 120);
        } else if (op.op === "role") {
          // Meera switched desks: the server already re-bound this session; follow it on screen
          setApiUser(op.user_id);
          try { localStorage.setItem("satark.user", op.user_id); localStorage.setItem("satark.role", op.role); } catch { /* private mode */ }
          window.dispatchEvent(new CustomEvent("satark:op", { detail: op }));
          const dest = "/desk";
          if (!(pathRef.current || "").startsWith(dest)) { window.setTimeout(() => router.push(dest), 900); moved = true; }
        } else if (op.op === "view" || op.op === "viz" || op.op === "confirm") {
          if (op.op === "viz") window.setTimeout(pop, 180);
          window.dispatchEvent(new CustomEvent("satark:op", { detail: op }));
        } else if (op.op === "toast") {
          const fn = op.tone === "bad" ? toast.error : op.tone === "warn" ? toast.warning : toast.success;
          fn(op.title, { description: op.message || undefined });
          if (op.tone === "bad") alarm(); else chime(op.tone === "warn" ? "warn" : "ok");
          window.dispatchEvent(new CustomEvent("satark:op", { detail: op }));
        }
      } catch (e) {
        api.clientLog({ level: "warn", message: "saathi ui op failed: " + String(e), context: op });
      }
    }
    // sounds: something filed gets a "sent" rise, a fraud report an alarm, a scam verdict a warning
    try {
      if (cards.some((c) => c.type === "golden_hour")) alarm();
      else if (intent === "confirm.yes" && cards.some((c) => c.type === "case")) sent();
      else if (cards.some((c) => c.type === "scan" && (c as { result?: { verdict?: string } }).result?.verdict !== "safe")) chime("warn");
      else if (cards.length) pop();
    } catch { /* audio blocked */ }
    // the voice drives the screen: on phones, step aside so she sees where we went
    if (moved && isPhone()) setOpen(false);
    if ((intent && intent.startsWith("case.")) || intent === "trust.golden_hour" || intent?.startsWith("savings.") || cards.some((c) => c.type === "case" || c.type === "golden_hour")) {
      bumpRef.current();
    }
    return cards;
  }, [router]);

  const replyToMessage = React.useCallback((r: { display?: string; say?: string; options?: string[]; suggestions?: string[]; ops?: UiOp[] | null; intent?: string }, via: "chat" | "voice"): Omit<SaathiMessage, "id" | "at"> => {
    const cards = runOps(r.ops, r.intent);
    return {
      role: "saathi", via, text: r.display || r.say || "", display: r.display, cards: cards.length ? cards : undefined,
      options: r.options?.length ? r.options : undefined, suggestions: r.suggestions?.length ? r.suggestions : undefined, intent: r.intent,
    };
  }, [runOps]);

  // ------------------------------------------------ chat path
  const chat = React.useCallback(async (text: string) => {
    const pendingId = push({ role: "saathi", text: "", via: "chat", pending: true });
    setInflight((n) => n + 1);
    try {
      const reply = await api.chat({ message: text, lang: langRef.current, session_id: sessionRef.current || undefined });
      const m = replyToMessage({
        display: reply.display || reply.data?.display, say: reply.say, options: reply.options, suggestions: reply.data?.suggestions,
        ops: reply.ui?.ops, intent: reply.data?.intent,
      }, "chat");
      patchMsg(pendingId, { ...m, pending: false });
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, "client", String((e as Error)?.message || e), "ERR-WEB-" + Math.random().toString(36).slice(2, 10).toUpperCase());
      if (!(e instanceof ApiError)) api.clientLog({ level: "error", message: "saathi chat: " + err.message, error_id: err.errorId });
      patchMsg(pendingId, { pending: false, text: "", error: { message: err.message, errorId: err.errorId }, retryText: text });
    } finally {
      setInflight((n) => Math.max(0, n - 1));
    }
  }, [push, patchMsg, replyToMessage]);

  const voiceLive = voiceState !== "off" && voiceState !== "error";
  const voiceReady = () => {
    const v = voiceRef.current;
    return !!v && v.state !== "off" && v.state !== "error" && v.state !== "connecting";
  };

  const send = React.useCallback((text: string, opts?: { display?: string }) => {
    const t = text.trim();
    if (!t) return;
    if (voiceReady()) {
      typedEchoRef.current = [...typedEchoRef.current.filter((x) => Date.now() - x.at < 15000), { text: norm(t), at: Date.now() }];
      push({ role: "user", text: opts?.display || t, via: "chat" });
      voiceRef.current!.sendText(t);
    } else {
      push({ role: "user", text: opts?.display || t, via: "chat" });
      void chat(t);
    }
  }, [push, chat]);

  const retry = React.useCallback((id: string) => {
    let text: string | undefined;
    setMessages((xs) => { text = xs.find((m) => m.id === id)?.retryText; return text ? xs.filter((m) => m.id !== id) : xs; });
    window.setTimeout(() => { if (text) void chat(text); }, 0);
  }, [chat]);

  const answer = React.useCallback((id: string, text: string, display?: string) => {
    patchMsg(id, { answered: true });
    send(text, { display });
  }, [patchMsg, send]);

  // ------------------------------------------------ voice path
  const syncVoiceLang = React.useCallback((l: Lang) => {
    const s = bridgeSessionRef.current;
    if (s) api.voiceSession({ bridge_session: s, lang: l }).catch(() => undefined);
  }, []);
  React.useEffect(() => { syncVoiceLang(lang); }, [lang, syncVoiceLang]);

  const voiceFail = React.useCallback((message: string) => {
    const hint = (saathiDict[langRef.current]?.voice_error_hint) || saathiDict.en.voice_error_hint;
    setVoiceError(message);
    toast.error(message, { description: hint, id: "saathi-voice-error" });
    api.clientLog({ level: "warn", message: "saathi voice: " + message, route: pathRef.current || undefined });
  }, []);

  const startVoice = React.useCallback(async () => {
    if (voiceRef.current && voiceRef.current.state !== "off" && voiceRef.current.state !== "error") return;
    setVoiceError(null);
    setVoiceState("connecting");
    try {
      await ensureBases();
      await loadVoiceScript();
    } catch (e) {
      setVoiceState("error");
      voiceFail((e as Error).message || "The voice client could not be loaded.");
      return;
    }
    const Ctor = window.FDXVoice!;
    try { voiceRef.current?.close(); } catch { /* old instance */ }
    const voice = new Ctor({
      url: voiceBase().replace(/^http/, "ws").replace(/\/$/, "") + "/ws/voice",
      workletUrl: "/fdx-worklet.js",
      onState: (s) => {
        if (voiceRef.current !== voice) return;
        setVoiceState(s);
        if (s === "off" || s === "error") { live.set({ level: 0, mic: 0, out: 0, caption: "", say: "" }); bridgeSessionRef.current = null; }
        // a spoken answer that came with no reply message (the engine's own quick greeting): log it as Meera's turn
        if ((s === "listening" || s === "hearing") && spokenRef.current.text && !spokenRef.current.logged) {
          spokenRef.current.logged = true;
          push({ role: "saathi", text: spokenRef.current.text.trim(), via: "voice" } as Omit<SaathiMessage, "id" | "at">);
        }
        if (s === "listening" && live.get().caption) {
          if (captionTimer.current) window.clearTimeout(captionTimer.current);
          captionTimer.current = window.setTimeout(() => live.set({ caption: "", say: "" }), 3200);
        }
      },
      onHeard: (text) => {
        if (voiceRef.current !== voice || !text?.trim()) return;
        const n = norm(text);
        const echo = typedEchoRef.current.findIndex((x) => x.text === n);
        if (echo >= 0) { typedEchoRef.current.splice(echo, 1); return; } // the bridge echoing a typed turn
        if (captionTimer.current) window.clearTimeout(captionTimer.current);
        live.set({ heard: text, caption: "", say: "" });
        spokenRef.current = { text: "", logged: false };
        push({ role: "user", text, via: "voice" });
        // "Hi Meera": the engine answers greetings with one fixed line; instead Meera opens with what this desk can do
        if (GREET_ONLY.test(text.trim())) {
          spokenRef.current = { text: "", logged: true };
          void api.chat({ message: "Hi Meera", lang: langRef.current, session_id: sessionRef.current || undefined }).then((reply) => {
            if (voiceRef.current !== voice || !reply?.say) return;
            push(replyToMessage({ display: reply.display || reply.data?.display, say: reply.say, suggestions: reply.data?.suggestions,
              ops: reply.ui?.ops, intent: reply.data?.intent }, "voice"));
            live.set({ say: reply.say, caption: "" });
            voice.say(reply.say);
          }).catch(() => undefined);
        }
      },
      onCaption: (_piece, full) => {
        if (voiceRef.current !== voice) return;
        if (captionTimer.current) window.clearTimeout(captionTimer.current);
        if (!spokenRef.current.logged) spokenRef.current.text = full;
        live.set({ caption: full });
      },
      onReply: (m) => {
        if (voiceRef.current !== voice) return;
        live.set({ say: m.say || "", caption: "" });
        spokenRef.current = { text: "", logged: true }; // the real reply is logged below
        const msg = replyToMessage({
          display: m.data?.display || m.say, say: m.say, options: m.options?.length ? m.options : m.data?.options,
          suggestions: m.data?.suggestions, ops: m.ui?.ops, intent: m.data?.intent,
        }, "voice");
        push(msg);
      },
      onLevel: (mic, out) => {
        if (voiceRef.current !== voice) return;
        const s = voice.state;
        const level = s === "speaking" ? out : s === "hearing" ? mic : Math.max(mic, out);
        live.set({ level, mic, out });
      },
      onError: (message) => {
        if (voiceRef.current !== voice) return;
        voiceFail(message || "Voice error.");
      },
      onReady: (m) => {
        if (voiceRef.current !== voice) return;
        bridgeSessionRef.current = m.session || voice.session || null;
        if (bridgeSessionRef.current) api.voiceSession({ bridge_session: bridgeSessionRef.current, lang: langRef.current }).catch(() => undefined);
        if (muted) voice.mute(true);
        if (speakerOff) voice.speaker(false);
      },
    });
    voiceRef.current = voice;
    try {
      await voice.start();
    } catch (e) {
      setVoiceState("error");
      voiceFail(String((e as Error)?.message || e));
    }
  }, [live, push, replyToMessage, voiceFail, muted, speakerOff]);

  const stopVoice = React.useCallback(() => {
    const v = voiceRef.current;
    voiceRef.current = null;
    try { v?.close(); } catch { /* closed */ }
    bridgeSessionRef.current = null;
    setVoiceState("off");
    live.set({ level: 0, mic: 0, out: 0, caption: "", say: "" });
  }, [live]);
  const interrupt = React.useCallback(() => {
    try { voiceRef.current?.stop(); } catch { /* nothing */ }
    live.set({ caption: "", say: "" });
  }, [live]);
  const mute = React.useCallback((on?: boolean) => {
    setMuted((m) => {
      const next = on === undefined ? !m : on;
      try { voiceRef.current?.mute(next); } catch { /* nothing */ }
      return next;
    });
  }, []);

  // after a desk has loaded: Meera opens with what this desk can do (spoken when voice is on, shown always)
  const greetDesk = React.useCallback(() => {
    void api.chat({ message: "Hi Meera", lang: langRef.current, session_id: sessionRef.current || undefined }).then((reply) => {
      if (!reply?.say) return;
      push(replyToMessage({ display: reply.display || reply.data?.display, say: reply.say, suggestions: reply.data?.suggestions,
        ops: reply.ui?.ops, intent: reply.data?.intent }, voiceReady() ? "voice" : "chat"));
      live.set({ say: reply.say, caption: "" });
      if (voiceReady()) { spokenRef.current = { text: "", logged: true }; voiceRef.current!.say(reply.say); }
    }).catch(() => undefined);
  }, [push, replyToMessage, live]);

  // Meera's voice on/off: only her audio on this device; she keeps answering (captions) and your mic is untouched
  const toggleSpeaker = React.useCallback(() => {
    setSpeakerOff((off) => {
      const next = !off;
      try { voiceRef.current?.speaker(!next); } catch { /* nothing */ }
      return next;
    });
  }, []);

  React.useEffect(() => () => { try { voiceRef.current?.close(); } catch { /* unmount */ } }, []);

  // ------------------------------------------------ panel
  const open = React.useCallback((opts?: { voice?: boolean }) => {
    setOpen(true);
    if (opts?.voice) void startVoice();
  }, [startVoice]);
  const close = React.useCallback(() => setOpen(false), []);
  const ask = React.useCallback((text: string) => { setOpen(true); send(text); }, [send]);
  const reset = React.useCallback(() => {
    setMessages([]);
    const s = uid();
    sessionRef.current = s;
    try { sessionStorage.setItem(SESSION_KEY, s); sessionStorage.removeItem(MSGS_KEY); } catch { /* nothing */ }
  }, []);

  const bindUser = React.useCallback(async (userId: string) => {
    setApiUser(userId);
    try { localStorage.setItem("satark.user", userId); } catch { /* private mode */ }
    const jobs: Promise<unknown>[] = [];
    if (sessionRef.current) jobs.push(api.voiceSession({ bridge_session: sessionRef.current, lang: langRef.current, user_id: userId }));
    if (bridgeSessionRef.current) jobs.push(api.voiceSession({ bridge_session: bridgeSessionRef.current, lang: langRef.current, user_id: userId }));
    await Promise.allSettled(jobs);
  }, []);

  const value = React.useMemo<SaathiApi>(() => ({
    isOpen, open, close, ask, messages, send, answer, sendText: send, voiceState, voiceLive, muted, speakerOff, toggleSpeaker, greetDesk, voiceError,
    dismissVoiceError: () => setVoiceError(null), startVoice, stopVoice, interrupt, mute, reset, retry, busy: inflight > 0, bindUser,
  }), [isOpen, open, close, ask, messages, send, answer, voiceState, voiceLive, muted, speakerOff, toggleSpeaker, greetDesk, voiceError, startVoice, stopVoice, interrupt, mute, reset, retry, inflight, bindUser]);

  return (
    <LiveCtx.Provider value={live}>
      <Ctx.Provider value={value}>{children}</Ctx.Provider>
    </LiveCtx.Provider>
  );
}

"use client";
// Satark operations desk: a ChatGPT-style shell for every desk in the grievance ladder.
//  - left: desks (role switch), this desk's dashboards, recent questions
//  - centre: the desk's live dashboard, or charts that build while Meera speaks
//  - bottom: one composer; the orb inside it opens a full-screen, full-duplex voice stage
// Switching desks works by tap or by voice ("open the nodal officer's page", "login as risk"...).
import * as React from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, BarChart3, ChevronLeft, LayoutDashboard, Map as MapIcon, MessageSquarePlus, Mic, MicOff, Scale, Store, X } from "lucide-react";
import { api, subscribeEvents, type StaffOverview, type StaffRole } from "@/lib/api";
import type { UiOp } from "@/lib/types";
import { useApp } from "@/components/providers";
import { useSaathi, useSaathiLive } from "@/components/saathi/saathi-provider";
import { VoiceOrb, type OrbState } from "@/components/saathi/voice-orb";
import { VizStage, type VizSpec } from "./viz-stage";
import { DeskBoard } from "./desk-panels";
import { SaathiCardView } from "@/components/saathi/saathi-cards";
import { Portal, chime, goLive, micTick, whoosh, type PortalTarget } from "./portal";
import { LiveStrip, NoticeStack, useLive } from "./live";

type VizOp = Extract<UiOp, { op: "viz" }>;
const DASH: Record<string, { label: string; say: string; icon: typeof LayoutDashboard }[]> = {
  merchant: [{ label: "Today's money", say: "How much did I earn today?", icon: BarChart3 }, { label: "Failed payments", say: "Any failed payments?", icon: Scale },
    { label: "My complaints", say: "What is the status of my complaint?", icon: LayoutDashboard }, { label: "Scam check", say: "Is this message a scam? Your KYC expires today, click the link", icon: MapIcon },
    { label: "Savings goal", say: "How is my savings goal?", icon: BarChart3 }],
  l1: [{ label: "My queue", say: "Read my queue, most urgent first", icon: LayoutDashboard }, { label: "Promise clock", say: "Which tickets will miss the two-day promise today?", icon: Scale }],
  l2: [{ label: "Escalations", say: "Show my escalations", icon: LayoutDashboard }, { label: "Past promise", say: "Show tickets past the promise and how much compensation they are costing", icon: Scale }],
  nodal: [{ label: "RBI clock", say: "How many cases are past day 20 and at risk of going to the RBI Ombudsman?", icon: Scale }, { label: "Open cases", say: "Show my queue", icon: LayoutDashboard }],
  risk: [{ label: "Fraud alerts", say: "Show high-risk alerts", icon: LayoutDashboard }, { label: "Scam trends", say: "Which scam types are rising this week, and where?", icon: BarChart3 }, { label: "Fraud map", say: "Show fraud across Karnataka on the map", icon: MapIcon }],
  field: [{ label: "My beat", say: "Plan today's visits, longest gap first", icon: LayoutDashboard }, { label: "Soundbox health", say: "Which Soundboxes on my beat are offline?", icon: BarChart3 }],
  ops: [{ label: "Karnataka map", say: "Show me fraud and grievances across Bengaluru and the whole of Karnataka", icon: MapIcon }, { label: "Bengaluru vs Mysuru", say: "Compare Bengaluru Urban with Mysuru on complaints, fraud and turnaround", icon: BarChart3 }, { label: "TAT trend", say: "Show the TAT adherence trend", icon: Scale }, { label: "Top reasons", say: "Top complaint reasons", icon: BarChart3 }],
};

function orbState(s: string): OrbState { return (["off", "connecting", "listening", "hearing", "thinking", "speaking", "muted", "error"].includes(s) ? s : "off") as OrbState; }

/** words rise one by one (blur → clear); used for Meera's captions */
function RisingText({ text, className = "" }: { text: string; className?: string }) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <p className={className}>
      {words.map((w, i) => (
        <motion.span key={i + w} className="inline-block" initial={{ opacity: 0, y: 6, filter: "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.4, delay: Math.min(i, 60) * 0.045 }}>
          {w}&nbsp;
        </motion.span>
      ))}
    </p>
  );
}

function Trace({ state, intent }: { state: string; intent?: string }) {
  const steps = ["Listen", "Hear", "Understand", "Act", "Speak"];
  const at = state === "listening" ? 0 : state === "hearing" ? 1 : state === "thinking" ? 2 : state === "speaking" ? 4 : -1;
  return (
    <div className="flex flex-wrap justify-center gap-1.5">
      {steps.map((s, i) => {
        const run = i === at, done = at >= 0 && i < at;
        return (
          <span key={s} className={`flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-all duration-300 ${run ? "border-amber-300 bg-amber-50 text-amber-700" : done ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-white/60 text-slate-400"}`}>
            <span className={`size-1.5 rounded-full ${run ? "animate-pulse bg-amber-500 shadow-[0_0_6px_#f59e0b]" : done ? "bg-emerald-500 shadow-[0_0_6px_#10b981]" : "bg-slate-300"}`} />
            {s}{s === "Understand" && done && intent ? <b className="font-medium opacity-70">· {intent.replace(/[._]/g, " ")}</b> : null}
          </span>
        );
      })}
    </div>
  );
}

function Meters() {
  const mic = useSaathiLive((s) => s.mic);
  const out = useSaathiLive((s) => s.out);
  const bar = (v: number, cls: string, label: string) => (
    <div className="flex flex-col items-center gap-2">
      <div className="relative h-40 w-1.5 overflow-hidden rounded-full bg-slate-200/70">
        <div className={`absolute inset-x-0 bottom-0 rounded-full transition-[height] duration-75 ${cls}`} style={{ height: `${Math.min(100, v * 600)}%` }} />
      </div>
      <span className="text-[10px] font-bold tracking-[0.16em] text-slate-500">{label}</span>
    </div>
  );
  return <div className="pointer-events-none absolute inset-y-0 left-0 right-0 flex items-center justify-between px-2">{bar(mic, "bg-gradient-to-t from-sky-500 to-cyan-300 shadow-[0_0_10px_#22d3ee]", "YOU")}{bar(out, "bg-gradient-to-t from-emerald-600 to-teal-300 shadow-[0_0_10px_#10b981]", "MEERA")}</div>;
}

export function DeskApp() {
  const router = useRouter();
  const { lang, setLang } = useApp();
  const sa = useSaathi();
  const level = useSaathiLive((s) => s.level);
  const caption = useSaathiLive((s) => s.caption);
  const liveSay = useSaathiLive((s) => s.say);
  const heard = useSaathiLive((s) => s.heard);

  const [roles, setRoles] = React.useState<StaffRole[]>([]);
  const [role, setRole] = React.useState<string>("");
  const [ov, setOv] = React.useState<StaffOverview | null>(null);
  const [focus, setFocus] = React.useState<string | null>(null);
  const [viz, setViz] = React.useState<VizOp | null>(null);
  const [confirmQ, setConfirmQ] = React.useState<string | null>(null);
  const [portal, setPortal] = React.useState<PortalTarget | null>(null);
  const [stage, setStage] = React.useState(false);
  const [text, setText] = React.useState("");
  const [cascade, setCascade] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const roleRef = React.useRef(role); roleRef.current = role;
  const live = useLive();
  const [hideCards, setHideCards] = React.useState<string | null>(null);

  const me = roles.find((r) => r.key === role);
  const last = [...sa.messages].reverse().find((m) => m.role === "saathi" && !m.pending);
  const lastText = last ? (last.display || last.text) : "";
  const chips = last?.suggestions?.length ? last.suggestions : me?.asks || [];
  const history = React.useMemo(() => {
    const seen = new Set<string>(); const out: string[] = [];
    for (const m of [...sa.messages].reverse()) if (m.role === "user" && !seen.has(m.text) && m.text.split(" ").length > 2 && !/^(yes|no|ok|okay|haan)\b/i.test(m.text)) { seen.add(m.text); out.push(m.text); if (out.length >= 10) break; }
    return out;
  }, [sa.messages]);

  // load desks, start on the remembered desk (default: the zonal head, the widest view)
  React.useEffect(() => {
    api.staffRoles().then((rs) => {
      setRoles(rs);
      let k = "merchant";
      const want = new URLSearchParams(window.location.search).get("role");
      try { const saved = localStorage.getItem("satark.role"); if (saved && rs.some((r) => r.key === saved)) k = saved; } catch { /* nothing */ }
      if (want && rs.some((r) => r.key === want)) k = want;
      const r = rs.find((x) => x.key === k)!;
      void sa.bindUser(r.user_id).then(() => setRole(k));
    }).catch((e) => setErr(String(e?.message || e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = React.useCallback(() => {
    if (!roleRef.current) return;
    (roleRef.current === "merchant" ? api.staffMe() : api.staffOverview(roleRef.current)).then((o) => { setOv(o); setErr(null); }).catch((e) => setErr(String(e?.message || e)));
  }, []);
  React.useEffect(() => { if (role) { setOv(null); load(); } }, [role, load]);
  // deep link for sharing and tests: /desk?role=risk&q=Show%20high-risk%20alerts
  const askedRef = React.useRef(false);
  React.useEffect(() => {
    if (!role || askedRef.current) return;
    const q = new URLSearchParams(window.location.search).get("q");
    askedRef.current = true;
    if (q) window.setTimeout(() => sa.send(q), 400);
  }, [role, sa]);
  React.useEffect(() => {
    if (!me) return;
    return subscribeEvents(me.user_id, (e) => {
      if (e.type === "feed") {
        const p = e.payload as { text: string; tone?: string; case_id?: string };
        // a merchant only ever hears about her own complaints; staff desks see everything
        if (roleRef.current !== "merchant" || (me.person && p.text.includes(me.person))) live.push(p);
        if (roleRef.current === "merchant") load();
        return;
      }
      if (e.type !== "pong") load();
    });
  }, [me, load, live.push]);

  const goRole = React.useCallback((k: string, byVoice = false) => {
    const r = roles.find((x) => x.key === k);
    if (!r) return;
    if (k === roleRef.current) return;
    const from = roles.find((x) => x.key === roleRef.current)?.person.split(" ")[0];
    setPortal({ person: r.person, title: r.title, level: r.level, color: r.color, initials: r.initials, from });
    whoosh();
    setViz(null); setConfirmQ(null); setFocus(null);
    try { localStorage.setItem("satark.role", k); } catch { /* nothing */ }
    const done = byVoice ? Promise.resolve() : sa.bindUser(r.user_id);
    window.setTimeout(() => { void done.then(() => setRole(k)); }, 700);
    window.setTimeout(() => setPortal(null), 1500);
    if (!byVoice) window.setTimeout(() => sa.send(`Hello Meera`), 1600);
  }, [roles, sa, router]);

  // ops from Meera (chat or voice)
  React.useEffect(() => {
    const on = (ev: Event) => {
      const op = (ev as CustomEvent<UiOp>).detail;
      if (op.op === "role") goRole(op.role, true);
      else if (op.op === "viz") { setViz(op); }
      else if (op.op === "view") {
        if (op.id) setFocus(op.id);
        if (op.view === "case" || op.view === "queue" || op.view === "alerts" || op.view === "beat" || op.view === "ladder") setViz(null);
        load();
      } else if (op.op === "confirm") { setConfirmQ(op.clear ? null : op.question || null); if (!op.clear) chime("warn"); }
      else if (op.op === "toast") { chime("ok"); load(); }
    };
    window.addEventListener("satark:op", on);
    return () => window.removeEventListener("satark:op", on);
  }, [goRole, load]);

  // chat replies have no audio: reveal the words like speech so charts build in step
  React.useEffect(() => {
    if (!lastText || sa.voiceLive) { setCascade(""); return; }
    const words = lastText.split(/\s+/);
    let i = 0;
    setCascade("");
    const id = window.setInterval(() => { i += 1; setCascade(words.slice(0, i).join(" ")); if (i >= words.length) window.clearInterval(id); }, 230);
    return () => window.clearInterval(id);
  }, [lastText, sa.voiceLive]);

  const spoken = sa.voiceLive ? (caption || liveSay || "") : cascade;
  const vizDone = sa.voiceLive ? sa.voiceState === "listening" && !caption : cascade.length >= lastText.length;
  const ask = React.useCallback((q: string) => { if (q.trim()) sa.send(q); }, [sa]);
  const submit = () => { ask(text); setText(""); };
  const wasLive = React.useRef(false);
  React.useEffect(() => {
    if (sa.voiceLive && !wasLive.current) goLive();
    if (!sa.voiceLive && wasLive.current) micTick(false);
    wasLive.current = sa.voiceLive;
  }, [sa.voiceLive]);
  const openStage = () => { setStage(true); if (!sa.voiceLive) void sa.startVoice(); };
  const os = orbState(sa.voiceState);

  // keyboard: Esc closes the stage / chart
  React.useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { if (stage) setStage(false); else setViz(null); } };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [stage]);

  return (
    <div className="flex h-dvh overflow-hidden text-slate-900">
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-0 transition-[background,opacity] duration-700"
        style={{ opacity: sa.voiceLive ? 0.55 + Math.min(0.45, level * 3) : 0.35,
          background: `radial-gradient(60% 50% at 58% 46%, ${os === "speaking" ? "rgba(16,185,129,.28)" : os === "thinking" ? "rgba(234,106,34,.22)" : os === "hearing" ? "rgba(34,211,238,.3)" : "rgba(20,184,166,.16)"}, transparent 70%)` }} />
      {/* ---------------- sidebar ---------------- */}
      <aside className="relative hidden w-[272px] shrink-0 flex-col gap-3 p-3 lg:flex">
        <div className="flex items-center gap-2.5 px-2 pt-1">
          <span className="grid size-9 place-items-center rounded-full bg-[conic-gradient(from_0deg,#10b981,#0ea5e9,#14b8a6,#10b981)] p-[2px]"><span className="grid size-full place-items-center rounded-full bg-white text-[13px] font-extrabold text-emerald-700">S</span></span>
          <div><div className="text-[15px] font-extrabold leading-tight">Paytm Satark</div><div className="text-[11px] text-slate-500">{role === "merchant" ? "Aware. Assured. Always." : "Operations · Karnataka"}</div></div>
        </div>
        <button onClick={() => { sa.reset(); setViz(null); }} className="flex items-center gap-2 rounded-xl border border-white/70 bg-white/70 px-3 py-2 text-[13px] font-semibold shadow-sm hover:bg-white">
          <MessageSquarePlus className="size-4 text-emerald-600" /> New conversation
        </button>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
          <div>
            <div className="px-2 pb-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-slate-400">Desks</div>
            {roles.map((r) => (
              <button key={r.key} onClick={() => goRole(r.key)}
                className={`group flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition ${r.key === role ? "bg-white shadow-sm ring-1 ring-emerald-200" : "hover:bg-white/60"}`}>
                <span className="grid size-8 shrink-0 place-items-center rounded-full text-[11px] font-bold text-slate-900" style={{ background: `radial-gradient(circle at 35% 30%, #fff, ${r.color})` }}>
                  {r.key === "merchant" ? <Store className="size-3.5" /> : r.initials}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">{r.person}</span>
                  <span className="block truncate text-[11px] text-slate-500">{r.title}</span>
                </span>
                <span className="rounded-md bg-slate-100 px-1.5 text-[10px] font-bold text-slate-600">{r.level}</span>
                {r.key === role && <span className="size-2 rounded-full bg-emerald-500 shadow-[0_0_8px_#10b981]" />}
              </button>
            ))}
          </div>
          {role && DASH[role] && (
            <div>
              <div className="px-2 pb-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-slate-400">Dashboards</div>
              <button onClick={() => { setViz(null); load(); }} className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-[13px] hover:bg-white/60"><LayoutDashboard className="size-4 text-slate-500" />Overview</button>
              {DASH[role].map((d) => (
                <button key={d.label} onClick={() => ask(d.say)} className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-[13px] hover:bg-white/60"><d.icon className="size-4 text-slate-500" />{d.label}</button>
              ))}
            </div>
          )}
          {!!history.length && (
            <div>
              <div className="px-2 pb-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-slate-400">Recent</div>
              {history.map((h) => (
                <button key={h} onClick={() => ask(h)} className="block w-full truncate rounded-xl px-2 py-1.5 text-left text-[12.5px] text-slate-600 hover:bg-white/60">{h}</button>
              ))}
            </div>
          )}
        </div>
        {me && (
          <div className="flex items-center gap-2.5 rounded-2xl border border-white/70 bg-white/70 p-2.5 shadow-sm">
            <span className="grid size-9 place-items-center rounded-full text-[12px] font-bold" style={{ background: `radial-gradient(circle at 35% 30%, #fff, ${me.color})` }}>{me.initials}</span>
            <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-semibold">{me.person}</div><div className="truncate text-[11px] text-slate-500">{me.scope}</div></div>
          </div>
        )}
      </aside>

      {/* ---------------- main ---------------- */}
      <main className="relative flex min-w-0 flex-1 flex-col p-3 pl-0 max-lg:pl-3">
        <header className="flex items-center gap-3 px-2 pb-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-700"><span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />Live · {me?.level || ""}</div>
            <h1 className="truncate text-[20px] font-extrabold tracking-tight">{me ? `${me.person} · ${me.title}` : "Loading desks…"}</h1>
          </div>
          <div className="flex rounded-full border border-white/70 bg-white/70 p-0.5 text-[12px] font-semibold shadow-sm">
            {(["en", "kn"] as const).map((l) => (
              <button key={l} onClick={() => setLang(l)} className={`rounded-full px-3 py-1 ${lang === l ? "bg-slate-900 text-white" : "text-slate-600"}`}>{l === "en" ? "EN" : "ಕನ್ನಡ"}</button>
            ))}
          </div>
          <select value={role} onChange={(e) => goRole(e.target.value)} className="rounded-full border border-white/70 bg-white/80 px-3 py-1.5 text-[12px] font-semibold lg:hidden">
            {roles.map((r) => <option key={r.key} value={r.key}>{r.person} · {r.level}</option>)}
          </select>
        </header>

        {/* Meera's latest line, word by word */}
        <AnimatePresence mode="wait">
          {lastText && (
            <motion.div key={last?.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mx-2 mb-2 flex items-start gap-3 rounded-2xl border border-white/70 bg-white/70 px-4 py-2.5 shadow-sm">
              <VoiceOrb state={os === "off" ? "speaking" : os} level={level} size={34} />
              <div className="min-w-0 flex-1">
                {heard && sa.voiceLive && <div className="truncate text-[12px] text-slate-500">you · {heard}</div>}
                <RisingText text={sa.voiceLive ? (caption || lastText) : lastText} className="text-[14.5px] font-medium leading-relaxed text-slate-800" />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="relative min-h-0 flex-1 px-2">
          {err && <div className="rounded-2xl bg-rose-50 p-4 text-sm text-rose-700">Could not load this desk: {err}</div>}
          <AnimatePresence mode="wait">
            {viz ? (
              <motion.div key="viz" className="absolute inset-0 px-2" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, y: 30, scale: 0.98 }}>
                <VizStage spec={viz as unknown as VizSpec} spoken={spoken} done={vizDone} onClose={() => setViz(null)} onAsk={ask} className="h-full" />
              </motion.div>
            ) : last?.cards?.length && hideCards !== last.id ? (
              <motion.div key={"cards-" + last.id} className="absolute inset-0 overflow-y-auto px-2 pb-4" initial={{ opacity: 0, y: 30, scale: 0.98, filter: "blur(8px)" }} animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }} exit={{ opacity: 0, y: 20 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}>
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Meera found this</span>
                  <button onClick={() => setHideCards(last.id)} className="rounded-full bg-white/80 px-3 py-1.5 text-[12.5px] font-semibold text-slate-700 shadow-sm hover:bg-white">Back to my board</button>
                </div>
                <div className="mx-auto grid w-full max-w-[760px] gap-4">
                  {last.cards.map((c, i) => (
                    <motion.div key={i} initial={{ opacity: 0, y: 24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 0.12 + i * 0.12, type: "spring", stiffness: 220, damping: 22 }}
                      className="rounded-[22px] border border-white/80 bg-white/90 p-1 shadow-[0_18px_44px_rgba(30,45,80,.10)]">
                      <SaathiCardView card={c} onAnswer={(t) => ask(t)} onNavigate={() => undefined} />
                    </motion.div>
                  ))}
                </div>
              </motion.div>
            ) : ov && role ? (
              <motion.div key={"board-" + role} className="absolute inset-0 px-2" initial={{ opacity: 0, y: 34, scale: 0.97, filter: "blur(10px)" }} animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }} exit={{ opacity: 0 }} transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}>
                <DeskBoard ov={ov} role={role} focus={focus} setFocus={setFocus} onAsk={ask} />
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>

        {/* chips + composer */}
        <div className="mx-auto mt-2 w-full max-w-[860px] px-2">
          <div className="mb-2 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(90deg,#000_92%,transparent)]">
            {chips.slice(0, 5).map((c) => (
              <button key={c} onClick={() => ask(c)} className="shrink-0 rounded-full border border-white/80 bg-white/80 px-3 py-1.5 text-[12.5px] font-medium text-slate-700 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-300">{c}</button>
            ))}
          </div>
          <div className="flex items-end gap-2 rounded-[28px] border border-white/80 bg-white/90 p-2 shadow-[0_14px_40px_rgba(30,45,80,.14)]">
            <button onClick={openStage} title="Talk to Meera (full duplex)" className="relative grid size-12 shrink-0 place-items-center rounded-full bg-slate-900/5 transition hover:scale-105">
              <VoiceOrb state={sa.voiceLive ? os : "listening"} level={sa.voiceLive ? level : 0.08} size={46} />
              {sa.voiceLive && <span className="absolute -right-0.5 -top-0.5 size-3 rounded-full border-2 border-white bg-emerald-500" />}
            </button>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }}
              placeholder={lang === "kn" ? "ಮೀರಾಗೆ ಕೇಳಿ… ಅಥವಾ ಓರ್ಬ್ ಒತ್ತಿ ಮಾತನಾಡಿ" : `Ask Meera anything${me ? `, ${me.person.split(" ")[0]}` : ""}… or tap the orb and just talk`}
              className="max-h-32 min-h-[44px] flex-1 resize-none bg-transparent px-2 py-2.5 text-[15px] outline-none placeholder:text-slate-400" />
            <button onClick={submit} disabled={!text.trim() || sa.busy} className="grid size-11 shrink-0 place-items-center rounded-full bg-slate-900 text-white transition disabled:opacity-30"><ArrowUp className="size-5" /></button>
          </div>
          <div className="mt-1.5 flex justify-center"><Trace state={sa.voiceState} intent={last?.intent} /></div>
        </div>
        {role !== "merchant" && <LiveStrip items={live.feed} onPick={(f) => f.case_id && ask(`Open ${f.case_id}`)} />}

        {/* read-back bar: nothing changes without a yes */}
        <AnimatePresence>
          {confirmQ && (
            <motion.div initial={{ y: 24, opacity: 0, scale: 0.96 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 24, opacity: 0 }}
              className="fixed bottom-28 left-1/2 z-[60] flex w-[min(760px,92vw)] -translate-x-1/2 items-center gap-3 overflow-hidden rounded-2xl border border-amber-300 bg-white/95 p-3 shadow-[0_0_40px_rgba(234,106,34,.25)]">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-amber-500 font-bold text-white">!</span>
              <p className="flex-1 text-[14px] text-slate-800">{confirmQ}</p>
              <button onClick={() => ask("yes")} className="rounded-full bg-amber-500 px-4 py-1.5 text-[13px] font-bold text-white">Yes, do it</button>
              <button onClick={() => ask("no")} className="rounded-full px-3 py-1.5 text-[13px] font-semibold text-slate-700 ring-1 ring-slate-200">No</button>
              <motion.span className="absolute bottom-0 left-0 h-[2px] bg-amber-500" initial={{ width: "100%" }} animate={{ width: 0 }} transition={{ duration: 120, ease: "linear" }} />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* ---------------- full-screen voice stage ---------------- */}
      <AnimatePresence>
        {stage && (
          <motion.div className="fixed inset-0 z-[70] flex flex-col bg-[radial-gradient(circle_at_50%_40%,#e6f7f1,#dbe8f1_55%,#cfdde8)]"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="flex items-center justify-between p-4">
              <button onClick={() => setStage(false)} className="flex items-center gap-1 rounded-full bg-white/80 px-3 py-1.5 text-[13px] font-semibold shadow-sm"><ChevronLeft className="size-4" />Back to desk</button>
              <span className={`flex items-center gap-2 rounded-full px-3 py-1 text-[12px] font-bold ${sa.voiceLive ? "bg-emerald-100 text-emerald-800 shadow-[0_0_24px_rgba(16,185,129,.35)]" : "bg-amber-100 text-amber-800"}`}>
                <span className={`size-2 rounded-full ${sa.voiceLive ? "bg-emerald-500" : "animate-pulse bg-amber-500"}`} />{sa.voiceLive ? "Live · full duplex" : sa.voiceState === "error" ? "Voice offline · tap the orb to retry" : sa.voiceState === "off" ? "Tap the orb to talk" : "Connecting…"}
              </span>
              <div className="flex gap-2">
                <button onClick={() => sa.mute()} className="grid size-9 place-items-center rounded-full bg-white/80 shadow-sm" title={sa.muted ? "Unmute" : "Mute"}>{sa.muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}</button>
                <button onClick={() => { sa.stopVoice(); setStage(false); }} className="grid size-9 place-items-center rounded-full bg-white/80 shadow-sm" title="End voice"><X className="size-4" /></button>
              </div>
            </div>
            <div className="relative flex min-h-0 flex-1 flex-col items-center px-4">
              {viz ? (
                <>
                  <motion.div layoutId="stage-orb" className="absolute right-6 top-0 z-10"><VoiceOrb state={os} level={level} size={120} /></motion.div>
                  <div className="mb-2 mt-1 max-w-[760px] text-center"><RisingText text={caption || lastText} className="text-[16px] font-medium text-slate-800" /></div>
                  <div className="min-h-0 w-full flex-1"><VizStage spec={viz as unknown as VizSpec} spoken={spoken} done={vizDone} onClose={() => setViz(null)} onAsk={ask} className="h-full" /></div>
                </>
              ) : (
                <>
                  <motion.div layoutId="stage-orb" className="relative mt-2 cursor-pointer" style={{ width: "min(54vh,520px)", height: "min(54vh,520px)" }}
                    onClick={() => { if (!sa.voiceLive) void sa.startVoice(); }}>
                    <VoiceOrb state={os} level={level} size={520} className="!h-full !w-full" />
                    {sa.voiceLive && <Meters />}
                  </motion.div>
                  <span className="-mt-2 rounded-full bg-white/80 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-700 shadow-sm">{os === "speaking" ? "Speaking · Meera" : os === "thinking" ? "Thinking…" : os === "hearing" ? "Hearing you" : os === "listening" ? "Listening…" : os === "muted" ? "Muted" : os === "connecting" ? "Connecting…" : "Tap the orb to talk"}</span>
                  {heard && <div className="mt-3 text-[13px] text-slate-500">you · {heard}</div>}
                  <div className="mt-1 min-h-[84px] max-w-[760px] text-center">
                    <RisingText key={(caption || lastText).slice(0, 24)} text={caption || lastText || "Say hello. You can interrupt me any time."} className="text-[clamp(16px,2.3vh,22px)] font-medium leading-relaxed text-slate-800" />
                  </div>
                </>
              )}
            </div>
            <div className="mx-auto mb-5 w-full max-w-[900px] px-4">
              <div className="mb-2 flex flex-wrap justify-center gap-2">
                {chips.slice(0, 4).map((c) => <button key={c} onClick={() => ask(c)} className="rounded-full bg-white/85 px-3 py-1.5 text-[12.5px] font-medium text-slate-700 shadow-sm hover:-translate-y-0.5">{c}</button>)}
              </div>
              <Trace state={sa.voiceState} intent={last?.intent} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <NoticeStack notes={live.notes} onClose={live.close} onOpen={(n) => { live.close(n.id); if (n.case_id) ask(`Open ${n.case_id}`); }} />
      <Portal target={portal} />
    </div>
  );
}

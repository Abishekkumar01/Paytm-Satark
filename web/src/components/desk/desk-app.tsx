"use client";
// Satark operations desk: a ChatGPT-style shell for every desk in the grievance ladder.
//  - left: desks (role switch), this desk's dashboards, recent questions
//  - centre: the desk's live dashboard, or charts that build while Meera speaks
//  - bottom: one composer; the orb inside it opens a full-screen, full-duplex voice stage
// Switching desks works by tap or by voice ("open the nodal officer's page", "login as risk"...).
import * as React from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, BarChart3, BookOpen, ChevronLeft, Copy, ScanLine, LayoutDashboard, Map as MapIcon, MessageSquarePlus, Mic, MicOff, Scale, Store, X } from "lucide-react";
import { api, subscribeEvents, type StaffOverview, type StaffRole } from "@/lib/api";
import type { UiOp } from "@/lib/types";
import { useApp } from "@/components/providers";
import { useSaathi, useSaathiLive } from "@/components/saathi/saathi-provider";
import { VoiceOrb, type OrbState } from "@/components/saathi/voice-orb";
import { VizStage, type VizSpec } from "./viz-stage";
import { VoiceStage } from "./voice-stage";
import { DeskBoard } from "./desk-panels";
import { SaathiCardView } from "@/components/saathi/saathi-cards";
import { Portal, chime, goLive, micTick, whoosh, type PortalTarget } from "./portal";
import { RoleMark } from "@/components/ui/role-mark";
import { LiveStrip, NoticeStack, useLive } from "./live";
import { GuidePanel, GuideSheet, merchantGuideFor } from "./guide";
import { ScreenCheckSheet, UploadShotButton } from "./screen-check";
import { SatarkLockup, SatarkOutline } from "@/components/brand/logo";

type VizOp = Extract<UiOp, { op: "viz" }>;
const DASH: Record<string, { label: string; say: string; icon: typeof LayoutDashboard; open?: "screen" | "scrutiny" }[]> = {
  merchant: [{ label: "Today's money", say: "How much did I earn today?", icon: BarChart3 }, { label: "Failed payments", say: "Any failed payments?", icon: Scale },
    { label: "Paid twice?", say: "Did I pay anyone twice by mistake?", icon: Copy },
    { label: "Scam X-Ray", say: "A payment looks suspicious, can you check the screenshot?", icon: ScanLine, open: "screen" },
    { label: "My complaints", say: "What is the status of my complaint?", icon: LayoutDashboard }, { label: "Scam check", say: "Is this message a scam? Your KYC expires today, click the link", icon: MapIcon },
    { label: "Savings goal", say: "How is my savings goal?", icon: BarChart3 }],
  l1: [{ label: "My queue", say: "Read my queue, most urgent first", icon: LayoutDashboard }, { label: "Promise clock", say: "Which tickets will miss the two-day promise today?", icon: Scale }],
  l2: [{ label: "Escalations", say: "Show my escalations", icon: LayoutDashboard }, { label: "Past promise", say: "Show tickets past the promise and how much compensation they are costing", icon: Scale }],
  nodal: [{ label: "RBI clock", say: "How many cases are past day 20 and at risk of going to the RBI Ombudsman?", icon: Scale }, { label: "Open cases", say: "Show my queue", icon: LayoutDashboard }],
  risk: [{ label: "Fraud alerts", say: "Show high-risk alerts", icon: LayoutDashboard }, { label: "Screenshot scrutiny", say: "", icon: ScanLine, open: "scrutiny" }, { label: "Scam trends", say: "Which scam types are rising this week, and where?", icon: BarChart3 }, { label: "Fraud map", say: "Show fraud across Karnataka on the map", icon: MapIcon }],
  field: [{ label: "My beat", say: "Plan today's visits, longest gap first", icon: LayoutDashboard }, { label: "Soundbox health", say: "Which Soundboxes on my beat are offline?", icon: BarChart3 }],
  ops: [{ label: "Karnataka map", say: "Show me fraud and grievances across Bengaluru and the whole of Karnataka", icon: MapIcon }, { label: "Bengaluru vs Mysuru", say: "Compare Bengaluru Urban with Mysuru on complaints, fraud and turnaround", icon: BarChart3 }, { label: "TAT trend", say: "Show the TAT adherence trend", icon: Scale }, { label: "Auto-escalations", say: "How many cases have been auto-escalated?", icon: BarChart3 }, { label: "Top reasons", say: "Top complaint reasons", icon: BarChart3 }],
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
          <span key={s} className={`flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-all duration-300 ${run ? "border-sky-300 bg-sky-50 text-[#0A5BB0]" : done ? "border-[#002E6E]/20 bg-white text-[#002E6E]" : "border-slate-200 bg-white/60 text-slate-400"}`}>
            <span className={`size-1.5 rounded-full ${run ? "animate-pulse bg-[#00BAF2] shadow-[0_0_6px_rgba(0,186,242,.7)]" : done ? "bg-[#002E6E]" : "bg-slate-300"}`} />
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
  const greetAfterLoad = React.useRef(false);
  const [stage, setStage] = React.useState(false);
  const [text, setText] = React.useState("");
  const [cascade, setCascade] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const roleRef = React.useRef(role); roleRef.current = role;
  const live = useLive();
  const [hideCards, setHideCards] = React.useState<string | null>(null);
  const [guideOpen, setGuideOpen] = React.useState(false);
  const [shotOpen, setShotOpen] = React.useState(false);

  const me = roles.find((r) => r.key === role);
  const last = [...sa.messages].reverse().find((m) => m.role === "saathi" && !m.pending);
  const lastText = last ? (last.display || last.text) : "";
  // "take me back to the main screen" closes any chart on every desk (the merchant brain has no chart intent)
  const lastUser = [...sa.messages].reverse().find((m) => m.role === "user");
  React.useEffect(() => {
    if (lastUser && /\b(main (screen|page|dashboard|view)|home( screen| page)?|go back|take me back|back to (the )?(dashboard|main|home|desk|login|start)|close (the |this )?(chart|map|graph))\b/i.test(lastUser.text)) setViz(null);
  }, [lastUser?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const chips = (last?.suggestions?.length ? last.suggestions : me?.asks || []).filter((c) => !/[\u0C80-\u0CFF]/.test(c)); // English only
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
  React.useEffect(() => { if (lang !== "en") setLang("en"); }, [role, lang, setLang]); // English only: no language switch on the desks
  // the board speaks the chosen language: reload it when the language changes (after the reply has set it)
  React.useEffect(() => { const id = window.setTimeout(load, 1200); return () => window.clearTimeout(id); }, [lang, load]);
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
      if (e.type === "case.created" && roleRef.current === "merchant") {
        const p = e.payload as { id?: string; title?: string; owner?: { name: string; title: string } };
        if (p.id) {
          chime("ok");
          toast.success(`Complaint ${p.id} raised`, {
            duration: 9000,
            description: `${p.title ? p.title + ". " : ""}${p.owner ? `Looked after by ${p.owner.name}, ${p.owner.title}. ` : ""}Ask Meera: “What is the status of ${p.id}?”`,
          });
        }
      }
      if (e.type !== "pong") load();
    });
  }, [me, load, live.push]);

  const goRole = React.useCallback((k: string, byVoice = false) => {
    const r = roles.find((x) => x.key === k);
    if (!r) return;
    if (k === roleRef.current) return;
    const fr = roles.find((x) => x.key === roleRef.current);
    setPortal({ person: r.key === "merchant" ? "Merchant" : r.title.split(",")[0], title: r.key === "merchant" ? "Rekha Tiffin Centre" : r.title, level: r.level, color: r.color, initials: r.key === "merchant" ? "RS" : r.initials, roleKey: r.key, fromKey: fr?.key, from: fr ? (fr.key === "merchant" ? "Merchant" : fr.title.split(",")[0]) : undefined, fromInitials: fr ? (fr.key === "merchant" ? "RS" : fr.initials) : undefined, fromColor: fr?.color });
    whoosh();
    setViz(null); setConfirmQ(null); setFocus(null);
    try { localStorage.setItem("satark.role", k); } catch { /* nothing */ }
    const done = sa.bindUser(r.user_id);
    greetAfterLoad.current = true; // Meera greets once the new desk is on screen, not during the switch
    window.setTimeout(() => { void done.then(() => setRole(k)); }, 450);
    window.setTimeout(() => setPortal(null), 1000);
    const label = r.key === "merchant" ? "Merchant" : r.title.split(",")[0];
    window.setTimeout(() => toast.success(`Switched to ${label}`, { description: byVoice ? "Switched by voice. Meera is telling you what this desk can do." : "Meera will tell you what this desk can do." }), 900);

  }, [roles, sa, router]);

  // the switch is finished (portal gone) and the new desk's numbers have loaded: now Meera greets
  // (the timer is not cancelled by a re-render: that used to drop the greeting now and then)
  const saRef = React.useRef(sa); saRef.current = sa;
  React.useEffect(() => {
    if (!greetAfterLoad.current || !ov || portal) return;
    greetAfterLoad.current = false;
    window.setTimeout(() => saRef.current.greetDesk(), 200);
  }, [ov, portal]);

  // ops from Meera (chat or voice)
  React.useEffect(() => {
    const on = (ev: Event) => {
      const op = (ev as CustomEvent<UiOp>).detail;
      if (op.op === "role") goRole(op.role, true);
      else if (op.op === "viz") { setViz(op); }
      else if (op.op === "view") {
        if (op.id) setFocus(op.id);
        if (op.view === "home" || op.view === "case" || op.view === "queue" || op.view === "alerts" || op.view === "beat" || op.view === "ladder") setViz(null);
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
    const id = window.setInterval(() => { i += 1; setCascade(words.slice(0, i).join(" ")); if (i >= words.length) window.clearInterval(id); }, 80);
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
  // the stage reads a typed reply out word by word, so the orb thinks and speaks for chat turns too
  const revealing = !sa.voiceLive && !!lastText && cascade.length < lastText.length;
  const stageState: OrbState = !sa.voiceLive && sa.busy ? "thinking" : revealing ? "speaking" : os;
  const meeraText = sa.voiceLive ? (caption || liveSay || lastText) : lastText;
  const upto = sa.voiceLive ? meeraText.split(/\s+/).filter(Boolean).length : cascade.split(/\s+/).filter(Boolean).length;

  // follow-ups on the stage: Meera's own suggestions first, then this desk's questions, then its dashboards
  const stageChips = React.useMemo(() => {
    const seen = new Set<string>(), out: string[] = [];
    for (const c of [...chips, ...(ov?.asks || []), ...(lang === "kn" ? [] : (DASH[role] || []).map((d) => d.say))]) { const k = c.trim().toLowerCase(); if (c && !/[\u0C80-\u0CFF]/.test(c) && !seen.has(k)) { seen.add(k); out.push(c); } }
    return out.slice(0, 8);
  }, [chips, ov, role, lang]);

  // keyboard: Esc closes the stage / chart
  React.useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") { if (stage) setStage(false); else setViz(null); }
      const typing = (e.target as HTMLElement)?.tagName === "INPUT" || (e.target as HTMLElement)?.tagName === "TEXTAREA";
      if (stage && !typing && (e.key === "m" || e.key === "M")) sa.mute();
      if (stage && !typing && (e.key === "s" || e.key === "S")) sa.interrupt();
      if (stage && !typing && (e.key === "v" || e.key === "V")) sa.toggleSpeaker();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [stage, sa]);

  return (
    <div className="flex h-dvh overflow-hidden text-slate-900">
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-0 transition-[background,opacity] duration-700"
        style={{ opacity: sa.voiceLive ? 0.55 + Math.min(0.45, level * 3) : 0.35,
          background: `radial-gradient(60% 50% at 58% 46%, ${os === "speaking" ? "rgba(16,185,129,.28)" : os === "thinking" ? "rgba(234,106,34,.22)" : os === "hearing" ? "rgba(34,211,238,.3)" : "rgba(20,184,166,.16)"}, transparent 70%)` }} />
      {/* ---------------- sidebar ---------------- */}
      <aside className="relative hidden w-[272px] shrink-0 flex-col gap-3 p-3 lg:flex">
        <div className="flex items-center gap-2.5 px-2 pt-1">
          <SatarkLockup tagline={role === "merchant" ? "Aware. Assured. Always." : "Operations · Karnataka"} />
        </div>
        <button onClick={() => { sa.reset(); setViz(null); setFocus(null); setConfirmQ(null); setHideCards(null); load(); toast.success("New conversation", { description: "Meera has cleared the chat. Your desk is as it was." }); }} className="flex items-center gap-2 rounded-xl border border-white/70 bg-white/70 px-3 py-2 text-[13px] font-semibold shadow-sm hover:bg-white">
          <MessageSquarePlus className="size-4 text-[#00BAF2]" /> New conversation
        </button>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
          <div>
            <div className="px-2 pb-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-slate-400">Desks</div>
            {roles.map((r) => (
              <button key={r.key} onClick={() => goRole(r.key)}
                className={`group flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition ${r.key === role ? "bg-white shadow-[0_8px_22px_-14px_rgba(0,46,110,.45)] ring-1 ring-sky-200" : "hover:bg-white/60"}`}>
                <RoleMark role={r.key} size={32} active={r.key === role} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">{r.key === "merchant" ? "Merchant" : r.title.split(",")[0]}</span>
                  <span className="block truncate text-[11px] text-slate-500">{r.key === "merchant" ? "Rekha Tiffin Centre" : r.scope}</span>
                </span>
                <span className="rounded-md bg-slate-100 px-1.5 text-[10px] font-bold text-slate-600">{r.level}</span>
                {r.key === role && <span className="size-2 rounded-full bg-[#00BAF2] shadow-[0_0_8px_rgba(0,186,242,.7)]" />}
              </button>
            ))}
          </div>
          {role && DASH[role] && (
            <div>
              <div className="px-2 pb-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-slate-400">Dashboards</div>
              <button onClick={() => { setViz(null); setFocus(null); setConfirmQ(null); if (last) setHideCards(last.id); load(); }} className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-[13px] hover:bg-white/60"><LayoutDashboard className="size-4 text-slate-500" />Overview</button>
              {DASH[role].map((d) => (
                <button key={d.label} onClick={() => { if (d.open === "screen") setShotOpen(true); else if (d.open === "scrutiny") { setViz(null); setFocus(null); setConfirmQ(null); if (last) setHideCards(last.id); load(); setTimeout(() => document.getElementById("scrutiny")?.scrollIntoView({ behavior: "smooth", block: "center" }), 350); } else ask(d.say); }} className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-[13px] hover:bg-white/60"><d.icon className="size-4 text-slate-500" />{d.label}</button>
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
            <RoleMark role={me.key} size={36} active />
            <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-semibold">{me.key === "merchant" ? "Merchant" : me.title.split(",")[0]}</div><div className="truncate text-[11px] text-slate-500">{me.scope}</div></div>
          </div>
        )}
      </aside>

      {/* ---------------- main ---------------- */}
      <main className="relative flex min-w-0 flex-1 flex-col p-3 pl-0 max-lg:pl-3">
        {/* light outlined "paytm satark" watermark behind the header: this desk is part of the Paytm app */}
        <SatarkOutline size={50} weight={1.3} opacity={0.3} className="absolute right-[250px] top-2 z-0 hidden xl:flex" />
        <header className="flex items-center gap-3 px-2 pb-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#0A5BB0]"><span className="size-1.5 rounded-full bg-[#00BAF2] shadow-[0_0_6px_rgba(0,186,242,.8)]" />Live · {me?.level || ""}</div>
            <h1 className="truncate text-[20px] font-extrabold tracking-tight text-[#002E6E]">{me ? (me.key === "merchant" ? "Merchant · Rekha Tiffin Centre" : me.title) : "Loading desks…"}</h1>
          </div>
          {role && (
            <button onClick={() => setGuideOpen(true)} className="flex shrink-0 items-center gap-1.5 rounded-full border border-[#CFE3F3] bg-white/90 px-3.5 py-1.5 text-[12.5px] font-semibold text-[#002E6E] shadow-sm transition hover:border-[#00BAF2]/60 hover:shadow-[0_8px_20px_-12px_rgba(0,186,242,.6)]">
              <BookOpen className="size-4 text-[#00BAF2]" /> How to use this desk
            </button>
          )}
          <select value={role} onChange={(e) => goRole(e.target.value)} className="rounded-full border border-white/70 bg-white/80 px-3 py-1.5 text-[12px] font-semibold lg:hidden">
            {roles.map((r) => <option key={r.key} value={r.key}>{r.key === "merchant" ? "Merchant" : r.title.split(",")[0]} · {r.level}</option>)}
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
                  {role === "merchant" && merchantGuideFor(last.intent) && <GuidePanel guide={merchantGuideFor(last.intent)!} onAsk={ask} />}
                </div>
              </motion.div>
            ) : ov && role ? (
              <motion.div key={"board-" + role} className="absolute inset-0 px-2" initial={{ opacity: 0, y: 34, scale: 0.97, filter: "blur(10px)" }} animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }} exit={{ opacity: 0 }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>
                <DeskBoard ov={ov} role={role} focus={focus} setFocus={setFocus} onAsk={ask} onReload={load} onScreen={role === "merchant" ? () => setShotOpen(true) : undefined} />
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
            {role === "merchant" && <UploadShotButton onAsk={ask} nudge={last?.intent === "xray.ask_image"} />}
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }}
              placeholder={lang === "kn" ? "ಮೀರಾಗೆ ಕೇಳಿ… ಅಥವಾ ಓರ್ಬ್ ಒತ್ತಿ ಮಾತನಾಡಿ" : `Ask Meera anything… or tap the orb and just talk`}
              className="max-h-32 min-h-[44px] flex-1 resize-none bg-transparent px-2 py-2.5 text-[15px] outline-none placeholder:text-slate-400" />
            <button onClick={submit} disabled={!text.trim() || sa.busy} className="grid size-11 shrink-0 place-items-center rounded-full bg-slate-900 text-white transition disabled:opacity-30"><ArrowUp className="size-5" /></button>
          </div>
          {role !== "merchant" && <div className="mt-1.5 flex justify-center"><Trace state={sa.voiceState} intent={last?.intent} /></div>}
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
      <VoiceStage open={stage} onClose={() => setStage(false)} onEnd={() => { sa.stopVoice(); setStage(false); }}
        state={stageState} voiceLive={sa.voiceLive} muted={sa.muted} onMute={() => sa.mute()} onOrb={() => { if (!sa.voiceLive) void sa.startVoice(); }}
        messages={sa.messages} ov={ov} me={me} viz={viz as unknown as VizSpec | null} spoken={spoken} vizDone={vizDone} onCloseViz={() => setViz(null)}
        caption={caption} heard={heard} meeraText={meeraText} upto={upto} chips={stageChips} intent={last?.intent} onAsk={ask}
        lang={lang} onLang={(l) => setLang(l)} onStopSpeaking={() => sa.interrupt()} showTrace={role !== "merchant"} showLang={false} roles={roles} onRole={(k) => goRole(k)} onMic={() => { if (sa.voiceLive) sa.mute(); else void sa.startVoice(); }} speakerOff={sa.speakerOff} onSpeaker={() => sa.toggleSpeaker()} onShot={role === "merchant" ? ask : undefined} />

      <NoticeStack notes={live.notes} onClose={live.close} onOpen={(n) => { live.close(n.id); if (n.case_id) ask(`Open ${n.case_id}`); }} />
      <Portal target={portal} />
      <ScreenCheckSheet open={shotOpen} onClose={() => setShotOpen(false)} onDone={() => load()} onAsk={ask} />
      <GuideSheet open={guideOpen} role={role} start={merchantGuideFor(last?.intent)?.key} onClose={() => setGuideOpen(false)} onAsk={ask} />
    </div>
  );
}

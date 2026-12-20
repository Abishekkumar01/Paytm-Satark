"use client";
// One dashboard per desk. Every row, tile and button sends a sentence to Meera, so tapping and speaking run
// the same path (and the same read-back + "yes" before any change).
import * as React from "react";
import { motion } from "motion/react";
import { ScanLine } from "lucide-react";
import { ScrutinyQueue } from "./screen-check";
import { AlertTriangle, BadgeIndianRupee, CheckCircle2, Clock3, MapPin, Radio, ShieldAlert, Store, Wifi, WifiOff } from "lucide-react";
import type { StaffAlert, StaffCase, StaffKpi, StaffMerchant, StaffOverview } from "@/lib/api";

const TONE: Record<string, { bg: string; fg: string; bar: string }> = {
  ok: { bg: "bg-white/80", fg: "text-[#002E6E]", bar: "bg-[#00BAF2]" },
  info: { bg: "bg-white/80", fg: "text-[#002E6E]", bar: "bg-[#002E6E]" },
  warn: { bg: "bg-white/80", fg: "text-[#B4610A]", bar: "bg-amber-500" },
  bad: { bg: "bg-white/80", fg: "text-rose-700", bar: "bg-rose-500" },
  vio: { bg: "bg-white/80", fg: "text-[#002E6E]", bar: "bg-indigo-500" },
};
const inr = (v: number) => "₹" + Math.round(v).toLocaleString("en-IN");

function useCountUp(target: number, ms = 900) {
  const [v, setV] = React.useState(0);
  const from = React.useRef(0);
  React.useEffect(() => {
    let raf = 0; const start = performance.now(); const a = from.current;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms); const e = 1 - Math.pow(1 - k, 3);
      setV(a + (target - a) * e);
      if (k < 1) raf = requestAnimationFrame(step); else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

export function Card({ title, meta, children, className = "", glow }: { title?: string; meta?: React.ReactNode; children: React.ReactNode; className?: string; glow?: boolean }) {
  return (
    <section className={`relative flex min-h-0 flex-col overflow-hidden rounded-[22px] border border-white/80 bg-white/75 p-4 shadow-[0_12px_34px_-20px_rgba(0,46,110,.38)] backdrop-blur-xl ${glow ? "ring-1 ring-sky-300/60" : ""} ${className}`}>
      <span className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#002E6E] via-[#0A5BB0] to-[#00BAF2] opacity-80" />
      {title && (
        <header className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">{title}</h3>
          {meta && <span className="text-[11px] text-slate-400">{meta}</span>}
        </header>
      )}
      {children}
    </section>
  );
}

function Kpi({ k, onAsk, i }: { k: StaffKpi; onAsk: (q: string) => void; i: number }) {
  const v = useCountUp(k.value);
  const t = TONE[k.tone] || TONE.info;
  const shown = k.unit === "₹" ? inr(v) : (Number.isInteger(k.value) ? Math.round(v).toLocaleString("en-IN") : v.toFixed(1)) + (k.unit && k.unit !== "₹" ? k.unit : "");
  return (
    <motion.button initial={{ y: 14, opacity: 0, filter: "blur(6px)" }} animate={{ y: 0, opacity: 1, filter: "blur(0px)" }} transition={{ delay: 0.05 * i, duration: 0.5 }}
      onClick={() => onAsk(k.say)} title={`Ask Meera: ${k.say}`}
      className={`group relative overflow-hidden rounded-2xl border border-white/80 ${t.bg} px-4 py-3 text-left shadow-[0_10px_30px_-18px_rgba(0,46,110,.35)] backdrop-blur-xl transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_16px_36px_-18px_rgba(0,46,110,.45)]`}>
      <span className={`absolute left-0 top-3 h-8 w-[3px] rounded-r ${t.bar}`} />
      <div className={`text-[28px] font-extrabold tracking-tight tabular-nums ${t.fg}`}>{shown}</div>
      <div className="text-[12px] font-medium text-slate-600">{k.label}</div>
      <span className="absolute right-3 top-3 text-[10px] font-semibold text-slate-400 opacity-0 transition group-hover:opacity-100">Ask ↗</span>
    </motion.button>
  );
}

export function KpiRow({ kpis, onAsk }: { kpis: StaffKpi[]; onAsk: (q: string) => void }) {
  return <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{kpis.map((k, i) => <Kpi key={k.key} k={k} onAsk={onAsk} i={i} />)}</div>;
}

function ClockRing({ c }: { c: StaffCase }) {
  const total = c.desk === "l1" ? 48 : c.desk === "l2" ? 72 : 720;
  const used = Math.min(1, Math.max(0, 1 - c.sla_hours_left / total));
  const col = c.clock === "breached" ? "#e03b4c" : c.clock === "due" ? "#ea6a22" : "#0e9f6e";
  const r = 13, L = 2 * Math.PI * r;
  return (
    <svg width="34" height="34" viewBox="0 0 34 34" className={c.clock === "breached" ? "drop-shadow-[0_0_6px_rgba(224,59,76,.6)]" : ""}>
      <circle cx="17" cy="17" r={r} fill="none" stroke="#e2e8f0" strokeWidth="3.5" />
      <circle cx="17" cy="17" r={r} fill="none" stroke={col} strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${L * used} ${L}`} transform="rotate(-90 17 17)" />
    </svg>
  );
}

const slaText = (c: StaffCase) => c.clock === "breached" ? (c.rbi_cms_open ? "RBI CMS open" : "past promise") : c.sla_hours_left < 48 ? `${Math.max(1, Math.round(c.sla_hours_left))} h left` : `${Math.round(c.sla_hours_left / 24)} days left`;

export function CaseList({ cases, focus, onPick, title }: { cases: StaffCase[]; focus?: string | null; onPick: (c: StaffCase) => void; title: string }) {
  return (
    <Card title={title} meta={`${cases.length} open`} className="h-full">
      <div className="-mx-1 min-h-0 flex-1 space-y-2 overflow-y-auto px-1 pb-1">
        {cases.map((c, i) => (
          <motion.button key={c.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}
            onClick={() => onPick(c)}
            className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition hover:border-sky-300 hover:bg-sky-50/50 ${focus === c.id ? "border-sky-400 bg-sky-50/70 shadow-[0_0_0_3px_rgba(0,186,242,.15)]" : "border-slate-200/80 bg-white/70"}`}>
            <ClockRing c={c} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-bold tabular-nums text-slate-900">{c.id}</span>
                {c.priority === "p1" && <span className="rounded-full bg-rose-100 px-1.5 text-[10px] font-bold text-rose-700">P1</span>}
                {c.channel === "voice" && <span className="rounded-full bg-violet-100 px-1.5 text-[10px] font-bold text-violet-700">voice</span>}
              </div>
              <div className="truncate text-[12.5px] text-slate-600">{c.category_label} · {c.customer} · {c.business}</div>
            </div>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${c.clock === "breached" ? "bg-rose-100 text-rose-700" : c.clock === "due" ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"}`}>{slaText(c)}</span>
          </motion.button>
        ))}
        {!cases.length && <p className="py-8 text-center text-sm text-slate-500">Queue is clear.</p>}
      </div>
    </Card>
  );
}

export function CaseDetail({ c, role, onAsk }: { c: StaffCase | null; role: string; onAsk: (q: string) => void }) {
  if (!c) {
    return (
      <Card title="Case" className="h-full">
        <div className="grid flex-1 place-items-center text-center text-sm text-slate-500">
          <div><Clock3 className="mx-auto mb-2 size-6 text-slate-400" />Pick a case, or say <b>&ldquo;open the next one&rdquo;</b>.</div>
        </div>
      </Card>
    );
  }
  const acts: [string, string, string?][] = role === "l1"
    ? [["Escalate to L2", `Escalate ${c.id} to L2`], ["Resolve", `Resolve ${c.id}`, "ok"], ["Assign to Priya", `Assign ${c.id} to Priya`]]
    : role === "l2" ? [["Resolve", `Resolve ${c.id}`, "ok"], ["Reject (to IO)", `Reject ${c.id} because the payment was completed`, "bad"], ["Escalate to nodal", `Escalate ${c.id} to the nodal officer`], ["Assign to Rohit", `Assign ${c.id} to Rohit`]]
    : role === "nodal" ? [["Approve compensation", `Approve compensation for ${c.id}`, "ok"], ["Resolve", `Resolve ${c.id}`], ["Final reject", `Reject ${c.id} because the payment was completed`, "bad"]]
    : role === "merchant" ? [["When will I get my money back?", `What is the status of complaint ${c.id}? When will I get my money back?`, "ok"], ["What are my rights?", `What can I do if the bank misses the RBI deadline for ${c.id}?`]]
    : [["Assign to L2", `Assign ${c.id} to Priya`]];
  const used = c.desk === "l1" ? 48 : c.desk === "l2" ? 72 : 720;
  const pct = Math.min(100, Math.max(4, 100 * (1 - c.sla_hours_left / used)));
  return (
    <Card className="h-full" glow>
      <motion.div key={c.id} initial={{ opacity: 0, y: 12, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[22px] font-extrabold tracking-tight text-slate-900">{c.id}</div>
            <div className="text-[14px] font-semibold text-slate-700">{c.title}</div>
            <div className="text-[12px] text-slate-500">{c.customer} · {c.business} · {c.city}</div>
          </div>
          <div className="flex flex-wrap justify-end gap-1.5">
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold capitalize text-slate-700">{c.status.replace("_", " ")}</span>
            <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold uppercase text-sky-700">{c.desk}</span>
            {c.rbi_cms_open && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">RBI CMS</span>}
          </div>
        </div>
        <blockquote className="mt-3 rounded-xl border-l-4 border-[#00BAF2] bg-sky-50/70 px-3 py-2 text-[13px] text-slate-700">&ldquo;{c.description}&rdquo;</blockquote>
        <div className="mt-3">
          <div className="mb-1 flex justify-between text-[11px] text-slate-500"><span>Promise clock</span><span>{slaText(c)}</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 1 }} className={`h-full rounded-full ${c.clock === "breached" ? "bg-gradient-to-r from-amber-500 to-rose-600" : c.clock === "due" ? "bg-amber-500" : "bg-emerald-500"}`} />
          </div>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12.5px]">
          <dt className="text-slate-500">Amount</dt><dd className="font-semibold text-slate-800">{c.amount ? inr(c.amount) : "—"}</dd>
          <dt className="text-slate-500">Open for</dt><dd className="font-semibold text-slate-800">{c.age_days} days (IO day {c.io_day})</dd>
          <dt className="text-slate-500">RBI rule</dt><dd className="font-semibold text-slate-800">{c.rights_rule || "Internal promise"}</dd>
          <dt className="text-slate-500">Compensation owed</dt><dd className={`font-semibold ${c.comp_accrued ? "text-rose-700" : "text-slate-800"}`}>{c.comp_accrued ? inr(c.comp_accrued) : "₹0"}</dd>
          <dt className="text-slate-500">With</dt><dd className="font-semibold text-slate-800">{c.assigned_name || "Unassigned"}</dd>
        </dl>
        <div className="mt-3 min-h-0 flex-1 space-y-1.5 overflow-y-auto">
          {c.events.slice().reverse().map((e, i) => (
            <div key={i} className="flex gap-2 text-[12px]"><span className="mt-1.5 size-2 shrink-0 rounded-full bg-[#00BAF2] shadow-[0_0_8px_rgba(0,186,242,.6)]" /><span className="text-slate-700">{e.title}</span></div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {acts.map(([label, say, tone]) => (
            <button key={label} onClick={() => onAsk(say)}
              className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold transition hover:-translate-y-0.5 ${tone === "ok" ? "bg-slate-900 text-white" : tone === "bad" ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200" : "bg-white text-slate-800 ring-1 ring-slate-200"}`}>{label}</button>
          ))}
          <button onClick={() => onAsk("Open the next one")} className="rounded-full bg-white px-3.5 py-1.5 text-[12.5px] font-semibold text-slate-800 ring-1 ring-slate-200">Next</button>
        </div>
      </motion.div>
    </Card>
  );
}

export function AlertList({ alerts, onAsk }: { alerts: StaffAlert[]; onAsk: (q: string) => void }) {
  return (
    <Card title="Fraud alerts · live" meta="sorted by risk" className="h-full">
      <div className="-mx-1 min-h-0 flex-1 space-y-2 overflow-y-auto px-1">
        {alerts.map((a, i) => (
          <motion.div key={a.id} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}
            className={`rounded-2xl border px-3 py-2.5 ${a.frozen ? "border-emerald-200 bg-emerald-50/60" : "border-slate-200 bg-white/80"}`}>
            <div className="flex items-center gap-2">
              <ShieldAlert className={`size-4 ${a.frozen ? "text-emerald-600" : a.tone === "bad" ? "text-rose-600" : "text-amber-600"}`} />
              <span className="font-bold text-slate-900">{a.id}</span>
              <span className="truncate text-[12.5px] font-semibold text-slate-700">{a.kind}</span>
              <span className="ml-auto flex items-center gap-1 text-[11px] text-slate-500"><MapPin className="size-3" />{a.city}</span>
            </div>
            <div className="mt-1 text-[12px] text-slate-600">{a.detail} · <span className="font-mono text-[11px]">{a.target}</span></div>
            <div className="mt-2 flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                <motion.div initial={{ width: 0 }} animate={{ width: `${a.score}%` }} transition={{ duration: 0.9, delay: i * 0.05 }} className={`h-full rounded-full ${a.score >= 90 ? "bg-rose-500" : a.score >= 80 ? "bg-amber-500" : "bg-sky-500"}`} />
              </div>
              <span className="w-8 text-right text-[11px] font-bold tabular-nums text-slate-700">{a.score}</span>
              {a.frozen
                ? <span className="flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700"><CheckCircle2 className="size-3" />Frozen</span>
                : <button onClick={() => onAsk(`Freeze alert ${a.id}`)} className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-semibold text-white">Freeze</button>}
            </div>
          </motion.div>
        ))}
      </div>
    </Card>
  );
}

export function BeatList({ beat, onAsk }: { beat: StaffMerchant[]; onAsk: (q: string) => void }) {
  const sb = (s: string) => s === "online" ? ["bg-emerald-100 text-emerald-700", "Online", Wifi] as const
    : s === "swap_scheduled" ? ["bg-sky-100 text-sky-700", "Swap booked", Radio] as const
    : s === "low_battery" ? ["bg-amber-100 text-amber-700", "Low battery", AlertTriangle] as const
    : ["bg-rose-100 text-rose-700", "Offline", WifiOff] as const;
  return (
    <Card title="My beat · Bengaluru South" meta={`${beat.length} merchants`} className="h-full">
      <div className="-mx-1 min-h-0 flex-1 space-y-2 overflow-y-auto px-1">
        {beat.map((m, i) => {
          const [cls, label, Icon] = sb(m.soundbox);
          return (
            <motion.div key={m.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}
              className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white/80 px-3 py-2.5">
              <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-600"><Store className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold text-slate-900">{m.shop}</div>
                <div className="truncate text-[12px] text-slate-500">{m.owner} · {m.area} · visited {m.days_since_visit}d ago</div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls}`}><Icon className="size-3" />{label}</span>
                  {m.loan_eligible && <span className="flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700"><BadgeIndianRupee className="size-3" />Loan eligible</span>}
                  {m.emi_overdue > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-semibold text-amber-700">EMI due</span>}
                </div>
              </div>
              {m.soundbox === "offline" && <button onClick={() => onAsk(`Schedule a Soundbox swap for ${m.shop}`)} className="mt-0.5 shrink-0 rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white">Swap</button>}
            </motion.div>
          );
        })}
      </div>
    </Card>
  );
}

export function MiniBars({ title, items, tone = "bg-gradient-to-r from-[#00BAF2] to-[#0A5BB0]", onAsk, unit = "" }: { title: string; items: { label: string; value: number }[]; tone?: string; onAsk?: (q: string) => void; unit?: string }) {
  const max = Math.max(1, ...items.map((x) => x.value));
  return (
    <Card title={title} className="h-full">
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
        {items.map((x, i) => (
          <button key={x.label} onClick={() => onAsk?.(`Tell me more about ${x.label}`)} className="block w-full text-left">
            <div className="flex justify-between text-[12px]"><span className="font-medium text-slate-700">{x.label}</span><span className="font-bold tabular-nums text-slate-800">{unit === "₹" ? "₹" : ""}{x.value.toLocaleString("en-IN")}{unit === "₹" ? "" : unit}</span></div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
              <motion.div initial={{ width: 0 }} animate={{ width: `${(100 * x.value) / max}%` }} transition={{ duration: 0.9, delay: i * 0.06, ease: [0.16, 1, 0.3, 1] }} className={`h-full rounded-full ${tone}`} />
            </div>
          </button>
        ))}
      </div>
    </Card>
  );
}

export function AskCard({ asks, onAsk, person }: { asks: string[]; onAsk: (q: string) => void; person: string }) {
  return (
    <Card title="Ask Meera" meta={person ? "tap or just say it" : ""} className="h-full">
      <div className="grid min-h-0 flex-1 gap-2 overflow-y-auto">
        {asks.map((q, i) => (
          <motion.button key={q} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.07 }}
            onClick={() => onAsk(q)}
            className="group rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-sky-50/70 px-3.5 py-3 text-left text-[13.5px] font-medium leading-snug text-slate-800 transition duration-300 hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-[0_12px_28px_-16px_rgba(0,46,110,.4)]">
            <span className="mr-1.5 font-bold text-[#00BAF2]">“</span>{q}<span className="font-bold text-[#00BAF2]">”</span>
          </motion.button>
        ))}
      </div>
    </Card>
  );
}

export function DeskBoard({ ov, role, focus, setFocus, onAsk, onReload, onScreen }: { ov: StaffOverview; role: string; focus: string | null; setFocus: (id: string) => void; onAsk: (q: string) => void; onReload?: () => void; onScreen?: () => void }) {
  const cases = ov.cases || ov.live_cases || [];
  const sel = cases.find((c) => c.id === focus) || (ov.all_cases || []).find((c) => c.id === focus) || null;
  const pick = (c: StaffCase) => { setFocus(c.id); onAsk(`Open ${c.id}`); };
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <KpiRow kpis={ov.kpis} onAsk={onAsk} />
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[1.05fr_1.15fr_.9fr]">
        {(role === "l1" || role === "l2" || role === "nodal") && <>
          <CaseList cases={cases} focus={focus} onPick={pick} title={role === "nodal" ? "Open cases · oldest first" : role === "l2" ? "Escalations" : "My queue · most urgent first"} />
          <CaseDetail c={sel} role={role} onAsk={onAsk} />
          {role === "nodal" && ov.ladder
            ? <MiniBars title="RBI clock · by age" items={ov.ladder} tone="bg-gradient-to-r from-amber-400 to-rose-500" onAsk={onAsk} />
            : <AskCard asks={ov.asks} onAsk={onAsk} person={ov.person} />}
        </>}
        {role === "merchant" && <>
          <CaseList cases={cases} focus={focus} onPick={pick} title="My complaints · promise clock" />
          <div className="flex min-h-0 flex-col gap-3 [&>*:last-child]:shrink-0">
            {!!ov.duplicates?.length && <PaidTwice items={ov.duplicates} onAsk={onAsk} />}
            {onScreen && (
              <button onClick={onScreen} className="group flex shrink-0 items-center gap-3 rounded-2xl border border-[#BFE6F7] bg-gradient-to-r from-[#EAF6FD] to-white p-3 text-left shadow-[0_10px_28px_-18px_rgba(0,120,200,.5)] transition hover:border-[#7CCBEE]">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#012B72] text-white"><ScanLine className="size-[18px]" /></span>
                <span className="min-w-0 flex-1"><span className="block text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#0A7FC0]">Scam X-Ray</span>
                  <span className="block truncate text-[13.5px] font-semibold text-slate-900">Customer showed a screenshot? Check it</span></span>
                <span className="shrink-0 rounded-full bg-[#012B72] px-3 py-1.5 text-[12px] font-semibold text-white group-hover:bg-[#0A3E95]">Upload</span>
              </button>
            )}
            <MiniBars title="My sales · last 7 days" unit="₹" items={ov.week || []} tone="bg-gradient-to-r from-[#00BAF2] to-[#0A5BB0]" onAsk={() => onAsk("How much did I earn this week?")} />
            {ov.goal && <GoalCard goal={ov.goal} onAsk={onAsk} />}
          </div>
          <AskCard asks={ov.asks} onAsk={onAsk} person={ov.person} />
        </>}
        {role === "risk" && <>
          <AlertList alerts={ov.alerts || []} onAsk={onAsk} />
          <div className="flex min-h-0 flex-col gap-3">
            <ScrutinyQueue items={ov.screens || []} onChanged={() => onReload?.()} />
            <div className="min-h-0 flex-1"><MiniBars title="Scams stopped · this week" items={ov.scam_types || []} tone="bg-gradient-to-r from-rose-400 to-rose-600" onAsk={onAsk} /></div>
          </div>
          <AskCard asks={ov.asks} onAsk={onAsk} person={ov.person} />
        </>}
        {role === "field" && <>
          <BeatList beat={ov.beat || []} onAsk={onAsk} />
          <MiniBars title="Activations · this week" items={ov.activations || []} tone="bg-gradient-to-r from-[#00BAF2] to-[#0A5BB0]" onAsk={onAsk} />
          <AskCard asks={ov.asks} onAsk={onAsk} person={ov.person} />
        </>}
        {role === "ops" && ov.region && <>
          <MiniBars title="Districts · open grievances" items={ov.region.states.slice(0, 10).map((s) => ({ label: s.name, value: s.open }))} onAsk={(q) => onAsk(q.replace("Tell me more about", "Show grievances and fraud in"))} />
          <div className="flex min-h-0 flex-col gap-3">
            {ov.auto_esc && <div className="min-h-0 shrink-0"><MiniBars title={`Auto-escalated · 14 days · ${ov.auto_esc.total}`} items={ov.auto_esc.by_level.map((x) => ({ label: x.label.replace("To ", "→ "), value: x.value }))} tone="bg-gradient-to-r from-amber-400 to-rose-600" onAsk={() => onAsk("How many cases have been auto-escalated?")} /></div>}
            <div className="min-h-0 flex-1"><MiniBars title="Teams · TAT adherence" unit="%" items={ov.region.teams.map((t) => ({ label: t.team, value: t.tat }))} tone="bg-gradient-to-r from-[#0A5BB0] to-[#002E6E]" onAsk={() => onAsk("Which team is breaching the RBI turnaround, and by how much?")} /></div>
          </div>
          <AskCard asks={ov.asks} onAsk={onAsk} person={ov.person} />
        </>}
      </div>
    </div>
  );
}


export function GoalCard({ goal, onAsk }: { goal: { name: string; saved: number; target: number }; onAsk: (q: string) => void }) {
  const pct = Math.min(100, Math.round((100 * goal.saved) / Math.max(1, goal.target)));
  return (
    <Card title="Savings goal" meta={<span className="text-[11px] text-slate-500">{pct}%</span>}>
      <button onClick={() => onAsk("How is my savings goal?")} className="w-full text-left">
        <div className="text-[15px] font-semibold text-slate-800">{goal.name}</div>
        <div className="mt-1 text-[12.5px] text-slate-500">₹{goal.saved.toLocaleString("en-IN")} of ₹{goal.target.toLocaleString("en-IN")}</div>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-100">
          <motion.div className="h-full rounded-full bg-gradient-to-r from-[#00BAF2] to-[#002E6E]" initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }} />
        </div>
      </button>
    </Card>
  );
}


/** Paid twice by mistake: the same amount to (or from) the same person minutes apart, both went through. */
function PaidTwice({ items, onAsk }: { items: NonNullable<StaffOverview["duplicates"]>; onAsk: (q: string) => void }) {
  const t = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return (
    <div className="shrink-0 space-y-2">
      {items.slice(0, 2).map((d) => {
        const out = d.direction === "out";
        return (
          <motion.div key={d.second_id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            className="relative overflow-hidden rounded-2xl border border-violet-200 bg-gradient-to-r from-violet-50 via-white to-white p-3 shadow-[0_10px_28px_-18px_rgba(124,58,237,.5)]">
            <span className="absolute inset-y-0 left-0 w-1 bg-violet-500" />
            <div className="flex items-start gap-2.5 pl-1.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-violet-100 text-[13px] font-black text-violet-700">×2</span>
              <div className="min-w-0 flex-1">
                <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-violet-700">{out ? "Paid twice?" : "A customer paid you twice"}</div>
                <div className="truncate text-[13.5px] font-semibold text-slate-900">₹{d.amount.toLocaleString("en-IN")} {out ? "to" : "from"} {d.counterparty}, {d.gap_min} min apart</div>
                <div className="truncate text-[11.5px] text-slate-500">{t(d.first_at)} and {t(d.second_at)} · both went through</div>
              </div>
              <button onClick={() => onAsk(out ? `I paid ${d.counterparty} twice by mistake. Get one back.` : `${d.counterparty} paid me twice, return the extra`)}
                className="shrink-0 self-center rounded-full bg-violet-600 px-3 py-1.5 text-[12px] font-semibold text-white shadow-sm transition hover:bg-violet-700">
                {out ? "Get it back" : `Return ₹${d.amount.toLocaleString("en-IN")}`}
              </button>
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}

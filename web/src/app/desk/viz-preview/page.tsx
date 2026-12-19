"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { VizStage, type VizItem, type VizSpec } from "@/components/desk/viz-stage";

const KA: Array<[string, string, number, number, number]> = [
  // label, code, col, row, value
  ["Bidar", "BID", 4, 0, 212],
  ["Vijayapura", "VIJ", 2, 1, 318],
  ["Kalaburagi", "KLB", 3, 1, 401],
  ["Belagavi", "BGM", 1, 2, 655],
  ["Bagalkot", "BGK", 2, 2, 236],
  ["Yadgir", "YDG", 3, 2, 98],
  ["Raichur", "RCR", 4, 2, 187],
  ["Dharwad", "DWD", 1, 3, 512],
  ["Gadag", "GDG", 2, 3, 121],
  ["Koppal", "KPL", 3, 3, 143],
  ["Ballari", "BLR", 4, 3, 298],
  ["Uttara Kannada", "UK", 0, 4, 176],
  ["Haveri", "HVR", 1, 4, 154],
  ["Davanagere", "DVG", 2, 4, 341],
  ["Chitradurga", "CTA", 3, 4, 207],
  ["Vijayanagara", "VJN", 4, 4, 133],
  ["Shivamogga", "SMG", 1, 5, 362],
  ["Chikkamagaluru", "CKM", 2, 5, 188],
  ["Tumakuru", "TUM", 3, 5, 447],
  ["Chikkaballapur", "CBP", 4, 5, 166],
  ["Udupi", "UDP", 0, 6, 289],
  ["Hassan", "HSN", 1, 6, 254],
  ["Mandya", "MDY", 2, 6, 301],
  ["Bengaluru Rural", "BLRR", 3, 6, 389],
  ["Kolar", "KLR", 4, 6, 214],
  ["Dakshina Kannada", "DK", 0, 7, 612],
  ["Kodagu", "KDG", 1, 7, 87],
  ["Mysuru", "MYS", 2, 7, 734],
  ["Bengaluru Urban", "BLRU", 3, 7, 1204],
  ["Ramanagara", "RMN", 4, 7, 228],
  ["Chamarajanagar", "CHN", 2, 8, 109],
];

const mapItems: VizItem[] = KA.map(([label, code, col, row, value]) => ({
  label,
  code,
  col,
  row,
  value,
  breached: Math.round(value * 0.07),
  fraud: Math.round(value * 0.11),
}));

const SAMPLES: Record<string, VizSpec> = {
  bars: {
    title: "Grievances by category · this week",
    insight: "Failed UPI refunds are 2.1× the next category",
    cards: [
      {
        type: "bars",
        title: "Open grievances",
        unit: "cases",
        items: [
          { label: "Refund delay", value: 842, tone: "warn" },
          { label: "Failed UPI", value: 1764, tone: "bad" },
          { label: "KYC", value: 412, tone: "info" },
          { label: "Wallet block", value: 268, tone: "vio" },
          { label: "Cashback", value: 190 },
        ],
      },
    ],
  },
  race: {
    title: "Top cities by fraud reports",
    insight: "Bengaluru alone is 38% of reports",
    cards: [
      {
        type: "race",
        title: "Fraud reports (30 days)",
        items: [
          { label: "Mysuru", value: 734 },
          { label: "Bengaluru", value: 2204, tone: "bad" },
          { label: "Mangaluru", value: 612 },
          { label: "Hubballi", value: 512 },
          { label: "Belagavi", value: 655, tone: "warn" },
          { label: "Kalaburagi", value: 401 },
        ],
      },
    ],
  },
  line: {
    title: "Your monthly savings",
    insight: "Best month was October — ₹6,400 saved",
    cards: [
      {
        type: "line",
        title: "Savings trend",
        unit: "₹",
        items: ["July", "August", "September", "October", "November", "December"].map((m, i) => ({
          label: m,
          value: [3200, 2800, 4100, 6400, 5200, 4700][i],
        })),
      },
    ],
  },
  donut: {
    title: "Where your money went",
    insight: "Rent and groceries take 61% of spend",
    cards: [
      {
        type: "donut",
        title: "Spend split · November",
        unit: "₹",
        items: [
          { label: "Rent", value: 12000 },
          { label: "Groceries", value: 6400 },
          { label: "Travel", value: 2100 },
          { label: "Bills", value: 3300 },
          { label: "Shopping", value: 2900 },
        ],
      },
    ],
  },
  tiles: {
    title: "Operations snapshot",
    cards: [
      {
        type: "tiles",
        title: "Today",
        items: [
          { label: "Payments processed", value: 48213, tone: "ok" },
          { label: "Flagged as scam", value: 312, tone: "bad" },
          { label: "SLA breached", value: 27, tone: "warn" },
          { label: "Resolution rate", value: 94.6, unit: "%", tone: "info" },
        ],
      },
    ],
  },
  kpi: {
    title: "Total recovered",
    cards: [{ type: "kpi", title: "Fraud money recovered", items: [{ label: "Recovered", value: 1840000, unit: "₹" }] }],
  },
  map: {
    title: "Grievances across Karnataka",
    insight: "Bengaluru Urban leads with 1,204 open grievances",
    cards: [{ type: "map", title: "Open grievances by district", unit: "cases", items: mapItems }],
  },
  combo: {
    title: "State command view · Karnataka",
    insight: "Fraud is concentrated in 3 districts; SLA breaches rising in Belagavi",
    cards: [
      { type: "map", title: "Open grievances by district", unit: "cases", items: mapItems },
      {
        type: "tiles",
        title: "State totals",
        items: [
          { label: "Grievances", value: 10780, tone: "info" },
          { label: "Fraud", value: 1186, tone: "bad" },
          { label: "Breached", value: 754, tone: "warn" },
          { label: "Resolved", value: 88.2, unit: "%", tone: "ok" },
        ],
      },
      {
        type: "bars",
        title: "Fraud by channel",
        items: [
          { label: "UPI", value: 640, tone: "bad" },
          { label: "Wallet", value: 280, tone: "warn" },
          { label: "Cards", value: 166, tone: "info" },
          { label: "QR", value: 100 },
        ],
      },
    ],
  },
};

function scriptFor(spec: VizSpec): string {
  const parts = [spec.title + "."];
  for (const c of spec.cards) {
    parts.push(c.title + ":");
    parts.push(c.items.slice(0, 12).map((i) => `${i.label} at ${i.value}`).join(", ") + ".");
  }
  return parts.join(" ");
}

export default function VizPreviewPage() {
  const [key, setKey] = useState<keyof typeof SAMPLES>("bars");
  const [spoken, setSpoken] = useState("");
  const [done, setDone] = useState(false);
  const [open, setOpen] = useState(true);
  const [run, setRun] = useState(0);
  const [log, setLog] = useState<string[]>([]);
  const timer = useRef<number | null>(null);
  const spec = SAMPLES[key];
  const words = useMemo(() => scriptFor(spec).split(" "), [spec]);

  const stop = () => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);

  const play = () => {
    stop();
    setSpoken("");
    setDone(false);
    setOpen(true);
    setRun((r) => r + 1);
    let k = 0;
    timer.current = window.setInterval(() => {
      k += 1;
      setSpoken(words.slice(0, k).join(" "));
      if (k >= words.length) {
        stop();
        window.setTimeout(() => setDone(true), 400);
      }
    }, 230);
  };

  return (
    <main className="flex h-dvh flex-col gap-3 p-4" style={{ background: "#e4edf2" }}>
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(SAMPLES) as (keyof typeof SAMPLES)[]).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              stop();
              setKey(k);
              setSpoken("");
              setDone(false);
              setOpen(true);
              setRun((r) => r + 1);
            }}
            className={`rounded-full px-3 py-1 text-sm font-semibold ${k === key ? "bg-[#0e9f6e] text-white" : "bg-white text-slate-700"}`}
          >
            {k}
          </button>
        ))}
        <button type="button" onClick={play} className="ml-2 rounded-full bg-[#2563eb] px-4 py-1 text-sm font-semibold text-white">
          ▶ Simulate speech
        </button>
        <button type="button" onClick={() => { stop(); setDone(true); }} className="rounded-full bg-white px-3 py-1 text-sm font-semibold text-slate-700">
          done=true
        </button>
        <span className="ml-2 truncate text-xs text-slate-500">{log[0] ?? ""}</span>
      </div>
      <p className="min-h-[2.5rem] rounded-xl bg-white/60 px-3 py-2 text-[13px] text-slate-700">{spoken || <em className="text-slate-400">spoken text appears here…</em>}</p>
      <div className="min-h-0 flex-1">
        {open ? (
          <VizStage
            key={`${key}-${run}`}
            spec={spec}
            spoken={spoken}
            done={done}
            onClose={() => setOpen(false)}
            onAsk={(q) => setLog((l) => [q, ...l].slice(0, 5))}
          />
        ) : (
          <div className="grid h-full place-items-center text-slate-500">Closed — pick a sample to reopen.</div>
        )}
      </div>
    </main>
  );
}

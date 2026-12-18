"use client";
// The Trust Desk shell: a slim left sidebar, a top bar (id search, live dot, IST clock) and the live event wiring.
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { motion } from "motion/react";
import { Activity, ArrowUpRight, Inbox, ScrollText, Search } from "lucide-react";
import { api, subscribeEvents } from "@/lib/api";
import type { Case } from "@/lib/types";
import { cn } from "@/lib/format";
import { ConsoleCtx, type ConsoleCtxValue } from "./console-context";
import { CHANNEL_LABEL } from "./common";

const NAV = [
  { href: "/console", label: "Pulse", icon: Activity, exact: true },
  { href: "/console/cases", label: "Queue", icon: Inbox },
  { href: "/console/audit", label: "Audit log", icon: ScrollText },
];

export function SajagMark({ className }: { className?: string }) {
  // Our own shield-eye mark (no Paytm logo).
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <path d="M16 2.5 4.5 7v8.2c0 7.1 4.9 12.6 11.5 14.3 6.6-1.7 11.5-7.2 11.5-14.3V7L16 2.5Z" fill="#0A2A66" />
      <path d="M8.6 16.2c2-3.2 4.5-4.8 7.4-4.8s5.4 1.6 7.4 4.8c-2 3.2-4.5 4.8-7.4 4.8s-5.4-1.6-7.4-4.8Z" fill="#fff" />
      <circle cx="16" cy="16.2" r="2.6" fill="#00A3E0" />
    </svg>
  );
}

function useIstClock() {
  const [now, setNow] = React.useState<Date | null>(null);
  React.useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function ConsoleShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [version, setVersion] = React.useState(0);
  const [wsAlive, setWsAlive] = React.useState(false);
  const [healthy, setHealthy] = React.useState<boolean | null>(null);
  const [freshIds, setFreshIds] = React.useState<string[]>([]);
  const [q, setQ] = React.useState("");
  const now = useIstClock();
  const bumpTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  // Coalesce bursts of events (case.created + metrics.changed arrive together) into one refetch.
  const bump = React.useCallback(() => {
    if (bumpTimer.current) clearTimeout(bumpTimer.current);
    bumpTimer.current = setTimeout(() => setVersion((v) => v + 1), 150);
  }, []);

  React.useEffect(() => {
    const unsub = subscribeEvents("a_priya", (e) => {
      setWsAlive(true);
      if (e.type === "case.created") {
        const c = e.payload as Partial<Case> | null;
        const id = c?.id || "case";
        const via = c?.channel ? CHANNEL_LABEL[c.channel].toLowerCase() : "app";
        toast(`New case ${id} via ${via}`, {
          description: c?.title || "A customer just raised a complaint.",
          action: c?.id ? { label: "Open", onClick: () => router.push(`/console/cases/${c.id}`) } : undefined,
        });
        if (c?.id) {
          setFreshIds((f) => [...f, c.id!]);
          setTimeout(() => setFreshIds((f) => f.filter((x) => x !== c.id)), 3500);
        }
        bump();
      } else if (e.type === "case.updated" || e.type === "metrics.changed" || e.type === "txn.updated") {
        bump();
      }
    });
    return unsub;
  }, [bump, router]);

  // Health poll drives the connection dot together with WS traffic.
  React.useEffect(() => {
    let alive = true;
    const check = () => api.health().then(() => alive && setHealthy(true)).catch(() => { if (alive) { setHealthy(false); setWsAlive(false); } });
    check();
    const t = setInterval(check, 15_000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  const connected = !!healthy || wsAlive;
  const ctx = React.useMemo<ConsoleCtxValue>(() => ({ version, bump, connected, freshIds }), [version, bump, connected, freshIds]);

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const v = q.trim();
    if (!v) return;
    const up = v.toUpperCase();
    if (/^BH-\d+$/.test(up)) router.push(`/console/cases/${up}`);
    else if (/^(ERR|AUD|REQ)-/.test(up)) router.push(`/console/audit?q=${encodeURIComponent(up)}`);
    else router.push(`/console/cases?q=${encodeURIComponent(v)}`);
    setQ("");
  };

  const time = now ? now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }) : "--:--:--";
  const date = now ? now.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" }) : "";

  return (
    <ConsoleCtx.Provider value={ctx}>
      <div className="flex min-h-dvh bg-bg text-ink">
        {/* Sidebar */}
        <aside className="sticky top-0 flex h-dvh w-[72px] shrink-0 flex-col border-r border-line bg-surface-2 lg:w-[240px]">
          <Link href="/console" className="flex items-center gap-2.5 px-4 pb-5 pt-5" aria-label="Paytm Satark Trust Desk home">
            <SajagMark className="h-8 w-8 shrink-0" />
            <div className="hidden leading-tight lg:block">
              <div className="text-[14px] font-bold tracking-tight text-ink">Paytm Satark</div>
              <div className="text-[11.5px] font-medium text-muted">Trust Desk</div>
            </div>
          </Link>
          <nav className="flex flex-col gap-0.5 px-3" aria-label="Console">
            {NAV.map((n) => {
              const active = n.exact ? pathname === n.href : pathname?.startsWith(n.href);
              const Icon = n.icon;
              return (
                <Link key={n.href} href={n.href} aria-label={n.label} aria-current={active ? "page" : undefined}
                  className={cn("relative flex h-10 items-center justify-center gap-3 rounded-xl px-3 text-[13.5px] font-semibold transition-colors lg:justify-start",
                    active ? "text-ink" : "text-ink-2 hover:bg-ink/[.04] hover:text-ink")}>
                  {active && <motion.span layoutId="console-nav" className="absolute inset-0 rounded-xl border border-line bg-surface shadow-card" transition={{ type: "spring", stiffness: 380, damping: 32 }} />}
                  <Icon className={cn("relative h-[18px] w-[18px]", active && "text-brand")} aria-hidden />
                  <span className="relative hidden lg:inline">{n.label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="mt-auto flex flex-col gap-3 p-3">
            <Link href="/app" target="_blank" className="hidden items-center justify-between rounded-xl border border-dashed border-line px-3 py-2.5 text-[12.5px] font-semibold text-ink-2 hover:bg-surface hover:text-ink lg:flex">
              Open customer app <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
            <Link href="/app" target="_blank" aria-label="Open customer app" className="grid h-10 place-items-center rounded-xl border border-dashed border-line text-ink-2 hover:bg-surface lg:hidden">
              <ArrowUpRight className="h-4 w-4" aria-hidden />
            </Link>
            <div className="flex items-center gap-2.5 rounded-2xl border border-line bg-surface p-2.5 lg:p-3">
              <div className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-deep text-[12px] font-bold text-white">
                PN
                <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-surface bg-ok" aria-hidden />
              </div>
              <div className="hidden min-w-0 leading-tight lg:block">
                <div className="truncate text-[13px] font-semibold">Priya Nair</div>
                <div className="truncate text-[11.5px] text-muted">Trust &amp; Safety · on shift</div>
              </div>
            </div>
            <p className="hidden px-1 text-[10.5px] leading-snug text-muted lg:block">Concept demo · synthetic data · not an official Paytm product</p>
          </div>
        </aside>

        {/* Main */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-16 items-center gap-4 border-b border-line bg-bg/85 px-5 backdrop-blur-md lg:px-8">
            <form onSubmit={onSearch} className="relative w-full max-w-md" role="search">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
              <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search by case, error, audit or request id"
                placeholder="Jump to BH-1042, ERR-…, AUD-…, REQ-… or a customer"
                className="h-10 w-full rounded-[14px] border border-line bg-surface pl-10 pr-14 text-[13.5px] text-ink outline-none transition placeholder:text-muted focus:border-brand/50 focus:ring-4 focus:ring-brand/10" />
              <kbd className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[10.5px] text-muted">↵</kbd>
            </form>
            <div className="ml-auto flex items-center gap-5">
              <div className="flex items-center gap-2 text-[12.5px] font-semibold" aria-live="polite">
                <span className="relative flex h-2.5 w-2.5">
                  {connected && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok opacity-60" />}
                  <span className={cn("relative inline-flex h-2.5 w-2.5 rounded-full", connected ? "bg-ok" : healthy === null ? "bg-muted" : "bg-danger")} />
                </span>
                <span className={connected ? "text-ok" : "text-muted"}>{connected ? "Live" : healthy === null ? "Connecting" : "Offline"}</span>
              </div>
              <div className="hidden text-right leading-tight sm:block">
                <div className="font-mono text-[13px] font-semibold tnum text-ink">{time} <span className="text-[10.5px] font-sans font-bold text-muted">IST</span></div>
                <div className="text-[11px] text-muted">{date}</div>
              </div>
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1440px] flex-1 px-5 py-7 lg:px-8">{children}</main>
        </div>
      </div>
    </ConsoleCtx.Provider>
  );
}

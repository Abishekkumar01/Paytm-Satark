"use client";
// Customer shell. ≥1024px: left rail | content (max 720px) | <SaathiDock/> (right panel, built by the Meera area).
// Phones: sticky top bar + bottom nav with a raised centre Meera orb. Live server events → toast + bump().
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import { toast } from "sonner";
import { FolderOpen, House, Receipt, Shield, Sprout, User, Wallet, type LucideIcon } from "lucide-react";
import { useApp } from "@/components/providers";
import { useSaathi } from "@/components/saathi/saathi-provider";
import { SaathiDock } from "@/components/saathi/saathi-dock";
import { OrbAvatar } from "@/components/saathi/voice-orb";
import { Logo } from "@/components/brand/logo";
import { subscribeEvents } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/format";
import type { Case } from "@/lib/types";
import { shellDict } from "./i18n";
import { LangPill, LangSegment } from "./lang-switcher";

type NavKey = "home" | "money" | "shield" | "grow" | "cases" | "payments" | "me";
const NAV: { key: NavKey; href: string; icon: LucideIcon }[] = [
  { key: "home", href: "/app", icon: House },
  { key: "money", href: "/app/money", icon: Wallet },
  { key: "shield", href: "/app/shield", icon: Shield },
  { key: "grow", href: "/app/grow", icon: Sprout },
  { key: "cases", href: "/app/cases", icon: FolderOpen },
  { key: "payments", href: "/app/payments", icon: Receipt },
  { key: "me", href: "/app/me", icon: User },
];
const isActive = (path: string, href: string) => (href === "/app" ? path === "/app" : path === href || path.startsWith(href + "/"));

function useLiveEvents() {
  const { user, bump } = useApp();
  const t = useT(shellDict);
  const router = useRouter();
  const tRef = React.useRef(t);
  tRef.current = t;
  const bumpRef = React.useRef(bump);
  bumpRef.current = bump;
  const userId = user?.id;
  React.useEffect(() => {
    if (!userId) return;
    let off = () => {};
    try {
      off = subscribeEvents(userId, (e) => {
        const tr = tRef.current;
        if (e.type === "case.updated" || e.type === "case.created") {
          const c = (e.payload || {}) as Partial<Case> & { case?: Partial<Case> };
          const cs = c.case ?? c;
          const id = cs.id ?? "";
          const statusKey = `st_${cs.status ?? "submitted"}` as Parameters<typeof tr>[0];
          const msg = e.type === "case.created" ? tr("caseNew", { id }) : tr("caseNow", { id, status: tr(statusKey) });
          toast(msg, id ? { action: { label: tr("openCase"), onClick: () => router.push(`/app/cases/${id}`) } } : undefined);
          bumpRef.current();
        } else if (e.type === "txn.updated") {
          bumpRef.current();
        }
      });
    } catch { /* WebSocket unavailable: pages still work without live updates */ }
    return () => off();
  }, [userId, router]);
}

function Rail({ path }: { path: string }) {
  const t = useT(shellDict);
  const { open } = useSaathi();
  return (
    <aside className="sticky top-0 hidden h-dvh w-[224px] shrink-0 xl:w-[248px] flex-col bg-transparent px-4 py-6 lg:flex">
      <Link href="/app" className="mb-8 px-2" aria-label="Paytm Satark home"><Logo size="md" /></Link>
      <nav aria-label={t("nav")} className="flex flex-col gap-1">
        {NAV.map(({ key, href, icon: Icon }) => {
          const active = isActive(path, href);
          return (
            <Link key={key} href={href} aria-current={active ? "page" : undefined}
              className={cn("relative flex h-11 items-center gap-3 rounded-[14px] px-3 text-[14px] font-semibold transition-colors", active ? "text-brand-deep" : "text-ink-2 hover:bg-ink/[.04] hover:text-ink")}>
              {active && <motion.span layoutId="rail-active" className="absolute inset-0 rounded-[14px] border border-line bg-surface shadow-card" transition={{ type: "spring", stiffness: 380, damping: 32 }} />}
              <Icon className={cn("relative h-[18px] w-[18px]", active ? "text-brand" : "")} aria-hidden />
              <span className="relative">{t(key)}</span>
            </Link>
          );
        })}
      </nav>
      <button onClick={() => open({ voice: true })}
        className="mt-5 flex h-12 items-center gap-3 rounded-2xl bg-brand-deep px-3 text-left text-[14px] font-semibold text-white shadow-[0_10px_24px_-14px_rgba(10,42,102,.9)] transition-transform hover:-translate-y-0.5">
        <OrbAvatar size={28} live />
        {t("talkSaathi")}
      </button>
      <div className="mt-auto space-y-4">
        <Link href="/desk" className="flex items-center gap-2.5 rounded-2xl border border-white/60 bg-white/60 px-3 py-2.5 text-[12.5px] font-semibold text-ink-2 transition hover:bg-white">
          <span className="grid size-7 place-items-center rounded-full bg-[conic-gradient(from_0deg,#10b981,#0ea5e9,#14b8a6,#10b981)] text-[10px] font-extrabold text-white">OPS</span>
          <span className="leading-tight">Operations desk<span className="block text-[11px] font-medium text-muted">How Paytm teams handle it</span></span>
        </Link>
        <div>
          <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">{t("language")}</p>
          <LangSegment />
        </div>
      </div>
    </aside>
  );
}

function TopBar() {
  const { user } = useApp();
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-bg/90 pt-[env(safe-area-inset-top)] backdrop-blur-md lg:hidden">
      <div className="mx-auto flex h-14 max-w-[720px] items-center justify-between px-4">
        <Link href="/app" aria-label="Paytm Satark home"><Logo size="sm" /></Link>
        <div className="flex items-center gap-2">
          <LangPill />
          <Link href="/app/me" aria-label={user?.name ?? "Profile"}
            className="grid h-10 w-10 place-items-center rounded-full bg-brand-deep text-[13px] font-bold text-white shadow-card">
            {user?.avatar_initials ?? "LD"}
          </Link>
        </div>
      </div>
    </header>
  );
}

function BottomNav({ path }: { path: string }) {
  const t = useT(shellDict);
  const { open } = useSaathi();
  const left = NAV.slice(0, 2), right = NAV.slice(2, 4);
  const item = ({ key, href, icon: Icon }: (typeof NAV)[number]) => {
    const active = isActive(path, href);
    return (
      <Link key={key} href={href} aria-current={active ? "page" : undefined}
        className={cn("relative flex h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold", active ? "text-brand-deep" : "text-muted")}>
        {active && <motion.span layoutId="bottom-active" className="absolute top-0 h-[3px] w-8 rounded-full bg-brand" transition={{ type: "spring", stiffness: 380, damping: 32 }} />}
        <Icon className={cn("h-[21px] w-[21px]", active && "text-brand")} strokeWidth={active ? 2.3 : 1.9} aria-hidden />
        <span className="max-w-full truncate px-1">{t(key)}</span>
      </Link>
    );
  };
  return (
    <nav aria-label={t("nav")} className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
      <div className="mx-auto flex max-w-[520px] items-end px-2">
        {left.map(item)}
        <div className="flex flex-1 justify-center">
          <motion.button onClick={() => open({ voice: true })} aria-label={t("talkSaathi")} whileTap={{ scale: 0.92 }}
            className="relative -mt-6 mb-1 grid h-[62px] w-[62px] place-items-center rounded-full border-[5px] border-bg bg-surface shadow-pop">
            <motion.span className="absolute inset-0 rounded-full" aria-hidden
              animate={{ boxShadow: ["0 0 0 0 rgba(0,163,224,.28)", "0 0 0 12px rgba(0,163,224,0)"] }}
              transition={{ duration: 2.6, repeat: Infinity, ease: "easeOut" }} />
            <OrbAvatar size={46} />
          </motion.button>
        </div>
        {right.map(item)}
      </div>
    </nav>
  );
}

export function CustomerShell({ children }: { children: React.ReactNode }) {
  const path = usePathname() || "/app";
  const t = useT(shellDict);
  useLiveEvents();
  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-xl focus:bg-surface focus:px-3 focus:py-2 focus:shadow-pop">{t("skip")}</a>
      <Rail path={path} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <main id="main" className="mx-auto w-full max-w-[440px] flex-1 px-4 pb-[calc(96px+env(safe-area-inset-bottom))] pt-4 sm:max-w-[720px] lg:max-w-[1500px] lg:mx-0 lg:px-6 lg:pb-12 lg:pt-8 xl:px-8">
          <motion.div key={path} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 260, damping: 26 }}>
            {children}
          </motion.div>
        </main>
      </div>
      <SaathiDock />
      <BottomNav path={path} />
    </div>
  );
}

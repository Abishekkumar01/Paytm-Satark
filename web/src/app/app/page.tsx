"use client";
// Home: the first screen judges see. Safe-to-Spend hero, Rights alert, Talk to Meera, Today, Shield, Goal, Upcoming.
import * as React from "react";
import { ApiError, api } from "@/lib/api";
import { useApp } from "@/components/providers";
import { ErrorState, Item, Skeleton, Stagger } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import type { FinanceSummary, Goal, Txn } from "@/lib/types";
import { homeDict, LOCALE, PERSONA_NAME } from "@/components/home/i18n";
import { SafeToSpendHero } from "@/components/home/safe-to-spend";
import { GoalMini, RightsAlert, ShieldCard, TalkCard, TodayStrip, UpcomingList } from "@/components/home/cards";

interface HomeData { summary: FinanceSummary; rightsTxns: Txn[]; danger: Txn | null; goal: Goal | null }

export default function HomePage() {
  const t = useT(homeDict);
  const { user, lang, version } = useApp();
  const [data, setData] = React.useState<HomeData | null>(null);
  const [err, setErr] = React.useState<{ message: string; errorId?: string } | null>(null);
  const [nonce, setNonce] = React.useState(0);

  React.useEffect(() => {
    let alive = true;
    (async () => {
      setErr(null);
      try {
        const [summary, failed, pending, recent, goals] = await Promise.all([
          api.summary(),
          api.transactions({ status: "failed", limit: 20 }).catch(() => ({ items: [] as Txn[], total: 0 })),
          api.transactions({ status: "pending", limit: 20 }).catch(() => ({ items: [] as Txn[], total: 0 })),
          api.transactions({ limit: 40 }).catch(() => ({ items: [] as Txn[], total: 0 })),
          api.goals().catch(() => [] as Goal[]),
        ]);
        const byId = new Map<string, Txn>();
        [...failed.items, ...pending.items, ...recent.items].forEach((x) => byId.set(x.id, x));
        const all = [...byId.values()];
        const rightsTxns = all.filter((x) => x.rights && x.rights.state !== "resolved");
        const danger = all.find((x) => x.risk?.level === "danger" && x.status !== "success" && x.status !== "reversed") ?? null;
        if (alive) setData({ summary, rightsTxns, danger, goal: goals[0] ?? null });
      } catch (e) {
        if (!alive) return;
        const a = e instanceof ApiError ? e : null;
        setErr({ message: a?.message || t("loadErr"), errorId: a?.errorId });
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, nonce]);

  const name = (user && PERSONA_NAME[user.id]?.[lang]) || user?.name?.split(" ")[0] || PERSONA_NAME.u_lakshmi[lang];
  const today = new Date().toLocaleDateString(LOCALE[lang], { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });

  return (
    <div className="space-y-4 pb-4">
      <header className="pb-1 pt-1">
        <p className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted">{today}</p>
        <h1 className="mt-1 text-[28px] font-extrabold leading-tight tracking-[-0.03em] text-ink sm:text-[32px]">{t("namaste", { name })}</h1>
        <p className="text-[14px] text-ink-2">{t("sub")}</p>
      </header>

      {err ? (
        <ErrorState message={err.message} errorId={err.errorId} onRetry={() => { setData(null); setNonce((n) => n + 1); }} />
      ) : !data ? (
        <HomeSkeleton />
      ) : (
        <Stagger className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            <Item><SafeToSpendHero s={data.summary} /></Item>
            <Item><RightsAlert txns={data.rightsTxns} /></Item>
            <Item><ShieldCard danger={data.danger} /></Item>
          </div>
          <div className="space-y-4">
            <Item><TalkCard /></Item>
            <Item><TodayStrip s={data.summary} /></Item>
            {data.goal && <Item><GoalMini goal={data.goal} /></Item>}
            <Item><UpcomingList items={data.summary.upcoming} /></Item>
          </div>
          <Item className="xl:col-span-2"><p className="pt-2 text-center text-[11.5px] text-muted">{t("footer")}</p></Item>
        </Stagger>
      )}
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <Skeleton className="h-[236px] rounded-[28px]" />
      <Skeleton className="h-[260px] rounded-[24px]" />
      <Skeleton className="h-[170px] rounded-[24px]" />
      <Skeleton className="h-[120px] rounded-[24px]" />
      <div className="grid gap-4 sm:grid-cols-2"><Skeleton className="h-[150px] rounded-[24px]" /><Skeleton className="h-[150px] rounded-[24px]" /></div>
    </div>
  );
}

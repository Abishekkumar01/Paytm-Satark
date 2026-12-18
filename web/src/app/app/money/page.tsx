"use client";
// Money insights: Week/Month totals, 12-week earned vs spent, daily area, busiest-hours heatmap, volatility,
// top customers, category donut, safe-to-spend waterfall, and the Afford planner (?sheet=afford&amount=&purpose=).
import * as React from "react";
import { Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import { ArrowRight, Calculator, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { FinanceSummary } from "@/lib/types";
import { cn } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useApp } from "@/components/providers";
import { Card, CountUp, ErrorState, Item, SectionTitle, Segmented, Skeleton, Stagger } from "@/components/ui/primitives";
import { moneyDict } from "@/components/money/i18n";
import { CategoryDonut, DailyArea, WeeklyBars } from "@/components/money/charts";
import { HourHeatmap } from "@/components/money/heatmap";
import { SafeToSpendWaterfall, TopCustomers, Upcoming, VolatilityCard } from "@/components/money/insights";
import { AffordPlanner } from "@/components/money/afford-planner";

export default function MoneyPage() {
  return (
    <Suspense fallback={<MoneySkeleton />}>
      <MoneyInner />
    </Suspense>
  );
}

function MoneySkeleton() {
  return (
    <div className="space-y-4" aria-busy>
      <Skeleton className="h-10 w-40" />
      <div className="grid grid-cols-3 gap-3"><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
      <Skeleton className="h-20" /><Skeleton className="h-64" /><Skeleton className="h-56" /><Skeleton className="h-72" />
    </div>
  );
}

function MoneyInner() {
  const t = useT(moneyDict);
  const { version } = useApp();
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [period, setPeriod] = React.useState<"week" | "month">("week");
  const [data, setData] = React.useState<FinanceSummary | null>(null);
  const [err, setErr] = React.useState<ApiError | null>(null);
  const [loading, setLoading] = React.useState(true);

  const sheetParam = sp.get("sheet") === "afford";
  const qAmount = Number(sp.get("amount")) || undefined;
  const qPurpose = sp.get("purpose") || undefined;
  const [sheetOpen, setSheetOpen] = React.useState(sheetParam);
  React.useEffect(() => { if (sheetParam) setSheetOpen(true); }, [sheetParam, qAmount, qPurpose]);

  const load = React.useCallback(async () => {
    setLoading(true); setErr(null);
    try { setData(await api.summary()); }
    catch (e) { setErr(e instanceof ApiError ? e : new ApiError(0, "unknown", String(e), "ERR-WEB-UNKNOWN")); }
    finally { setLoading(false); }
  }, []);
  React.useEffect(() => { load(); }, [load, version]);

  const closeSheet = (o: boolean) => {
    setSheetOpen(o);
    if (!o && sp.get("sheet")) router.replace(pathname, { scroll: false });
  };

  const header = (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-[26px] font-bold tracking-tight text-ink">{t("title")}</h1>
        <p className="mt-0.5 text-[13.5px] text-muted">{t("sub")}</p>
      </div>
      <Segmented value={period} onChange={setPeriod} options={[{ value: "week", label: t("week") }, { value: "month", label: t("month") }]} />
    </div>
  );

  const planner = <AffordPlanner open={sheetOpen} onOpenChange={closeSheet} initialAmount={qAmount} initialPurpose={qPurpose} />;

  if (loading && !data) return <div className="space-y-5">{header}<MoneySkeleton />{planner}</div>;
  if (err && !data) return <div className="space-y-5">{header}<ErrorState message={`${t("errLoad")} ${err.message}`} errorId={err.errorId} onRetry={load} />{planner}</div>;
  if (!data) return null;

  const totals = period === "week" ? { earned: data.week.earned, spent: data.week.spent, net: data.week.earned - data.week.spent } : data.month;
  const daily = period === "week" ? data.daily.slice(-7) : data.daily;

  return (
    <div className="space-y-5 pb-6">
      {header}
      <Stagger className="space-y-4">
        <Item>
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
            {[
              { k: t("earned"), v: totals.earned, icon: TrendingUp, cls: "text-ok", bg: "bg-ok/10" },
              { k: t("spent"), v: totals.spent, icon: TrendingDown, cls: "text-danger", bg: "bg-danger/10" },
              { k: t("net"), v: totals.net, icon: Wallet, cls: "text-brand-deep", bg: "bg-brand/10" },
            ].map((s) => (
              <Card key={s.k} className="p-3.5 sm:p-4">
                <span className={cn("grid h-8 w-8 place-items-center rounded-xl", s.bg, s.cls)}><s.icon className="h-4 w-4" aria-hidden /></span>
                <p className="mt-2.5 text-[11.5px] font-medium text-muted">{s.k}</p>
                <motion.div key={period} initial={{ opacity: 0.4 }} animate={{ opacity: 1 }}>
                  <CountUp value={s.v} className="block text-[17px] font-bold tracking-tight sm:text-[21px]" />
                </motion.div>
              </Card>
            ))}
          </div>
        </Item>

        <Item>
          <button type="button" onClick={() => setSheetOpen(true)}
            className="group flex w-full items-center gap-4 rounded-[24px] bg-brand-deep p-4 text-left text-white shadow-pop transition-transform hover:-translate-y-0.5 sm:p-5">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/10"><Calculator className="h-5.5 w-5.5" aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[16px] font-bold tracking-tight">{t("plan")}</span>
              <span className="block text-[12.5px] text-white/70">{t("planSub")}</span>
            </span>
            <ArrowRight className="h-5 w-5 shrink-0 text-white/70 transition-transform group-hover:translate-x-1" aria-hidden />
          </button>
        </Item>

        <Item>
          <Card className="p-5">
            <SectionTitle title={t("dailyTitle")} sub={period === "week" ? t("dailySub7") : t("dailySub30")} />
            <DailyArea data={daily} label={t("earned")} />
          </Card>
        </Item>

        <Item>
          <Card className="p-5">
            <SectionTitle title={t("weeklyTitle")} sub={t("weeklySub")}
              action={<div className="flex gap-3 text-[11.5px] font-medium text-ink-2">
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-brand-deep" />{t("earned")}</span>
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-brand/60" />{t("spent")}</span>
              </div>} />
            <WeeklyBars data={data.weekly} labels={{ earned: t("earned"), spent: t("spent") }} />
          </Card>
        </Item>

        <Item>
          <Card className="p-5">
            <SectionTitle title={t("heatTitle")} sub={t("heatSub")} />
            <HourHeatmap grid={data.hour_heatmap} />
          </Card>
        </Item>

        <Item><VolatilityCard v={data.volatility} /></Item>

        <Item><SafeToSpendWaterfall s={data} /></Item>

        <Item>
          <div className="grid gap-4 md:grid-cols-2">
            <TopCustomers rows={data.top_customers} />
            <Card className="p-5">
              <SectionTitle title={t("catTitle")} sub={t("catSub")} />
              {data.category_spend.length ? <CategoryDonut data={data.category_spend} totalLabel={t("total")} className="md:flex-col" /> : <p className="py-6 text-center text-sm text-muted">{t("noData")}</p>}
            </Card>
          </div>
        </Item>

        <Item><Upcoming rows={data.upcoming} /></Item>

        <Item><p className="pt-2 text-center text-[11px] text-muted">Concept demo · synthetic data · not an official Paytm product</p></Item>
      </Stagger>
      {planner}
    </div>
  );
}

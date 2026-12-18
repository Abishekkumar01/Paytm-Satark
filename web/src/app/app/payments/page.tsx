"use client";
import * as React from "react";
import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Search, X, ReceiptText } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type { Txn } from "@/lib/types";
import { useApp } from "@/components/providers";
import { Button, Card, EmptyState, ErrorState, Skeleton } from "@/components/ui/primitives";
import { TxnRow } from "@/components/payments/txn-row";
import { payDict } from "@/components/payments/i18n";
import { useT } from "@/lib/i18n";
import { cn, inr } from "@/lib/format";

type Filter = "all" | "in" | "out" | "pending" | "failed";
const FILTERS: Filter[] = ["all", "in", "out", "pending", "failed"];
const PAGE = 25;

const query = (f: Filter) =>
  f === "in" || f === "out" ? { direction: f } : f === "pending" || f === "failed" ? { status: f } : {};

function dayKey(iso: string) {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function PaymentsInner() {
  const t = useT(payDict);
  const { version } = useApp();
  const router = useRouter();
  const sp = useSearchParams();
  const initial = (FILTERS as string[]).includes(sp.get("filter") || "") ? (sp.get("filter") as Filter) : "all";
  const [filter, setFilter] = React.useState<Filter>(initial);
  const [q, setQ] = React.useState(sp.get("q") || "");
  const [dq, setDq] = React.useState(q);
  const [items, setItems] = React.useState<Txn[] | null>(null);
  const [total, setTotal] = React.useState(0);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [err, setErr] = React.useState<ApiError | null>(null);

  React.useEffect(() => { const id = setTimeout(() => setDq(q.trim()), 250); return () => clearTimeout(id); }, [q]);

  const load = React.useCallback(async () => {
    setErr(null); setItems(null);
    try {
      const r = await api.transactions({ ...query(filter), q: dq, limit: PAGE, offset: 0 });
      setItems(r.items); setTotal(r.total);
    } catch (e) { setErr(e instanceof ApiError ? e : new ApiError(0, "unknown", String(e), "ERR-WEB-UNKNOWN")); }
  }, [filter, dq]);

  React.useEffect(() => { load(); }, [load, version]);

  React.useEffect(() => {
    const p = new URLSearchParams();
    if (filter !== "all") p.set("filter", filter);
    if (dq) p.set("q", dq);
    router.replace("/app/payments" + (p.size ? "?" + p : ""), { scroll: false });
  }, [filter, dq, router]);

  const more = async () => {
    if (!items) return;
    setLoadingMore(true);
    try {
      const r = await api.transactions({ ...query(filter), q: dq, limit: PAGE, offset: items.length });
      setItems([...items, ...r.items]); setTotal(r.total);
    } catch (e) {
      const id = e instanceof ApiError ? e.errorId : "ERR-WEB-UNKNOWN";
      toast.error(e instanceof ApiError ? e.message : "Could not load more", { description: `Error ID: ${id}` });
    } finally { setLoadingMore(false); }
  };

  const groups = React.useMemo(() => {
    const g: { key: string; label: string; items: Txn[]; net: number }[] = [];
    if (!items) return g;
    const today = dayKey(new Date().toISOString());
    const yest = dayKey(new Date(Date.now() - 864e5).toISOString());
    for (const x of items) {
      const k = dayKey(x.created_at);
      let grp = g[g.length - 1];
      if (!grp || grp.key !== k) {
        const label = k === today ? t("today") : k === yest ? t("yesterday")
          : new Date(x.created_at).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
        grp = { key: k, label, items: [], net: 0 };
        g.push(grp);
      }
      grp.items.push(x);
      if (x.status === "success") grp.net += x.direction === "in" ? x.amount : -x.amount;
    }
    return g;
  }, [items, t]);

  return (
    <div className="space-y-5 pb-8">
      <header>
        <h1 className="text-[26px] font-extrabold tracking-tight text-ink">{t("title")}</h1>
        <p className="mt-1 text-[13.5px] text-muted">{t("sub")}</p>
      </header>

      <div className="sticky top-[calc(56px+env(safe-area-inset-top))] z-10 -mx-4 space-y-3 lg:top-0 bg-bg/90 px-4 pb-3 pt-1 backdrop-blur-md sm:-mx-0 sm:px-0">
        <label className="relative block">
          <span className="sr-only">{t("search")}</span>
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-muted" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")}
            className="h-12 w-full rounded-2xl border border-line bg-surface pl-11 pr-11 text-[14.5px] text-ink shadow-card outline-none placeholder:text-muted focus:border-brand/50 focus:ring-4 focus:ring-brand/10" />
          {q && (
            <button onClick={() => setQ("")} className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-xl text-muted hover:bg-ink/5" aria-label="Clear search">
              <X className="h-4 w-4" />
            </button>
          )}
        </label>
        <div className="scrollbar-none -mx-1 flex gap-2 overflow-x-auto px-1" role="tablist" aria-label="Filter payments">
          {FILTERS.map((f) => (
            <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
              className={cn("relative h-9 shrink-0 rounded-full px-4 text-[13px] font-semibold transition-colors",
                filter === f ? "text-white" : "border border-line bg-surface text-ink-2 hover:border-ink/20")}>
              {filter === f && <motion.span layoutId="pay-filter" className="absolute inset-0 rounded-full bg-brand-deep" transition={{ type: "spring", stiffness: 380, damping: 30 }} />}
              <span className="relative">{t(f)}</span>
            </button>
          ))}
        </div>
      </div>

      {err ? (
        <ErrorState message={err.message} errorId={err.errorId} onRetry={load} />
      ) : !items ? (
        <Card className="divide-y divide-line overflow-hidden">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3.5 px-4 py-3.5">
              <Skeleton className="h-11 w-11 rounded-2xl" />
              <div className="flex-1 space-y-2"><Skeleton className="h-3.5 w-2/5" /><Skeleton className="h-3 w-1/4" /></div>
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </Card>
      ) : items.length === 0 ? (
        <Card><EmptyState icon={<ReceiptText className="h-5 w-5" />} title={t("noneTitle")} sub={t("noneSub")} /></Card>
      ) : (
        <div className="space-y-5">
          <AnimatePresence initial={false}>
            {groups.map((g, gi) => (
              <motion.section key={g.key} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                transition={{ type: "spring", stiffness: 260, damping: 26, delay: Math.min(gi, 6) * 0.04 }}>
                <div className="mb-2 flex items-baseline justify-between px-1">
                  <h2 className="text-[12.5px] font-bold uppercase tracking-[0.08em] text-muted">{g.label}</h2>
                  {g.net !== 0 && (
                    <span className={cn("tnum text-[12.5px] font-semibold", g.net > 0 ? "text-ok" : "text-ink-2")}>
                      {g.net > 0 ? "+" : "−"}{inr(Math.abs(g.net))}
                    </span>
                  )}
                </div>
                <Card className="divide-y divide-line overflow-hidden p-1">
                  {g.items.map((x) => <TxnRow key={x.id} txn={x} href={`/app/payments/${x.id}`} />)}
                </Card>
              </motion.section>
            ))}
          </AnimatePresence>
          <div className="flex flex-col items-center gap-2 pt-1">
            <p className="tnum text-[12px] text-muted">{t("showing", { n: items.length, total })}</p>
            {items.length < total && (
              <Button variant="outline" onClick={more} loading={loadingMore}>{t("loadMore")}</Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function PaymentsPage() {
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-9 w-40" /><Skeleton className="h-12 w-full" /><Skeleton className="h-96 w-full" /></div>}>
      <PaymentsInner />
    </Suspense>
  );
}

"use client";
import * as React from "react";
import Link from "next/link";
import { FileCheck2, Inbox, ShieldAlert } from "lucide-react";
import type { Case } from "@/lib/types";
import { ApiError, api } from "@/lib/api";
import { useApp } from "@/components/providers";
import { useT } from "@/lib/i18n";
import { Card,EmptyState, ErrorState, Item, Segmented, Skeleton, Stagger } from "@/components/ui/primitives";
import { CaseCard } from "@/components/trust/case-card";
import { trustDict } from "@/components/trust/dict";

type Filter = "all" | "open" | "resolved";
const isOpen = (c: Case) => c.status !== "resolved" && c.status !== "rejected";

export default function CasesPage() {
  const t = useT(trustDict);
  const { version } = useApp();
  const [cases, setCases] = React.useState<Case[] | null>(null);
  const [err, setErr] = React.useState<ApiError | null>(null);
  const [filter, setFilter] = React.useState<Filter>("all");

  const load = React.useCallback(async () => {
    try {
      const cs = await api.cases();
      setCases([...cs].sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()));
      setErr(null);
    } catch (e) { setErr(e as ApiError); }
  }, []);
  React.useEffect(() => { load(); }, [load, version]);

  const list = (cases || []).filter((c) => (filter === "all" ? true : filter === "open" ? isOpen(c) : !isOpen(c)));
  const openN = (cases || []).filter(isOpen).length;
  const owed = (cases || []).filter(isOpen).reduce((s, c) => s + (c.rights?.compensation_accrued || 0), 0);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-5 sm:px-6 sm:py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-extrabold tracking-tight text-ink sm:text-[28px]">{t("cases_title")}</h1>
          <p className="mt-0.5 text-[13.5px] text-ink-2">{t("cases_sub")}</p>
        </div>
        <Segmented<Filter> value={filter} onChange={setFilter}
          options={[{ value: "all", label: t("f_all") }, { value: "open", label: t("f_open") }, { value: "resolved", label: t("f_resolved") }]} />
      </header>

      {cases && cases.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          <Card className="p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted">{t("cases_open_n")}</p>
            <p className="tnum mt-1 text-[22px] font-extrabold text-ink">{openN}</p>
          </Card>
          <Card className="p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted">{t("cases_owed")}</p>
            <p className={"tnum mt-1 text-[22px] font-extrabold " + (owed > 0 ? "text-danger" : "text-ink")}>₹{owed.toLocaleString("en-IN")}</p>
          </Card>
        </div>
      )}

      {err && !cases ? (
        <ErrorState message={err.message} errorId={err.errorId} onRetry={load} />
      ) : !cases ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[120px] rounded-[24px]" />)}</div>
      ) : list.length === 0 ? (
        <Card>
          <EmptyState icon={filter === "resolved" ? <FileCheck2 className="h-5 w-5" /> : <Inbox className="h-5 w-5" />}
            title={t(filter === "all" ? "cases_empty" : filter === "open" ? "cases_empty_open" : "cases_empty_resolved")}
            sub={t("cases_empty_sub")}
            action={<Link href="/app/shield" className="mt-2 inline-flex h-10 items-center gap-2 rounded-xl bg-brand/10 px-3.5 text-[13px] font-semibold text-brand-deep hover:bg-brand/15"><ShieldAlert className="h-4 w-4" aria-hidden />{t("cases_go_shield")}</Link>} />
        </Card>
      ) : (
        <Stagger key={filter} className="space-y-3">
          {list.map((c) => <Item key={c.id}><CaseCard c={c} href={`/app/cases/${c.id}`} /></Item>)}
        </Stagger>
      )}
      <p className="pt-2 text-center text-[11px] text-muted">{t("footer")}</p>
    </div>
  );
}

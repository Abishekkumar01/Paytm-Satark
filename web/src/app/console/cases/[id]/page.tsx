"use client";
// Case workspace: customer + txn (left), AI summary + words + timeline (centre), RBI clock + actions (right).
import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import { Button, Card, Skeleton } from "@/components/ui/primitives";
import { useConsole, useLoad } from "@/components/console/console-context";
import { ApiErrorView, CategoryChip, ChannelIcon, isOpen, PriorityBadge, StatusBadge } from "@/components/console/common";
import { ActionPanel, AiSummary, CaseHeaderMeta, CustomerCard, CustomerWords, RightsPanel, Timeline, TxnCard } from "@/components/console/workspace";
import { inr } from "@/lib/format";

export default function CaseWorkspacePage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(String(params?.id || "")).toUpperCase();
  const { version, bump } = useConsole();
  const { data: c, error, loading, reload } = useLoad(() => api.agentCase(id), [id, version]);

  return (
    <div>
      <Link href="/console/cases" className="mb-4 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden />Back to queue
      </Link>

      {loading && !c ? (
        <div aria-busy>
          <Skeleton className="mb-6 h-14 w-[480px] max-w-full" />
          <div className="grid gap-5 lg:grid-cols-[290px_1fr] xl:grid-cols-[290px_1fr_350px]">
            <div className="flex flex-col gap-4"><Skeleton className="h-56 rounded-[24px]" /><Skeleton className="h-72 rounded-[24px]" /></div>
            <div className="flex flex-col gap-4"><Skeleton className="h-40 rounded-[24px]" /><Skeleton className="h-32 rounded-[24px]" /><Skeleton className="h-64 rounded-[24px]" /></div>
            <div className="flex flex-col gap-4"><Skeleton className="h-72 rounded-[24px]" /><Skeleton className="h-96 rounded-[24px]" /></div>
          </div>
        </div>
      ) : error && !c ? (
        <ApiErrorView error={error} onRetry={() => reload()} />
      ) : c ? (
        <>
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[13px] font-bold text-ink-2">{c.id}</span>
                <StatusBadge status={c.status} />
                <PriorityBadge p={c.priority} />
                <CategoryChip category={c.category} />
                <ChannelIcon channel={c.channel} withLabel />
              </div>
              <h1 className="mt-2 text-[22px] font-bold leading-tight tracking-tight text-ink">{c.title}</h1>
              <div className="mt-1"><CaseHeaderMeta c={c} /></div>
            </div>
            <div className="flex items-center gap-3">
              {c.amount != null && (
                <Card className="px-4 py-2.5 text-right shadow-none">
                  <div className="text-[11px] font-semibold text-muted">Amount in dispute</div>
                  <div className="text-[18px] font-bold tnum">{inr(c.amount)}</div>
                </Card>
              )}
              <Button variant="ghost" size="icon" aria-label="Refresh case" onClick={() => reload()}><RefreshCw className="h-4 w-4" aria-hidden /></Button>
            </div>
          </div>

          <div className="grid items-start gap-5 lg:grid-cols-[290px_1fr] xl:grid-cols-[290px_1fr_350px]">
            <div className="flex flex-col gap-4">
              <CustomerCard customer={c.customer} userId={c.user_id} />
              <TxnCard txn={c.txn} txnId={c.txn_id} />
            </div>
            <div className="flex min-w-0 flex-col gap-4">
              <AiSummary text={c.ai_summary} />
              <CustomerWords text={c.description} channel={c.channel} at={c.created_at} />
              {c.resolution && (
                <Card className="border-ok/30 bg-ok/[.04] p-5">
                  <div className="text-[11.5px] font-bold uppercase tracking-[.08em] text-ok">Resolution</div>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink">{c.resolution}</p>
                </Card>
              )}
              <Timeline events={c.events} />
            </div>
            <div className="flex flex-col gap-4 lg:col-span-2 lg:grid lg:grid-cols-2 xl:col-span-1 xl:sticky xl:top-[88px] xl:flex">
              <RightsPanel rights={c.rights} open={isOpen(c.status)} />
              <ActionPanel c={c} onUpdated={() => { reload(true); bump(); }} />
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

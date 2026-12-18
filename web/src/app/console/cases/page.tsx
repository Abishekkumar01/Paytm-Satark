"use client";
// Queue: every customer's case, sorted by breach risk. New cases slide in and glow for 3 seconds.
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Filter, Inbox, Search, X } from "lucide-react";
import { api } from "@/lib/api";
import type { AgentCase, Case, CaseStatus } from "@/lib/types";
import { cn, inr, timeAgo } from "@/lib/format";
import { Card, EmptyState, Segmented, Skeleton } from "@/components/ui/primitives";
import { useConsole, useLoad } from "@/components/console/console-context";
import {
  ApiErrorView, byBreachRisk, CATEGORY_LABEL, CategoryChip, ChannelIcon, isOpen, PageHeader, PriorityBadge, SlaCell, STATUS_LABEL, StatusBadge,
} from "@/components/console/common";

type StatusFilter = "open" | "all" | CaseStatus;

export default function QueuePage() {
  return (
    <React.Suspense fallback={<QueueSkeleton />}>
      <Queue />
    </React.Suspense>
  );
}

function QueueSkeleton() {
  return (
    <div>
      <Skeleton className="mb-6 h-12 w-72" />
      <Card className="p-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="mb-2 h-12" />)}</Card>
    </div>
  );
}

function Queue() {
  const router = useRouter();
  const params = useSearchParams();
  const { version, freshIds } = useConsole();
  const [status, setStatus] = React.useState<StatusFilter>("open");
  const [priority, setPriority] = React.useState<"" | Case["priority"]>("");
  const [category, setCategory] = React.useState<"" | Case["category"]>("");
  const [q, setQ] = React.useState(params.get("q") || "");
  React.useEffect(() => { setQ(params.get("q") || ""); }, [params]);

  const serverStatus = status === "open" || status === "all" ? undefined : status;
  const { data, error, loading, reload } = useLoad(() => api.agentCases({ status: serverStatus, priority: priority || undefined }), [version, serverStatus, priority]);

  // Highlight cases that were not in the previous load (as well as ids pushed by the live socket).
  const prevIds = React.useRef<Set<string> | null>(null);
  const [newIds, setNewIds] = React.useState<string[]>([]);
  React.useEffect(() => {
    if (!data) return;
    const ids = new Set(data.map((c) => c.id));
    if (prevIds.current) {
      const added = data.filter((c) => !prevIds.current!.has(c.id)).map((c) => c.id);
      if (added.length) {
        setNewIds((n) => [...n, ...added]);
        const t = setTimeout(() => setNewIds((n) => n.filter((x) => !added.includes(x))), 3000);
        prevIds.current = ids;
        return () => clearTimeout(t);
      }
    }
    prevIds.current = ids;
  }, [data]);
  // Reset the baseline when the filter changes so a filter switch doesn't look like "new" cases.
  React.useEffect(() => { prevIds.current = null; }, [serverStatus, priority]);

  const rows = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data || [])
      .filter((c) => (status === "open" ? isOpen(c.status) : true))
      .filter((c) => (category ? c.category === category : true))
      .filter((c) => !needle || [c.id, c.title, c.customer?.name, c.customer?.business, c.user_id, c.txn_id].some((v) => v?.toLowerCase().includes(needle)))
      .sort(byBreachRisk);
  }, [data, status, category, q]);

  const counts = React.useMemo(() => {
    const d = data || [];
    return { open: d.filter((c) => isOpen(c.status)).length, overdue: d.filter((c) => isOpen(c.status) && (c.rights?.hours_left ?? 1) < 0).length };
  }, [data]);

  const highlight = new Set([...newIds, ...freshIds]);
  const filtersOn = status !== "open" || priority || category || q;

  return (
    <div>
      <PageHeader title="Queue"
        sub={data ? <><b className="text-ink-2">{counts.open}</b> open · <b className={counts.overdue ? "text-danger" : "text-ink-2"}>{counts.overdue}</b> past RBI TAT · sorted by breach risk</> : "Sorted by breach risk"} />

      <Card className="mb-4 flex flex-wrap items-center gap-3 p-3">
        <Segmented<StatusFilter> value={status === "open" || status === "all" ? status : "all"} onChange={setStatus}
          options={[{ value: "open", label: "Open" }, { value: "all", label: "All" }]} />
        <span className="hidden h-6 w-px bg-line md:block" aria-hidden />
        <Filter className="h-4 w-4 text-muted" aria-hidden />
        <Select label="Status" value={status === "open" || status === "all" ? "" : status} onChange={(v) => setStatus((v || "all") as StatusFilter)}
          options={(Object.keys(STATUS_LABEL) as CaseStatus[]).map((s) => ({ value: s, label: STATUS_LABEL[s] }))} />
        <Select label="Priority" value={priority} onChange={(v) => setPriority(v as typeof priority)}
          options={[{ value: "p1", label: "P1 · urgent" }, { value: "p2", label: "P2 · high" }, { value: "p3", label: "P3 · normal" }]} />
        <Select label="Category" value={category} onChange={(v) => setCategory(v as typeof category)}
          options={(Object.keys(CATEGORY_LABEL) as Case["category"][]).map((k) => ({ value: k, label: CATEGORY_LABEL[k] }))} />
        <div className="relative ml-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by id, customer, title" aria-label="Filter cases"
            className="h-9 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-[13px] outline-none focus:border-brand/50 focus:ring-4 focus:ring-brand/10" />
        </div>
        {filtersOn && (
          <button onClick={() => { setStatus("open"); setPriority(""); setCategory(""); setQ(""); }} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12.5px] font-semibold text-ink-2 hover:bg-ink/5">
            <X className="h-3.5 w-3.5" aria-hidden />Clear
          </button>
        )}
      </Card>

      {loading && !data ? (
        <Card className="p-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="mb-2 h-12" />)}</Card>
      ) : error && !data ? (
        <ApiErrorView error={error} onRetry={() => reload()} />
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] border-collapse text-left">
              <thead>
                <tr className="border-b border-line bg-surface-2 text-[11px] font-bold uppercase tracking-[.07em] text-muted">
                  {["Case", "Customer", "Title", "Category", "Via", "Amount", "Status", "Priority", "RBI SLA", "Updated"].map((h) => (
                    <th key={h} scope="col" className={cn("px-4 py-3 font-bold", h === "Amount" && "text-right")}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <AnimatePresence initial={false}>
                  {rows.map((c) => <Row key={c.id} c={c} fresh={highlight.has(c.id)} onOpen={() => router.push(`/console/cases/${c.id}`)} />)}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
          {!rows.length && <EmptyState icon={<Inbox className="h-5 w-5" />} title="No cases match" sub="Try clearing the filters." />}
        </Card>
      )}
    </div>
  );
}

function Row({ c, fresh, onOpen }: { c: AgentCase; fresh: boolean; onOpen: () => void }) {
  return (
    <motion.tr layout="position" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 26 }}
      onClick={onOpen} onKeyDown={(e) => { if (e.key === "Enter") onOpen(); }} tabIndex={0} aria-label={`Open case ${c.id}: ${c.title}`}
      className={cn("cursor-pointer border-b border-line/70 text-[13px] outline-none transition-colors duration-700 last:border-0 hover:bg-surface-2 focus-visible:bg-brand/[.05]",
        fresh && "bg-brand/[.09] hover:bg-brand/[.12]")}>
      <td className="px-4 py-3">
        <span className="flex items-center gap-2">
          {fresh && <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand opacity-70" /><span className="relative h-2 w-2 rounded-full bg-brand" /></span>}
          <Link href={`/console/cases/${c.id}`} onClick={(e) => e.stopPropagation()} className="font-mono text-[12.5px] font-semibold text-ink hover:text-brand">{c.id}</Link>
        </span>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-deep/[.08] text-[10.5px] font-bold text-brand-deep">{c.customer?.avatar_initials || c.user_id.slice(2, 4).toUpperCase()}</span>
          <span className="min-w-0 leading-tight">
            <span className="block max-w-[150px] truncate font-semibold text-ink">{c.customer?.name || c.user_id}</span>
            {c.customer?.business && <span className="block max-w-[150px] truncate text-[11.5px] text-muted">{c.customer.business}</span>}
          </span>
        </div>
      </td>
      <td className="max-w-[260px] px-4 py-3"><span className="line-clamp-1 font-medium text-ink">{c.title}</span></td>
      <td className="px-4 py-3"><CategoryChip category={c.category} /></td>
      <td className="px-4 py-3"><ChannelIcon channel={c.channel} /></td>
      <td className="px-4 py-3 text-right font-semibold tnum">{c.amount != null ? inr(c.amount) : <span className="text-muted">—</span>}</td>
      <td className="px-4 py-3"><StatusBadge status={c.status} /></td>
      <td className="px-4 py-3"><PriorityBadge p={c.priority} /></td>
      <td className="px-4 py-3"><SlaCell c={c} /></td>
      <td className="whitespace-nowrap px-4 py-3 text-[12.5px] text-muted">{timeAgo(c.updated_at)}</td>
    </motion.tr>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <label className="relative inline-flex items-center">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}
        className={cn("h-9 appearance-none rounded-xl border border-line bg-surface pl-3 pr-8 text-[13px] font-semibold outline-none focus:border-brand/50 focus:ring-4 focus:ring-brand/10",
          value ? "text-ink" : "text-ink-2")}>
        <option value="">{label}: any</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <svg className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-muted" viewBox="0 0 16 16" aria-hidden><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
    </label>
  );
}

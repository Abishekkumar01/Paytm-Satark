"use client";
// Audit & Errors: the append-only audit trail and the error log, searchable by ERR- / AUD- / REQ- id.
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, ChevronRight, Copy, FileSearch, RefreshCw, ScrollText, Search, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { AuditEvent } from "@/lib/types";
import { cn } from "@/lib/format";
import { Badge, Card, EmptyState, Segmented, Skeleton } from "@/components/ui/primitives";
import { useConsole, useLoad } from "@/components/console/console-context";
import { ApiErrorView, PageHeader } from "@/components/console/common";

const ACTIONS = [
  "chat.turn", "voice.turn", "case.created", "case.updated", "case.escalated", "scan.run", "goldenhour.started", "afford.checked",
  "credit.checked", "savings.goal.created", "savings.goal.updated", "policy.asked", "demo.reset", "client.error",
];

type ErrEntry = { id: string; ts: string; code: string; message: string; path: string; request_id: string; status?: number; trace?: string; raw: Record<string, unknown> };
const s = (v: unknown) => (v === undefined || v === null ? "" : String(v));
function normErr(r: Record<string, unknown>): ErrEntry {
  return {
    id: s(r.id || r.error_id), ts: s(r.ts || r.time || r.at), code: s(r.code), message: s(r.message), path: s(r.path || r.route),
    request_id: s(r.request_id), status: typeof r.status === "number" ? r.status : undefined, trace: s(r.trace || r.stack || r.traceback) || undefined, raw: r,
  };
}

const fmtTs = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso || "—";
  return d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "Asia/Kolkata" });
};

export default function AuditPage() {
  return (
    <React.Suspense fallback={<Skeleton className="h-96 rounded-[24px]" />}>
      <AuditInner />
    </React.Suspense>
  );
}

function AuditInner() {
  const params = useSearchParams();
  const router = useRouter();
  const { version } = useConsole();
  const initialQ = (params.get("q") || "").toUpperCase();
  const [tab, setTab] = React.useState<"audit" | "errors">(initialQ.startsWith("ERR-") ? "errors" : "audit");
  const [q, setQ] = React.useState(initialQ);
  const [action, setAction] = React.useState("");
  const [auto, setAuto] = React.useState(false);
  const [tick, setTick] = React.useState(0);

  React.useEffect(() => {
    const v = (params.get("q") || "").toUpperCase();
    setQ(v);
    if (v.startsWith("ERR-")) setTab("errors"); else if (v.startsWith("AUD-")) setTab("audit");
  }, [params]);

  React.useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => setTick((x) => x + 1), 5000);
    return () => clearInterval(t);
  }, [auto]);

  const audit = useLoad(() => api.audit({ limit: 200, action: action || undefined }), [version, action, tick]);
  const errors = useLoad(async () => (await api.errors(100)).map(normErr), [version, tick]);

  const needle = q.trim().toLowerCase();
  const auditRows = React.useMemo(() => (audit.data || []).filter((e) => !needle || [e.id, e.request_id, e.actor, e.action, e.entity_id, e.entity].some((v) => v?.toLowerCase().includes(needle))), [audit.data, needle]);
  const errRows = React.useMemo(() => (errors.data || []).filter((e) => !needle || [e.id, e.request_id, e.code, e.path, e.message].some((v) => v.toLowerCase().includes(needle))), [errors.data, needle]);

  // An exact id search jumps to the tab that holds the match.
  React.useEffect(() => {
    if (!needle) return;
    if (tab === "audit" && auditRows.length === 0 && errRows.length > 0) setTab("errors");
    else if (tab === "errors" && errRows.length === 0 && auditRows.length > 0) setTab("audit");
  }, [needle, auditRows.length, errRows.length, tab]);

  const exact = (id?: string) => !!needle && !!id && id.toLowerCase() === needle;
  const refresh = () => { audit.reload(); errors.reload(); };

  return (
    <div>
      <PageHeader title="Audit & errors" sub="Every state change, chat and voice turn is audited. Every 4xx/5xx carries an ERR- id the customer can quote."
        actions={
          <>
            <button role="switch" aria-checked={auto} onClick={() => setAuto((a) => !a)} className="inline-flex items-center gap-2 rounded-xl px-2 py-1.5 text-[12.5px] font-semibold text-ink-2 hover:bg-ink/5">
              <span className={cn("relative h-5 w-9 rounded-full transition-colors", auto ? "bg-ok" : "bg-ink/15")}>
                <motion.span layout transition={{ type: "spring", stiffness: 500, damping: 32 }} className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow", auto ? "right-0.5" : "left-0.5")} />
              </span>
              Auto-refresh 5s
            </button>
            <button onClick={refresh} aria-label="Refresh now" className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-surface text-ink-2 hover:bg-surface-2">
              <RefreshCw className={cn("h-4 w-4", (audit.loading || errors.loading) && "animate-spin")} aria-hidden />
            </button>
          </>
        } />

      <Card className="mb-4 flex flex-wrap items-center gap-3 p-3">
        <Segmented value={tab} onChange={setTab} options={[
          { value: "audit", label: <span className="inline-flex items-center gap-1.5"><ScrollText className="h-3.5 w-3.5" aria-hidden />Audit log{audit.data ? <span className="text-muted tnum">{auditRows.length}</span> : null}</span> },
          { value: "errors", label: <span className="inline-flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5" aria-hidden />Errors{errors.data ? <span className="text-muted tnum">{errRows.length}</span> : null}</span> },
        ]} />
        {tab === "audit" && (
          <label className="relative inline-flex items-center">
            <span className="sr-only">Filter by action</span>
            <select value={action} onChange={(e) => setAction(e.target.value)} aria-label="Filter by action"
              className="h-9 appearance-none rounded-xl border border-line bg-surface pl-3 pr-8 font-mono text-[12.5px] font-semibold text-ink outline-none focus:border-brand/50 focus:ring-4 focus:ring-brand/10">
              <option value="">all actions</option>
              {ACTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            <svg className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-muted" viewBox="0 0 16 16" aria-hidden><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </label>
        )}
        <form className="relative ml-auto w-full sm:w-[360px]" onSubmit={(e) => { e.preventDefault(); router.replace(q ? `/console/audit?q=${encodeURIComponent(q.trim())}` : "/console/audit"); }} role="search">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find by ERR-…, AUD-… or REQ-… id" aria-label="Find an entry by ERR, AUD or REQ id"
            className="h-9 w-full rounded-xl border border-line bg-surface pl-9 pr-8 font-mono text-[12.5px] outline-none focus:border-brand/50 focus:ring-4 focus:ring-brand/10" />
          {q && <button type="button" aria-label="Clear search" onClick={() => { setQ(""); router.replace("/console/audit"); }} className="absolute right-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-muted hover:bg-ink/5"><X className="h-3.5 w-3.5" /></button>}
        </form>
      </Card>

      {tab === "audit" ? (
        audit.loading && !audit.data ? <TableSkeleton /> : audit.error && !audit.data ? <ApiErrorView error={audit.error} onRetry={() => audit.reload()} /> : (
          <Card className="overflow-hidden p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] border-collapse text-left font-mono text-[12px]">
                <thead><tr className="border-b border-line bg-surface-2 font-sans text-[11px] font-bold uppercase tracking-[.07em] text-muted">
                  <th className="w-8 px-3 py-3" /><th className="px-3 py-3">Time (IST)</th><th className="px-3 py-3">Id</th><th className="px-3 py-3">Actor</th>
                  <th className="px-3 py-3">Action</th><th className="px-3 py-3">Entity</th><th className="px-3 py-3">Request id</th>
                </tr></thead>
                <tbody>{auditRows.map((e) => <AuditRow key={e.id} e={e} highlight={exact(e.id) || exact(e.request_id)} />)}</tbody>
              </table>
            </div>
            {!auditRows.length && <EmptyState icon={<FileSearch className="h-5 w-5" />} title={needle ? `No audit entry matches “${q}”` : "No audit events yet"} sub={needle ? "Check the Errors tab, or clear the search." : undefined} />}
          </Card>
        )
      ) : errors.loading && !errors.data ? <TableSkeleton /> : errors.error && !errors.data ? <ApiErrorView error={errors.error} onRetry={() => errors.reload()} /> : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-left font-mono text-[12px]">
              <thead><tr className="border-b border-line bg-surface-2 font-sans text-[11px] font-bold uppercase tracking-[.07em] text-muted">
                <th className="w-8 px-3 py-3" /><th className="px-3 py-3">Error id</th><th className="px-3 py-3">Time (IST)</th><th className="px-3 py-3">Code</th>
                <th className="px-3 py-3">Message</th><th className="px-3 py-3">Path</th><th className="px-3 py-3">Request id</th>
              </tr></thead>
              <tbody>{errRows.map((e, i) => <ErrRow key={e.id || i} e={e} highlight={exact(e.id) || exact(e.request_id)} />)}</tbody>
            </table>
          </div>
          {!errRows.length && <EmptyState icon={<FileSearch className="h-5 w-5" />} title={needle ? `No error matches “${q}”` : "No errors logged. Clean run."} sub={needle ? "Check the Audit tab, or clear the search." : undefined} />}
        </Card>
      )}
    </div>
  );
}

function TableSkeleton() {
  return <Card className="p-4">{Array.from({ length: 10 }).map((_, i) => <Skeleton key={i} className="mb-2 h-9" />)}</Card>;
}

function IdCell({ id }: { id?: string }) {
  if (!id) return <span className="text-muted">—</span>;
  return (
    <span className="group inline-flex items-center gap-1 whitespace-nowrap">
      {id}
      <button aria-label={`Copy ${id}`} onClick={(ev) => { ev.stopPropagation(); navigator.clipboard?.writeText(id).then(() => toast.success("Copied " + id)).catch(() => undefined); }}
        className="grid h-5 w-5 place-items-center rounded text-muted opacity-0 hover:bg-ink/5 hover:text-ink focus:opacity-100 group-hover:opacity-100"><Copy className="h-3 w-3" aria-hidden /></button>
    </span>
  );
}

function useAutoOpen(highlight: boolean) {
  const [open, setOpen] = React.useState(highlight);
  const ref = React.useRef<HTMLTableRowElement>(null);
  React.useEffect(() => {
    if (highlight) { setOpen(true); ref.current?.scrollIntoView({ block: "center", behavior: "smooth" }); }
  }, [highlight]);
  return { open, setOpen, ref };
}

const actionTone = (a: string) => (a.startsWith("case.") ? "brand" : a.startsWith("goldenhour") || a === "client.error" ? "danger" : a.endsWith(".turn") ? "violet" : a === "scan.run" ? "warn" : "neutral") as "brand" | "danger" | "violet" | "warn" | "neutral";

function AuditRow({ e, highlight }: { e: AuditEvent; highlight: boolean }) {
  const { open, setOpen, ref } = useAutoOpen(highlight);
  return (
    <>
      <tr ref={ref} onClick={() => setOpen(!open)} tabIndex={0} onKeyDown={(k) => { if (k.key === "Enter") setOpen(!open); }} aria-expanded={open}
        className={cn("cursor-pointer border-b border-line/70 outline-none hover:bg-surface-2 focus-visible:bg-brand/[.05]", highlight && "bg-brand/[.08] hover:bg-brand/[.1]")}>
        <td className="px-3 py-2.5"><ChevronRight className={cn("h-3.5 w-3.5 text-muted transition-transform", open && "rotate-90")} aria-hidden /></td>
        <td className="whitespace-nowrap px-3 py-2.5 text-ink-2">{fmtTs(e.ts)}</td>
        <td className="px-3 py-2.5 font-semibold text-ink"><IdCell id={e.id} /></td>
        <td className="px-3 py-2.5 text-ink-2">{e.actor}</td>
        <td className="px-3 py-2.5"><Badge tone={actionTone(e.action)} className="font-mono font-semibold">{e.action}</Badge></td>
        <td className="px-3 py-2.5 text-ink-2">{e.entity ? `${e.entity}${e.entity_id ? ":" + e.entity_id : ""}` : "—"}</td>
        <td className="px-3 py-2.5 text-ink-2"><IdCell id={e.request_id} /></td>
      </tr>
      <AnimatePresence initial={false}>
        {open && (
          <tr className="border-b border-line/70 bg-surface-2">
            <td colSpan={7} className="p-0">
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                <pre className="m-3 max-h-80 overflow-auto rounded-xl bg-ink p-4 text-[11.5px] leading-relaxed text-[#d7e3f4]">{JSON.stringify(e.details ?? {}, null, 2)}</pre>
              </motion.div>
            </td>
          </tr>
        )}
      </AnimatePresence>
    </>
  );
}

function ErrRow({ e, highlight }: { e: ErrEntry; highlight: boolean }) {
  const { open, setOpen, ref } = useAutoOpen(highlight);
  const server = (e.status ?? 0) >= 500 || e.code === "internal";
  return (
    <>
      <tr ref={ref} onClick={() => setOpen(!open)} tabIndex={0} onKeyDown={(k) => { if (k.key === "Enter") setOpen(!open); }} aria-expanded={open}
        className={cn("cursor-pointer border-b border-line/70 outline-none hover:bg-surface-2 focus-visible:bg-brand/[.05]", highlight && "bg-danger/[.07] hover:bg-danger/[.09]")}>
        <td className="px-3 py-2.5"><ChevronRight className={cn("h-3.5 w-3.5 text-muted transition-transform", open && "rotate-90")} aria-hidden /></td>
        <td className="px-3 py-2.5 font-semibold text-ink"><IdCell id={e.id} /></td>
        <td className="whitespace-nowrap px-3 py-2.5 text-ink-2">{fmtTs(e.ts)}</td>
        <td className="px-3 py-2.5"><Badge tone={server ? "danger" : "warn"} className="font-mono">{e.status ? `${e.status} ` : ""}{e.code || "error"}</Badge></td>
        <td className="max-w-[360px] px-3 py-2.5 font-sans text-[12.5px] text-ink"><span className="line-clamp-1">{e.message}</span></td>
        <td className="max-w-[200px] truncate px-3 py-2.5 text-ink-2">{e.path || "—"}</td>
        <td className="px-3 py-2.5 text-ink-2"><IdCell id={e.request_id} /></td>
      </tr>
      <AnimatePresence initial={false}>
        {open && (
          <tr className="border-b border-line/70 bg-surface-2">
            <td colSpan={7} className="p-0">
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                <div className="m-3 flex flex-col gap-2">
                  <p className="font-sans text-[13px] text-ink">{e.message}</p>
                  <pre className="max-h-96 overflow-auto rounded-xl bg-ink p-4 text-[11.5px] leading-relaxed text-[#f3d0d0]">{e.trace || JSON.stringify(e.raw, null, 2)}</pre>
                </div>
              </motion.div>
            </td>
          </tr>
        )}
      </AnimatePresence>
    </>
  );
}

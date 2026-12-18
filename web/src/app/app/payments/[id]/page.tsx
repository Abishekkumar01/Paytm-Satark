"use client";
import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { motion } from "motion/react";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, Copy, Check, MessageCircle, Siren, ShieldAlert, FileText, Info, ChevronRight } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { Txn } from "@/lib/types";
import { useApp } from "@/components/providers";
import { useSaathi } from "@/components/saathi/saathi-provider";
import { Badge, Button, Card, CountUp, ErrorState, SectionTitle, Skeleton, toneFor } from "@/components/ui/primitives";
import { RightsClockCard } from "@/components/trust/rights-clock";
import { StatusTimeline } from "@/components/payments/status-timeline";
import { avatarTone, initials } from "@/components/payments/txn-row";
import { payDict } from "@/components/payments/i18n";
import { useT } from "@/lib/i18n";
import { cn, fmtDate, inr } from "@/lib/format";

const spring = { type: "spring" as const, stiffness: 260, damping: 26 };

function CopyField({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  const t = useT(payDict);
  const [done, setDone] = React.useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1400); } catch { /* clipboard blocked */ }
  };
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <span className="text-[13px] text-muted">{label}</span>
      <span className="flex min-w-0 items-center gap-1.5">
        <span className={cn("truncate text-[13.5px] font-semibold text-ink", mono && "tnum font-mono text-[12.5px]")}>{value}</span>
        <button onClick={copy} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-ink/5 hover:text-ink" aria-label={`${t("copy")} ${label}`}>
          {done ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
      </span>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <span className="text-[13px] text-muted">{label}</span>
      <span className="text-right text-[13.5px] font-semibold text-ink">{children}</span>
    </div>
  );
}

export default function PaymentDetailPage() {
  const t = useT(payDict);
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { version, bump } = useApp();
  const saathi = useSaathi();
  const [txn, setTxn] = React.useState<Txn | null>(null);
  const [err, setErr] = React.useState<ApiError | null>(null);
  const [raising, setRaising] = React.useState(false);

  const load = React.useCallback(async () => {
    setErr(null);
    try { setTxn(await api.transaction(id)); }
    catch (e) { setErr(e instanceof ApiError ? e : new ApiError(0, "unknown", String(e), "ERR-WEB-UNKNOWN")); }
  }, [id]);
  React.useEffect(() => { load(); }, [load, version]);

  const back = (
    <Link href="/app/payments" className="inline-flex h-10 items-center gap-1 rounded-xl pr-3 text-[13.5px] font-semibold text-ink-2 hover:text-ink">
      <ChevronLeft className="h-4.5 w-4.5" />{t("back")}
    </Link>
  );

  if (err) return <div className="space-y-4">{back}<ErrorState message={err.status === 404 ? t("notFound") : err.message} errorId={err.errorId} onRetry={load} /></div>;
  if (!txn) return (
    <div className="space-y-4">{back}
      <Skeleton className="h-56 w-full rounded-[28px]" /><Skeleton className="h-44 w-full" /><Skeleton className="h-52 w-full" />
    </div>
  );

  const isIn = txn.direction === "in";
  const danger = txn.risk?.level === "danger";
  const canComplain = !txn.case_id && ((txn.status === "failed" && txn.debited) || txn.status === "pending");
  const amountTxt = inr(txn.amount);

  const raise = async () => {
    setRaising(true);
    try {
      const category = txn.status === "pending" && isIn ? "pending_receipt" : "failed_debit";
      const description = t(category === "failed_debit" ? "descFailed" : "descPending", { amount: amountTxt, name: txn.counterparty });
      const c = await api.createCase({ txn_id: txn.id, category, description, channel: "app" });
      // The API is idempotent: an existing open case for this txn comes back as-is. Either way, take her to it.
      const existed = Date.now() - new Date(c.created_at).getTime() > 60_000;
      toast.success(t(existed ? "caseExisting" : "caseRaised", { id: c.id }));
      bump();
      router.push(`/app/cases/${c.id}`);
    } catch (e) {
      const ae = e instanceof ApiError ? e : null;
      toast.error(ae?.message || "Could not raise the complaint", { description: `Error ID: ${ae?.errorId || "ERR-WEB-UNKNOWN"}` });
    } finally { setRaising(false); }
  };
  const ask = () => saathi.ask(`Tell me about my ${amountTxt} payment ${isIn ? "from" : "to"} ${txn.counterparty}`);

  return (
    <div className="space-y-5 pb-10">
      {back}

      {/* Hero */}
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
        <Card className={cn("relative overflow-hidden rounded-[28px] p-6 text-center", danger && "border-danger/30")}>
          <div className="paper pointer-events-none absolute inset-0 opacity-60" aria-hidden />
          <div className={cn("pointer-events-none absolute -top-24 left-1/2 h-48 w-72 -translate-x-1/2 rounded-full blur-3xl",
            danger ? "bg-danger/10" : txn.status === "failed" ? "bg-warn/10" : isIn ? "bg-ok/10" : "bg-brand/10")} aria-hidden />
          <div className="relative flex flex-col items-center">
            <div className={cn("mb-3 grid h-14 w-14 place-items-center rounded-[20px] text-[16px] font-bold", danger ? "bg-danger/10 text-danger" : avatarTone(txn.counterparty))}>
              {danger ? <ShieldAlert className="h-6 w-6" /> : initials(txn.counterparty)}
            </div>
            <p className="flex items-center gap-1 text-[13px] font-medium text-muted">
              {isIn ? <ArrowDownLeft className="h-3.5 w-3.5 text-ok" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
              {isIn ? t("from") : t("to")}
            </p>
            <h1 className="mt-0.5 text-[18px] font-bold tracking-tight text-ink">{txn.counterparty}</h1>
            <p className={cn("mt-3 text-[44px] font-extrabold leading-none tracking-tight",
              txn.status === "failed" && !txn.debited ? "text-muted line-through decoration-2" : isIn ? "text-ok" : "text-ink")}>
              <span className="mr-1 align-top text-[26px] font-bold">{isIn ? "+" : "−"}</span>
              <CountUp value={txn.amount} />
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Badge tone={toneFor.txn(txn.status)} dot>{t(`st_${txn.status}` as "st_success")}</Badge>
              {danger && <Badge tone="danger"><ShieldAlert className="h-3 w-3" />{t("risk_danger")}</Badge>}
              {txn.risk?.level === "caution" && <Badge tone="warn">{t("risk_caution")}</Badge>}
              <Badge tone="neutral">{txn.rail}</Badge>
            </div>
            <p className="tnum mt-3 text-[12.5px] text-muted">{fmtDate(txn.created_at, true)}</p>
          </div>
        </Card>
      </motion.div>

      {/* Risk */}
      {txn.risk && txn.risk.level !== "none" && (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.05 }}>
          <Card className={cn("p-5", danger ? "border-danger/25 bg-danger/[.03]" : "border-warn/25 bg-warn/[.03]")}>
            <div className="flex items-start gap-3">
              <div className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-2xl", danger ? "bg-danger/10 text-danger" : "bg-warn/12 text-warn")}>
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-[15px] font-bold text-ink">{t("riskTitle")}</h2>
                <p className={cn("mt-0.5 text-[13.5px] font-semibold", danger ? "text-danger" : "text-[#a86e00]")}>{danger ? t("riskDanger") : t("riskCaution")}</p>
                <ul className="mt-3 space-y-2">
                  {txn.risk.reasons.map((r, i) => (
                    <li key={i} className="flex gap-2 text-[13.5px] text-ink-2">
                      <span className={cn("mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full", danger ? "bg-danger" : "bg-warn")} aria-hidden />{r}
                    </li>
                  ))}
                </ul>
                {txn.note && (
                  <Link href={`/app/shield?text=${encodeURIComponent(txn.note)}`} className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-brand-deep hover:underline">
                    Scam X-Ray “{txn.note}”<ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            </div>
          </Card>
        </motion.div>
      )}

      {/* Rights */}
      {txn.rights ? (
        <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.08 }} data-saathi-target="rights-alert">
          <SectionTitle title={t("rightsTitle")} />
          <RightsClockCard rights={txn.rights} txn={txn} />
        </motion.section>
      ) : txn.status === "failed" && !txn.debited ? (
        <Card className="flex items-start gap-3 p-4">
          <Info className="mt-0.5 h-4.5 w-4.5 shrink-0 text-brand" />
          <p className="text-[13.5px] text-ink-2">{t("noDebit")}</p>
        </Card>
      ) : null}

      {/* Actions */}
      <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.11 }}>
        <SectionTitle title={t("actions")} />
        <div className="grid gap-2.5 sm:grid-cols-2">
          {txn.case_id ? (
            <Button variant="primary" size="lg" className="sm:col-span-2" onClick={() => router.push(`/app/cases/${txn.case_id}`)}>
              <FileText className="h-4.5 w-4.5" />{t("viewCase", { id: txn.case_id })}
            </Button>
          ) : canComplain ? (
            <Button variant="primary" size="lg" className="sm:col-span-2" onClick={raise} loading={raising}>
              <FileText className="h-4.5 w-4.5" />{t("raise")}
            </Button>
          ) : null}
          <Button variant="soft" size="lg" onClick={ask}><MessageCircle className="h-4.5 w-4.5" />{t("ask")}</Button>
          <Button variant="outline" size="lg" className="border-danger/30 text-danger hover:bg-danger/5" onClick={() => router.push("/app/shield/golden-hour")}>
            <Siren className="h-4.5 w-4.5" />{t("fraud")}
          </Button>
        </div>
      </motion.section>

      {/* Timeline + details */}
      <div className="grid gap-5 md:grid-cols-2">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.14 }}>
          <Card className="h-full p-5">
            <SectionTitle title={t("timeline")} />
            <StatusTimeline txn={txn} />
          </Card>
        </motion.div>
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.17 }}>
          <Card className="h-full px-5 py-2">
            <div className="divide-y divide-line">
              <CopyField label={t("utr")} value={txn.utr} mono />
              <CopyField label={t("txnId")} value={txn.id} mono />
              <Row label={t("vpa")}><span className="font-mono text-[12.5px]">{txn.counterparty_vpa_masked}</span></Row>
              <Row label={t("rail")}>{txn.rail}</Row>
              <Row label={t("category")}>{txn.category}</Row>
              <Row label={t("when")}><span className="tnum">{fmtDate(txn.created_at, true)}</span></Row>
              {txn.note && <Row label={t("note")}><span className="line-clamp-2 max-w-[180px]">{txn.note}</span></Row>}
            </div>
          </Card>
        </motion.div>
      </div>
    </div>
  );
}

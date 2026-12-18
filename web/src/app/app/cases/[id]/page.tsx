"use client";
import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { ArrowLeft, ArrowUpRight, Info, MessageCircleQuestion, Scale, Sparkles, Compass } from "lucide-react";
import type { Case } from "@/lib/types";
import { ApiError, api } from "@/lib/api";
import { cn, fmtDate, inr } from "@/lib/format";
import { useApp } from "@/components/providers";
import { useSaathi } from "@/components/saathi/saathi-provider";
import { useT } from "@/lib/i18n";
import { Badge, Button, Card, ErrorState, Skeleton, toneFor } from "@/components/ui/primitives";
import { TrustReceiptView } from "@/components/ui/trust-receipt";
import { RightsClockCard } from "@/components/trust/rights-clock";
import { CaseTimeline, statusKey } from "@/components/trust/case-timeline";
import { trustDict, type TrustKey } from "@/components/trust/dict";

export default function CaseDetailPage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(String(params?.id || ""));
  const t = useT(trustDict);
  const { version } = useApp();
  const saathi = useSaathi();
  const [c, setC] = React.useState<Case | null>(null);
  const [err, setErr] = React.useState<ApiError | null>(null);
  const [escalating, setEscalating] = React.useState(false);
  const [notice, setNotice] = React.useState<{ message: string; errorId?: string } | null>(null);
  const prevStatus = React.useRef<string | null>(null);

  const load = React.useCallback(async () => {
    if (!id) return;
    try {
      const x = await api.case(id);
      if (prevStatus.current && prevStatus.current !== x.status) {
        toast(t("cd_live_update", { status: t(statusKey(x.status)) }), { icon: "•" });
      }
      prevStatus.current = x.status;
      setC(x); setErr(null);
    } catch (e) { setErr(e as ApiError); }
  }, [id, t]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  React.useEffect(() => { load(); }, [id, version]);

  const escalate = async () => {
    if (!c) return;
    setEscalating(true); setNotice(null);
    try {
      const x = await api.escalate(c.id, "Customer requested escalation to RBI Ombudsman");
      prevStatus.current = x.status; setC(x);
      toast.success(t("cd_escalated_ok"));
    } catch (e) {
      const er = e as ApiError;
      if (er.status === 409) setNotice({ message: er.message });
      else toast.error(er.message || t("err_generic"), { description: er.errorId ? `Error ID: ${er.errorId}` : undefined });
    } finally { setEscalating(false); }
  };

  // A complaint that no longer exists (e.g. data refreshed): quietly go back to the list.
  const router = useRouter();
  React.useEffect(() => {
    if (err?.status === 404 && !c) { toast(t("cd_not_found")); router.replace("/app/cases"); }
  }, [err, c, router, t]);

  if (err && !c) {
    if (err.status === 404) return <div className="mx-auto w-full max-w-3xl px-4 py-6"><Skeleton className="h-40 w-full" /></div>;
    return (
      <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6 sm:px-6">
        <BackLink label={t("cd_back")} />
        <ErrorState message={err.status === 404 ? t("cd_not_found") : err.message} errorId={err.errorId} onRetry={load} />
      </div>
    );
  }
  if (!c) {
    return (
      <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6 sm:px-6">
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-32 rounded-[24px]" />
        <Skeleton className="h-64 rounded-[24px]" />
        <Skeleton className="h-80 rounded-[24px]" />
      </div>
    );
  }

  const closed = c.status === "resolved" || c.status === "rejected";
  const canEscalate = !closed && c.status !== "escalated";

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 px-4 py-5 sm:px-6 sm:py-8">
      <BackLink label={t("cd_back")} />

      {/* Header */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted">
              <span className="tnum font-bold text-ink-2">{c.id}</span>
              <span aria-hidden>·</span>
              <span>{t("cd_opened", { date: fmtDate(c.created_at, true) })}</span>
              <span aria-hidden>·</span>
              <span>{t(("ch_" + c.channel) as TrustKey)}</span>
            </div>
            <h1 className="mt-1 text-[21px] font-extrabold leading-snug tracking-tight text-ink sm:text-[24px]">{c.title}</h1>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <AnimatePresence mode="popLayout">
                <motion.span key={c.status} initial={{ opacity: 0, y: -6, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6 }}
                  transition={{ type: "spring", stiffness: 300, damping: 22 }}>
                  <Badge tone={toneFor.case(c.status)} dot>{t(statusKey(c.status))}</Badge>
                </motion.span>
              </AnimatePresence>
              <Badge tone={c.priority === "p1" ? "danger" : c.priority === "p2" ? "warn" : "neutral"}>{c.priority.toUpperCase()}</Badge>
              {c.txn_id && (
                <Link href={`/app/payments/${c.txn_id}`} className="inline-flex items-center gap-1 rounded-full bg-ink/[.05] px-2.5 py-1 text-[11.5px] font-semibold text-ink-2 hover:bg-ink/[.08]">
                  {c.txn_id}<ArrowUpRight className="h-3 w-3" aria-hidden />
                </Link>
              )}
            </div>
          </div>
          {c.amount != null && (
            <div className="text-right">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted">{t("cd_amount")}</p>
              <p className="tnum text-[26px] font-extrabold text-ink">{inr(c.amount)}</p>
            </div>
          )}
        </div>
        {c.description && <p className="mt-3 text-[13.5px] leading-relaxed text-ink-2">{c.description}</p>}
        {c.resolution && (
          <p className="mt-3 rounded-2xl bg-ok/[.07] px-3.5 py-2.5 text-[13px] text-ink"><b className="text-ok">{t("cd_resolution")}:</b> {c.resolution}</p>
        )}
      </Card>

      <div className="grid gap-5 2xl:grid-cols-[1.1fr_1fr]">
        <div className="space-y-5">
          {c.rights && <RightsClockCard rights={c.rights} />}

          <Card className="p-5 sm:p-6">
            <h2 className="mb-4 text-[15px] font-bold text-ink">{t("tl_title")}</h2>
            <CaseTimeline c={c} />
          </Card>
        </div>

        <div className="space-y-5">
          {/* What happens next */}
          <motion.div key={c.status} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            className="rounded-[24px] border border-brand/20 bg-gradient-to-br from-brand/[.07] to-transparent p-5">
            <p className="mb-1.5 flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-brand-deep"><Compass className="h-4 w-4" aria-hidden />{t("cd_next")}</p>
            <p className="text-[14px] leading-relaxed text-ink">{t(("next_" + c.status) as TrustKey)}</p>
          </motion.div>

          {c.ai_summary && (
            <Card className="p-5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-[13px] font-bold text-ink">{t("cd_summary")}</p>
                <Badge tone="violet"><Sparkles className="h-3 w-3" aria-hidden />{t("ai_assisted")}</Badge>
              </div>
              <p className="text-[13px] leading-relaxed text-ink-2">{c.ai_summary}</p>
            </Card>
          )}

          {/* Actions */}
          <Card className="space-y-3 p-5">
            <p className="text-[13px] font-bold text-ink">{t("cd_actions")}</p>
            {canEscalate && (
              <Button variant="primary" className="w-full" loading={escalating} onClick={escalate}>
                <Scale className="h-4 w-4" aria-hidden />{t("cd_escalate")}
              </Button>
            )}
            <AnimatePresence>
              {notice && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden" role="status">
                  <div className="flex gap-2.5 rounded-2xl border border-warn/25 bg-warn/[.08] p-3.5 text-[13px] text-ink">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden />
                    <div>
                      <p className="font-semibold">{t("cd_not_yet")}</p>
                      <p className="mt-0.5 text-ink-2">{notice.message}</p>
                      {c.rights?.ombudsman.eligible_from && (
                        <p className="mt-1 text-[12px] text-muted">{t("rc_omb_from", { date: fmtDate(c.rights.ombudsman.eligible_from) })}</p>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            <Button variant="soft" className="w-full" onClick={() => saathi.ask(`What is happening with my complaint ${c.id}?`)}>
              <MessageCircleQuestion className="h-4 w-4" aria-hidden />{t("cd_ask")}
            </Button>
            {!canEscalate && c.status === "escalated" && <p className={cn("text-center text-[12px] text-muted")}>{t("cd_already_escalated")}</p>}
          </Card>

          {c.receipt && <TrustReceiptView receipt={c.receipt} />}
        </div>
      </div>
      <p className="pt-2 text-center text-[11px] text-muted">{t("footer")}</p>
    </div>
  );
}

function BackLink({ label }: { label: string }) {
  return (
    <Link href="/app/cases" className="inline-flex min-h-9 items-center gap-1.5 rounded-xl text-[13px] font-semibold text-ink-2 hover:text-ink">
      <ArrowLeft className="h-4 w-4" aria-hidden />{label}
    </Link>
  );
}

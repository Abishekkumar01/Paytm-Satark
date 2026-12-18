"use client";
// Afford planner sheet: big rupee input, purpose, a "by when" picker (defaults to this Friday) → api.afford → AffordResultView.
import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Calculator, IndianRupee } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type { AffordResult } from "@/lib/types";
import { cn } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Button, Skeleton } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { AffordResultView } from "./afford-result";
import { moneyDict } from "./i18n";

const iso = (d: Date) => {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, "0"), dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
};
const addDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
const nextFriday = () => { const d = new Date(); const diff = (5 - d.getDay() + 7) % 7 || 7; d.setDate(d.getDate() + diff); return d; };

export function AffordPlanner({ open, onOpenChange, initialAmount, initialPurpose }: {
  open: boolean; onOpenChange: (o: boolean) => void; initialAmount?: number; initialPurpose?: string;
}) {
  const t = useT(moneyDict);
  const [amount, setAmount] = React.useState(initialAmount ? String(initialAmount) : "");
  const [purpose, setPurpose] = React.useState(initialPurpose || "");
  const [by, setBy] = React.useState(iso(nextFriday()));
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<AffordResult | null>(null);
  const autoRan = React.useRef(false);

  React.useEffect(() => {
    if (initialAmount) setAmount(String(initialAmount));
    if (initialPurpose) setPurpose(initialPurpose);
  }, [initialAmount, initialPurpose]);

  const amt = Number(amount.replace(/[^\d]/g, "")) || 0;
  const pretty = amt ? amt.toLocaleString("en-IN") : "";

  const run = React.useCallback(async (a: number, p: string, d: string) => {
    if (!a) { toast.error(t("afEnter")); return; }
    setBusy(true);
    try {
      setResult(await api.afford({ amount: a, purpose: p || undefined, by_date: d }));
    } catch (e) {
      const err = e as ApiError;
      toast.error(err.message || "Request failed", { description: err.errorId ? `Error ID: ${err.errorId}` : undefined });
    } finally { setBusy(false); }
  }, [t]);

  // Deep link with an amount (?sheet=afford&amount=5000) → check straight away.
  React.useEffect(() => {
    if (open && initialAmount && !autoRan.current) { autoRan.current = true; run(initialAmount, initialPurpose || "", by); }
    if (!open) autoRan.current = false;
  }, [open, initialAmount, initialPurpose, by, run]);

  const quick = [
    { label: t("afTomorrow"), d: iso(addDays(1)) },
    { label: t("afFriday"), d: iso(nextFriday()) },
    { label: t("afWeek"), d: iso(addDays(7)) },
  ];

  return (
    <Sheet open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setResult(null); }} title={t("afTitle")} description={t("afSub")}>
      <AnimatePresence mode="wait" initial={false}>
        {result && !busy ? (
          <motion.div key="res" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} className="space-y-4 pb-2 pt-1">
            <AffordResultView result={result} />
            <Button variant="outline" className="w-full" onClick={() => setResult(null)}>{t("afAgain")}</Button>
          </motion.div>
        ) : busy ? (
          <motion.div key="busy" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3 pb-4 pt-2" aria-busy>
            <Skeleton className="h-20" /><div className="grid grid-cols-2 gap-2.5"><Skeleton className="h-20" /><Skeleton className="h-20" /></div><Skeleton className="h-16" />
          </motion.div>
        ) : (
          <motion.form key="form" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }}
            onSubmit={(e) => { e.preventDefault(); run(amt, purpose, by); }} className="space-y-5 pb-2 pt-2">
            <label className="block">
              <span className="text-[12px] font-semibold uppercase tracking-wider text-muted">{t("afAmount")}</span>
              <div className="mt-2 flex items-center gap-1 rounded-[22px] border border-line bg-surface px-4 py-3 focus-within:border-brand">
                <IndianRupee className="h-7 w-7 text-ink-2" aria-hidden />
                <input inputMode="numeric" autoFocus value={pretty} onChange={(e) => setAmount(e.target.value)} placeholder="5,000" aria-label={t("afAmount")}
                  className="tnum w-full bg-transparent text-[34px] font-bold tracking-tight text-ink outline-none placeholder:text-ink/20" />
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {[1000, 2000, 5000, 10000].map((q) => (
                  <button key={q} type="button" onClick={() => setAmount(String(q))}
                    className={cn("rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition-colors",
                      amt === q ? "border-brand-deep bg-brand-deep text-white" : "border-line bg-surface text-ink-2 hover:bg-surface-2")}>
                    ₹{q.toLocaleString("en-IN")}
                  </button>
                ))}
              </div>
            </label>
            <label className="block">
              <span className="text-[12px] font-semibold uppercase tracking-wider text-muted">{t("afPurpose")}</span>
              <input value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder={t("afPurposePh")}
                className="mt-2 h-12 w-full rounded-[14px] border border-line bg-surface px-4 text-[15px] outline-none focus:border-brand" />
            </label>
            <div>
              <span className="text-[12px] font-semibold uppercase tracking-wider text-muted">{t("afBy")}</span>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {quick.map((q) => (
                  <button key={q.label} type="button" onClick={() => setBy(q.d)} aria-pressed={by === q.d}
                    className={cn("h-10 rounded-xl border px-3.5 text-[13px] font-semibold transition-colors",
                      by === q.d ? "border-brand bg-brand/10 text-brand-deep" : "border-line bg-surface text-ink-2 hover:bg-surface-2")}>
                    {q.label}
                  </button>
                ))}
                <input type="date" value={by} min={iso(new Date())} onChange={(e) => setBy(e.target.value)} aria-label={t("afBy")}
                  className="h-10 rounded-xl border border-line bg-surface px-3 text-[13px] text-ink outline-none focus:border-brand" />
              </div>
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={!amt}>
              <Calculator className="h-4.5 w-4.5" aria-hidden />{t("afCheck")}
            </Button>
          </motion.form>
        )}
      </AnimatePresence>
    </Sheet>
  );
}

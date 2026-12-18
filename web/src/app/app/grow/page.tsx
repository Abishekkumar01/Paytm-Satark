"use client";
// Grow: the underserved-segment bundle (Galla savings, EMI Safety Check, Ask the Policy) for an irregular earner.
// Tabs are synced to ?tab= so Meera deep links (goal / credit / policy) land on the right section, prefilled.
import * as React from "react";
import { Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Info } from "lucide-react";
import { useT } from "@/lib/i18n";
import { Segmented, Skeleton } from "@/components/ui/primitives";
import { growDict } from "@/components/grow/i18n";
import { SavingsPanel } from "@/components/grow/savings-panel";
import { CreditPanel } from "@/components/grow/credit-panel";
import { InsurancePanel } from "@/components/grow/insurance-panel";

type Tab = "savings" | "credit" | "insurance";
const TABS: Tab[] = ["savings", "credit", "insurance"];

export default function GrowPage() {
  return (
    <Suspense fallback={<GrowSkeleton />}>
      <Grow />
    </Suspense>
  );
}

function Grow() {
  const t = useT(growDict);
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const raw = sp.get("tab");
  const tab: Tab = TABS.includes(raw as Tab) ? (raw as Tab) : "savings";

  const num = (k: string) => {
    const v = Number((sp.get(k) ?? "").replace(/[^\d.]/g, ""));
    return Number.isFinite(v) && v > 0 ? v : undefined;
  };

  const setTab = (next: Tab) => {
    if (next === tab) return;
    // Switching tabs drops the other tabs' deep-link params.
    router.replace(`${pathname}?tab=${next}`, { scroll: false });
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 px-4 pb-24 pt-5 sm:px-6 lg:pb-10 lg:pt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]">{t("title")}</h1>
          <p className="mt-1 max-w-xl text-[14px] text-ink-2">{t("sub")}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-ink-2">
          <Info className="h-3.5 w-3.5 text-muted" aria-hidden />
          {t("illustrative")}
        </span>
      </div>

      <nav aria-label={t("tabs_label")} className="sticky top-0 z-20 -mx-4 bg-bg/90 px-4 py-2 backdrop-blur-sm sm:static sm:mx-0 sm:bg-transparent sm:px-0 sm:py-0 sm:backdrop-blur-none">
        <Segmented<Tab>
          value={tab} onChange={setTab} className="w-full sm:w-auto [&>button]:flex-1 [&>button]:py-2 sm:[&>button]:px-6"
          options={[
            { value: "savings", label: t("tab_savings") },
            { value: "credit", label: t("tab_credit") },
            { value: "insurance", label: t("tab_insurance") },
          ]}
        />
      </nav>

      <AnimatePresence mode="wait" initial={false}>
        <motion.section
          key={tab} role="tabpanel" aria-label={t(`tab_${tab}` as "tab_savings")}
          initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
          transition={{ type: "spring", stiffness: 260, damping: 26 }}
        >
          {tab === "savings" && <SavingsPanel />}
          {tab === "credit" && <CreditPanel key={`${sp.get("amount")}-${sp.get("tenure")}`} initialAmount={num("amount")} initialTenure={num("tenure")} />}
          {tab === "insurance" && (
            <InsurancePanel key={`${sp.get("product")}-${sp.get("q")}`} initialProduct={sp.get("product") || undefined} initialQuestion={sp.get("q") || undefined} />
          )}
        </motion.section>
      </AnimatePresence>
    </div>
  );
}

function GrowSkeleton() {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 px-4 pt-5 sm:px-6 lg:pt-8">
      <Skeleton className="h-9 w-32" />
      <Skeleton className="h-5 w-72" />
      <Skeleton className="h-11 w-full sm:w-80" />
      <div className="grid gap-3 sm:grid-cols-2"><Skeleton className="h-[112px]" /><Skeleton className="h-[112px]" /></div>
      <Skeleton className="h-[360px]" />
    </div>
  );
}

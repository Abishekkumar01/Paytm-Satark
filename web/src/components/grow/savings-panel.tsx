"use client";
// Galla: goal cards, the Smart Sweep editor (mode + slider → debounced simulation → fan chart), and a New goal sheet.
import * as React from "react";
import * as Slider from "@radix-ui/react-slider";
import { motion, AnimatePresence } from "motion/react";
import { toast } from "sonner";
import { Check, Lightbulb, PiggyBank, Plus, Scale } from "lucide-react";
import { api } from "@/lib/api";
import type { Goal, SavingsSim } from "@/lib/types";
import { cn, inr } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Badge, Button, Card, EmptyState, ErrorState, Item, Progress, Segmented, Skeleton, Stagger } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { growDict } from "./i18n";
import { SavingsFan } from "./savings-fan";
import { GOAL_ICONS, GoalIcon } from "@/components/ui/role-mark";
import { errInfo, toastError, useLoad } from "./shared";

type Mode = Goal["mode"];
const LIMITS: Record<Mode, { min: number; max: number; step: number; def: number }> = {
  percent: { min: 1, max: 15, step: 1, def: 5 },
  fixed: { min: 100, max: 2000, step: 50, def: 500 },
};
const clamp = (v: number, m: Mode) => Math.min(LIMITS[m].max, Math.max(LIMITS[m].min, v));

export function SavingsPanel() {
  const t = useT(growDict);
  const { data: goals, setData: setGoals, error, loading, reload } = useLoad(api.goals);
  const [selId, setSelId] = React.useState<string | null>(null);
  const [newOpen, setNewOpen] = React.useState(false);

  React.useEffect(() => {
    if (goals?.length && (!selId || !goals.some((g) => g.id === selId))) setSelId(goals[0].id);
  }, [goals, selId]);

  const goal = goals?.find((g) => g.id === selId) ?? null;

  if (error && !goals) return <ErrorState message={error.message || t("load_failed")} errorId={error.errorId} onRetry={reload} />;

  return (
    <div className="space-y-5">
      <header className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-ok/10 text-ok"><PiggyBank className="h-5 w-5" aria-hidden /></span>
          <div>
            <h2 className="text-[17px] font-bold tracking-tight text-ink">{t("galla_title")}</h2>
            <p className="text-[13px] text-muted">{t("galla_sub")}</p>
          </div>
        </div>
        <Button size="sm" variant="soft" onClick={() => setNewOpen(true)}><Plus className="h-4 w-4" aria-hidden />{t("new_goal")}</Button>
      </header>

      {loading && !goals ? (
        <div className="grid gap-3 sm:grid-cols-2"><Skeleton className="h-[112px]" /><Skeleton className="h-[112px]" /></div>
      ) : !goals?.length ? (
        <Card><EmptyState icon={<PiggyBank className="h-5 w-5" />} title={t("no_goals")} sub={t("no_goals_sub")}
          action={<Button className="mt-2" onClick={() => setNewOpen(true)}><Plus className="h-4 w-4" aria-hidden />{t("new_goal")}</Button>} /></Card>
      ) : (
        <Stagger className="grid gap-3 sm:grid-cols-2" >
          {goals.map((g) => (
            <Item key={g.id}><GoalCard goal={g} selected={g.id === selId} onSelect={() => setSelId(g.id)} /></Item>
          ))}
        </Stagger>
      )}

      {goal && (
        <SweepEditor
          key={goal.id}
          goal={goal}
          onSaved={(ng) => setGoals((gs) => (gs ? gs.map((x) => (x.id === ng.id ? ng : x)) : gs))}
        />
      )}

      <NewGoalSheet
        open={newOpen}
        onOpenChange={setNewOpen}
        onCreated={(g) => { setGoals((gs) => [...(gs ?? []), g]); setSelId(g.id); }}
      />
    </div>
  );
}

function GoalCard({ goal, selected, onSelect }: { goal: Goal; selected: boolean; onSelect: () => void }) {
  const t = useT(growDict);
  const pct = goal.target > 0 ? Math.round((goal.saved / goal.target) * 100) : 0;
  return (
    <button
      type="button" onClick={onSelect} aria-pressed={selected} data-saathi-target="goal-card"
      className={cn(
        "group w-full rounded-[24px] border bg-surface p-4 text-left shadow-card transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:shadow-pop",
        selected ? "border-brand/50 ring-2 ring-brand/20" : "border-line",
      )}
    >
      <div className="flex items-center gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-surface-2 text-brand-deep ring-1 ring-line" aria-hidden><GoalIcon emoji={goal.emoji} className="h-6 w-6" /></span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14.5px] font-bold text-ink">{goal.name}</p>
          <p className="tnum text-[12.5px] text-muted">{t("saved_of", { saved: inr(goal.saved), target: inr(goal.target) })}</p>
        </div>
        {selected ? <Badge tone="brand"><Check className="h-3 w-3" aria-hidden />{t("selected")}</Badge> : <span className="tnum text-[13px] font-bold text-ink-2">{pct}%</span>}
      </div>
      <Progress value={pct} tone={pct >= 100 ? "ok" : "brand"} className="mt-3.5" />
      <p className="mt-2 text-[12px] font-semibold text-ink-2">
        {goal.mode === "percent" ? t("per_sale", { v: goal.value }) : t("per_week", { v: inr(goal.value) })}
        <span className="text-muted"> · {t("pct_done", { pct })}</span>
      </p>
    </button>
  );
}

function SweepEditor({ goal, onSaved }: { goal: Goal; onSaved: (g: Goal) => void }) {
  const t = useT(growDict);
  const [mode, setMode] = React.useState<Mode>(goal.mode);
  const [value, setValue] = React.useState<number>(clamp(goal.value, goal.mode));
  const [sim, setSim] = React.useState<SavingsSim | null>(null);
  const [simErr, setSimErr] = React.useState<{ message: string; errorId?: string } | null>(null);
  const [simLoading, setSimLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [base, setBase] = React.useState({ mode: goal.mode, value: goal.value });
  const seq = React.useRef(0);
  const [retry, setRetry] = React.useState(0);

  const switchMode = (m: Mode) => {
    if (m === mode) return;
    setMode(m);
    setValue(m === base.mode ? clamp(base.value, m) : LIMITS[m].def);
  };

  // Debounced simulation; a sequence number drops out-of-order replies when the slider moves fast.
  React.useEffect(() => {
    const my = ++seq.current;
    setSimLoading(true);
    const h = setTimeout(() => {
      api.simulate({ target: goal.target, saved: goal.saved, mode, value })
        .then((s) => { if (my === seq.current) { setSim(s); setSimErr(null); } })
        .catch((e) => { if (my === seq.current) setSimErr(errInfo(e)); })
        .finally(() => { if (my === seq.current) setSimLoading(false); });
    }, 250);
    return () => clearTimeout(h);
  }, [goal.target, goal.saved, mode, value, retry]);

  const dirty = mode !== base.mode || value !== base.value;
  const L = LIMITS[mode];

  const save = async () => {
    setSaving(true);
    try {
      const g = await api.updateGoal(goal.id, { mode, value });
      setBase({ mode: g.mode, value: g.value });
      onSaved(g);
      toast.success(t("saved_toast"), { description: mode === "percent" ? t("per_sale", { v: value }) : t("per_week", { v: inr(value) }) });
    } catch (e) {
      toastError(t("load_failed"), e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="overflow-hidden">
      <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* Controls */}
        <div className="space-y-5 border-b border-line p-5 lg:border-b-0 lg:border-r">
          <div>
            <h3 className="text-[15px] font-bold text-ink">{t("sweep_title")}</h3>
            <p className="text-[12.5px] text-muted">{t("sweep_sub", { name: goal.name })}</p>
          </div>

          <div aria-label={t("mode_label")} role="group">
            <Segmented<Mode>
              value={mode} onChange={switchMode} className="w-full [&>button]:flex-1"
              options={[{ value: "percent", label: t("mode_percent") }, { value: "fixed", label: t("mode_fixed") }]}
            />
          </div>

          <div>
            <div className="flex items-baseline justify-between">
              <motion.p key={mode + value} initial={{ y: 4, opacity: 0.4 }} animate={{ y: 0, opacity: 1 }} className="tnum text-[34px] font-bold leading-none tracking-tight text-ink">
                {mode === "percent" ? `${value}%` : inr(value)}
              </motion.p>
              <span className="text-[12.5px] font-semibold text-muted">
                {mode === "percent" ? t("mode_percent") : t("mode_fixed")}
              </span>
            </div>
            <Slider.Root
              className="relative mt-4 flex h-6 w-full touch-none select-none items-center"
              min={L.min} max={L.max} step={L.step} value={[value]}
              onValueChange={([v]) => setValue(v)}
              aria-label={mode === "percent" ? t("slider_percent") : t("slider_fixed")}
            >
              <Slider.Track className="relative h-2 grow overflow-hidden rounded-full bg-ink/[.07]">
                <Slider.Range className="absolute h-full rounded-full bg-gradient-to-r from-brand to-brand-deep" />
              </Slider.Track>
              <Slider.Thumb
                className="block h-6 w-6 rounded-full border-2 border-brand-deep bg-white shadow-card transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25"
                aria-valuetext={mode === "percent" ? `${value}%` : inr(value)}
              />
            </Slider.Root>
            <div className="mt-1.5 flex justify-between text-[11px] font-medium text-muted tnum">
              <span>{mode === "percent" ? `${L.min}%` : inr(L.min)}</span>
              <span>{mode === "percent" ? `${L.max}%` : inr(L.max)}</span>
            </div>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={mode} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
              transition={{ type: "spring", stiffness: 260, damping: 26 }}
              className={cn("rounded-2xl p-3.5", mode === "percent" ? "bg-ok/[.07]" : "bg-warn/[.08]")}
            >
              <p className="flex items-center gap-2 text-[13px] font-bold text-ink">
                {mode === "percent" ? <Lightbulb className="h-4 w-4 text-ok" aria-hidden /> : <Scale className="h-4 w-4 text-warn" aria-hidden />}
                {mode === "percent" ? t("why_percent_title") : t("why_fixed_title")}
              </p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{mode === "percent" ? t("why_percent_body") : t("why_fixed_body")}</p>
            </motion.div>
          </AnimatePresence>

          <div className="flex items-center justify-between gap-3">
            <span className={cn("text-[12px] font-semibold", dirty ? "text-warn" : "text-transparent")} aria-live="polite">{dirty ? t("unsaved") : "·"}</span>
            <Button onClick={save} loading={saving} disabled={!dirty}>{t("save_changes")}</Button>
          </div>
        </div>

        {/* Projection */}
        <div className="relative p-5" aria-busy={simLoading}>
          {simErr && !sim ? (
            <ErrorState message={simErr.message} errorId={simErr.errorId} onRetry={() => setRetry((x) => x + 1)} className="shadow-none" />
          ) : !sim ? (
            <div className="space-y-3"><Skeleton className="h-4 w-24" /><Skeleton className="h-8 w-3/4" /><Skeleton className="h-[220px]" /><Skeleton className="h-12" /></div>
          ) : (
            <div className={cn("transition-opacity duration-200", simLoading && "opacity-60")}>
              <SavingsFan sim={sim} target={goal.target} saved={goal.saved} />
            </div>
          )}
          {simLoading && sim && (
            <span className="absolute right-5 top-5 rounded-full bg-ink/[.05] px-2.5 py-1 text-[11px] font-semibold text-muted" role="status">{t("simulating")}</span>
          )}
          {simErr && sim && <p className="mt-2 text-[11.5px] text-danger">Error ID: {simErr.errorId}</p>}
        </div>
      </div>
    </Card>
  );
}

function NewGoalSheet({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: (g: Goal) => void }) {
  const t = useT(growDict);
  const [name, setName] = React.useState("");
  const [target, setTarget] = React.useState("");
  const [emoji, setEmoji] = React.useState(GOAL_ICONS[0].key);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  React.useEffect(() => { if (open) { setName(""); setTarget(""); setEmoji(GOAL_ICONS[0].key); setErr(null); } }, [open]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    const amt = Number(target.replace(/[^\d]/g, ""));
    if (!n) return setErr(t("name_required"));
    if (!amt || amt < 500 || amt > 1_000_000) return setErr(t("target_invalid"));
    setErr(null);
    setBusy(true);
    try {
      const g = await api.createGoal({ name: n, target: amt, mode: "percent", value: 5, emoji });
      onCreated(g);
      toast.success(t("created_toast"), { description: g.name });
      onOpenChange(false);
    } catch (ex) {
      toastError(t("load_failed"), ex);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t("new_goal_title")} description={t("new_goal_desc")}>
      <form onSubmit={submit} className="space-y-4 pb-2 pt-1">
        <label className="block">
          <span className="text-[13px] font-semibold text-ink">{t("goal_name")}</span>
          <input
            value={name} onChange={(e) => setName(e.target.value)} placeholder={t("goal_name_ph")} maxLength={40} autoFocus
            className="mt-1.5 h-12 w-full rounded-[14px] border border-line bg-surface px-4 text-[15px] text-ink outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15"
          />
        </label>
        <label className="block">
          <span className="text-[13px] font-semibold text-ink">{t("goal_target")}</span>
          <div className="relative mt-1.5">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] font-semibold text-muted">₹</span>
            <input
              value={target} onChange={(e) => setTarget(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" placeholder="8,000"
              className="tnum h-12 w-full rounded-[14px] border border-line bg-surface pl-9 pr-4 text-[15px] text-ink outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15"
            />
          </div>
          {target && Number(target) > 0 && <span className="mt-1 block text-[12px] text-muted tnum">{inr(Number(target))}</span>}
        </label>
        <fieldset>
          <legend className="text-[13px] font-semibold text-ink">{t("goal_emoji")}</legend>
          <div className="mt-2 grid grid-cols-8 gap-1.5" role="radiogroup" aria-label={t("goal_emoji")}>
            {GOAL_ICONS.map(({ key: em, Icon, label }) => (
              <button
                key={em} type="button" role="radio" aria-checked={emoji === em} aria-label={label} title={label} onClick={() => setEmoji(em)}
                className={cn("grid aspect-square place-items-center rounded-xl text-brand-deep transition", emoji === em ? "bg-brand/12 ring-2 ring-brand" : "bg-surface ring-1 ring-line hover:bg-surface-2")}
              ><Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden /></button>
            ))}
          </div>
        </fieldset>
        {err && <p className="text-[12.5px] font-semibold text-danger" role="alert">{err}</p>}
        <Button type="submit" className="w-full" size="lg" loading={busy}>{t("create")}</Button>
      </form>
    </Sheet>
  );
}

"use client";
// SaathiDock: mounted ONCE by the customer shell.
//  ≥1024px → a right-hand panel (~380px, sticky, full height) that is always visible.
//  phones  → a full-height vaul drawer when open; when closed, a floating mini-orb pill bottom-right ABOVE the bottom
//            nav (only while the voice is live or a conversation exists), so the voice can drive the screen and she
//            can hop back in with one tap.
import * as React from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Drawer } from "vaul";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/format";
import { useSaathi, useSaathiLive, type VoiceState } from "./saathi-provider";
import { SaathiConversation, LiveOrb } from "./saathi-conversation";
import { saathiDict, type SaathiKey } from "./i18n";

function useDesktop() {
  const [desk, setDesk] = React.useState(false);
  React.useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const on = () => setDesk(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return desk;
}

const isLive = (s: VoiceState) => s !== "off" && s !== "error";

export function SaathiDock() {
  const s = useSaathi();
  const desktop = useDesktop();
  const pathname = usePathname();
  const onSaathiPage = pathname === "/app/saathi";
  const [focusTick, setFocusTick] = React.useState(0);

  // desktop: open() focuses the composer of the always-visible panel
  React.useEffect(() => {
    if (desktop && s.isOpen) { setFocusTick((n) => n + 1); s.close(); }
  }, [desktop, s.isOpen, s]);

  if (onSaathiPage) return null;

  return (
    <>
      <aside className="sticky top-3 my-3 mr-3 hidden h-[calc(100dvh-24px)] w-[370px] shrink-0 overflow-hidden rounded-[26px] border border-white/60 bg-[#eef4f8]/80 shadow-[0_20px_50px_-30px_rgba(10,42,102,.45)] backdrop-blur-xl lg:flex lg:flex-col" aria-label={saathiDict.en.name}>
        <SaathiConversation variant="panel" focusSignal={focusTick} />
      </aside>
      {!desktop && <PhoneDock />}
    </>
  );
}

function PhoneDock() {
  const s = useSaathi();
  const t = useT(saathiDict);
  const live = isLive(s.voiceState);
  const showPill = !s.isOpen && (live || s.messages.length > 0);
  return (
    <>
      <AnimatePresence>
        {showPill && <MiniPill key="pill" onOpen={() => s.open()} />}
      </AnimatePresence>
      <Drawer.Root open={s.isOpen} onOpenChange={(o) => (o ? s.open() : s.close())} shouldScaleBackground={false} handleOnly repositionInputs={false}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-[60] bg-ink/30 backdrop-blur-[2px]" />
          <Drawer.Content className="fixed inset-x-0 bottom-0 z-[60] mx-auto flex h-[94dvh] w-full max-w-[560px] flex-col overflow-hidden rounded-t-[28px] border border-line bg-bg outline-none">
            <Drawer.Title className="sr-only">{t("name")}</Drawer.Title>
            <Drawer.Description className="sr-only">{t("tagline")}</Drawer.Description>
            <Drawer.Handle className="!mt-2.5 !mb-0.5 !h-1.5 !w-10 !rounded-full !bg-ink/15" />
            <SaathiConversation variant="sheet" onClose={s.close} onNavigate={s.close} className="min-h-0 flex-1" />
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </>
  );
}

function MiniPill({ onOpen }: { onOpen: () => void }) {
  const s = useSaathi();
  const t = useT(saathiDict);
  const live = isLive(s.voiceState);
  const caption = useSaathiLive((x) => x.caption);
  const last = [...s.messages].reverse().find((m) => m.role === "saathi" && !m.pending);
  const line = live ? (caption ? caption.split(/\s+/).slice(-7).join(" ") : t(`st_${s.voiceState}` as SaathiKey)) : last?.text || t("open");
  return (
    <motion.div initial={{ opacity: 0, y: 24, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 24, scale: 0.9 }}
      transition={{ type: "spring", stiffness: 320, damping: 26 }}
      className="fixed right-4 z-[55] lg:hidden" style={{ bottom: "calc(env(safe-area-inset-bottom) + 88px)" }}>
      <div className="flex items-center gap-1 rounded-full border border-line bg-surface p-1 pr-1.5 shadow-pop">
        <button type="button" onClick={onOpen} aria-label={t("open")} className="flex min-w-0 items-center gap-2 rounded-full pr-1.5">
          <LiveOrb size={44} idleState="listening" />
          <span className="flex min-w-0 max-w-[170px] flex-col text-left">
            <span className="text-[12px] font-bold leading-tight text-ink">{t("name")}{live && <span className="ml-1.5 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-ok align-middle" />}</span>
            <span className={cn("truncate text-[11px] leading-tight", s.voiceState === "error" ? "text-danger" : "text-muted")}>{line}</span>
          </span>
        </button>
      </div>
    </motion.div>
  );
}

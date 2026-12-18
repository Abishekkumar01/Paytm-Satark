"use client";
// Bottom sheet on phones, centred dialog on desktop (vaul handles drag-to-dismiss). Owned by the lead.
import * as React from "react";
import { Drawer } from "vaul";
import { X } from "lucide-react";
import { cn } from "@/lib/format";

export function Sheet({ open, onOpenChange, title, description, children, className }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: React.ReactNode; description?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} shouldScaleBackground={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-ink/30 backdrop-blur-[2px]" />
        <Drawer.Content
          className={cn(
            "fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] w-full max-w-[560px] flex-col rounded-t-[28px] border border-line bg-bg outline-none",
            "lg:bottom-auto lg:top-1/2 lg:-translate-y-1/2 lg:rounded-[28px]",
            className,
          )}
        >
          <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-ink/15 lg:hidden" aria-hidden />
          <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-4">
            <div>
              <Drawer.Title className="text-[17px] font-bold tracking-tight">{title}</Drawer.Title>
              {description ? <Drawer.Description className="mt-0.5 text-[13px] text-muted">{description}</Drawer.Description> : <Drawer.Description className="sr-only">{String(title)}</Drawer.Description>}
            </div>
            <button onClick={() => onOpenChange(false)} className="grid h-9 w-9 place-items-center rounded-xl text-ink-2 hover:bg-ink/5" aria-label="Close"><X className="h-4.5 w-4.5" /></button>
          </div>
          <div className="overflow-y-auto px-5 pb-[max(20px,env(safe-area-inset-bottom))]">{children}</div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

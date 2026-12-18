"use client";
// Full-screen Meera (deep link /app/saathi).
import * as React from "react";
import { SaathiConversation } from "@/components/saathi/saathi-conversation";

export default function SaathiPage() {
  return (
    <div className="mx-auto flex h-[calc(100dvh-76px-env(safe-area-inset-bottom))] w-full max-w-[720px] flex-col overflow-hidden lg:h-dvh lg:border-x lg:border-line">
      <SaathiConversation variant="page" focusSignal={1} className="min-h-0 flex-1" />
    </div>
  );
}

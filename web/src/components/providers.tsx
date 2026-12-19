"use client";
// App-wide state: the signed-in demo user, the UI language, and the Meera assistant (provided by
// components/saathi/saathi-provider.tsx). Global error capture reports to /api/client-log with an id.
import * as React from "react";
import { api, setApiUser } from "@/lib/api";
import type { Lang, User } from "@/lib/types";
import { SaathiProvider } from "@/components/saathi/saathi-provider";

interface AppCtx {
  user: User | null;
  lang: Lang;
  setLang: (l: Lang) => void;
  refreshUser: () => Promise<void>;
  /** bump to make pages refetch (e.g. after Meera created a case or the agent console changed something) */
  version: number;
  bump: () => void;
}
const Ctx = React.createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const c = React.useContext(Ctx);
  if (!c) throw new Error("useApp outside <Providers>");
  return c;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<User | null>(null);
  const [lang, setLangState] = React.useState<Lang>("en");
  const [version, setVersion] = React.useState(0);

  const refreshUser = React.useCallback(async () => {
    try { const u = await api.me(); setUser(u); } catch { /* backend down: pages show their own error state */ }
  }, []);

  React.useEffect(() => {
    // the operations desk keeps the desk the person switched to; the merchant app is always Anjali
    let start = "u_lakshmi";
    try {
      const saved = localStorage.getItem("satark.user");
      if (window.location.pathname.startsWith("/desk") && saved && saved !== "u_lakshmi") start = saved;
    } catch { /* private mode */ }
    setApiUser(start);
    const saved = (typeof window !== "undefined" && (localStorage.getItem("sajag.lang") as Lang | null)) || null;
    if (saved) setLangState(saved);
    refreshUser();
  }, [refreshUser]);

  React.useEffect(() => { document.documentElement.lang = lang === "en" ? "en-IN" : lang; }, [lang]);

  React.useEffect(() => {
    const onErr = (e: ErrorEvent | PromiseRejectionEvent) => {
      const message = "reason" in e ? String((e.reason && e.reason.message) || e.reason) : e.message;
      api.clientLog({ level: "error", message: message.slice(0, 500), route: location.pathname, error_id: (e as PromiseRejectionEvent).reason?.errorId });
    };
    window.addEventListener("error", onErr);
    window.addEventListener("unhandledrejection", onErr);
    return () => { window.removeEventListener("error", onErr); window.removeEventListener("unhandledrejection", onErr); };
  }, []);

  const setLang = React.useCallback((l: Lang) => {
    setLangState(l);
    localStorage.setItem("sajag.lang", l);
    api.setLang(l).catch(() => undefined);
  }, []);

  const value = React.useMemo<AppCtx>(() => ({ user, lang, setLang, refreshUser, version, bump: () => setVersion((v) => v + 1) }), [user, lang, setLang, refreshUser, version]);
  return (
    <Ctx.Provider value={value}>
      <SaathiProvider>{children}</SaathiProvider>
    </Ctx.Provider>
  );
}

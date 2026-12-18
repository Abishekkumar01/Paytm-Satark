"use client";
// Console-wide live state: a refetch `version` (bumped by WS events and by actions), the live-connection flag, and the
// ids of cases that just arrived (the queue highlights them for a few seconds).
import * as React from "react";

export interface ConsoleCtxValue {
  version: number;
  bump: () => void;
  connected: boolean;
  freshIds: string[];
}

export const ConsoleCtx = React.createContext<ConsoleCtxValue | null>(null);

export function useConsole(): ConsoleCtxValue {
  const c = React.useContext(ConsoleCtx);
  if (!c) throw new Error("useConsole outside <ConsoleShell>");
  return c;
}

/** Fetch helper: skeleton on the first load, silent refetch afterwards (on `deps` changes such as the console version). */
export function useLoad<T>(fn: () => Promise<T>, deps: React.DependencyList) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<Error | null>(null);
  const [loading, setLoading] = React.useState(true);
  const loaded = React.useRef(false);
  const fnRef = React.useRef(fn);
  fnRef.current = fn;

  const run = React.useCallback(async (silent?: boolean) => {
    if (!silent) setLoading(true);
    try {
      const d = await fnRef.current();
      setData(d);
      setError(null);
      loaded.current = true;
    } catch (e) {
      // Keep stale data on a silent refetch failure; only surface the error if there is nothing to show.
      if (!loaded.current || !silent) setError(e as Error);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    run(loaded.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, error, loading, reload: run, setData };
}

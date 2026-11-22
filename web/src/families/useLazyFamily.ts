// What every phase 4 family does before it draws anything (fusion phase 4): nothing at landing; once wanted (its drawer
// opened with its switch on, or a link naming one of its records), its code is imported as a lazy chunk and its file
// fetched from this site; a failure of either can be tried again; a later change of mind never refetches.

import { useCallback, useEffect, useState } from "react";

export type FamilyLoad<D> = { state: "idle" } | { state: "loading" } | { state: "failed"; message: string } | { state: "ready"; data: D };

export interface LazyFamily<M, D> {
  module: M | null;
  load: FamilyLoad<D>;
  /** Wanted at least once (the family's drawer section shows from then on). */
  asked: boolean;
  retry: () => void;
}

export function useLazyFamily<M, D>(wanted: boolean, chunk: () => Promise<M>, fetchData: (m: M, signal: AbortSignal) => Promise<D>): LazyFamily<M, D> {
  // A one-way latch, set while rendering (React's pattern for state that follows a prop), not one render late in an effect.
  const [asked, setAsked] = useState(wanted);
  if (wanted && !asked) setAsked(true);
  const [module, setModule] = useState<M | null>(null);
  const [load, setLoad] = useState<FamilyLoad<D>>({ state: "idle" });
  const [attempt, setAttempt] = useState(0);
  // The chunk and the fetcher are the family's own constants; a new identity is not a reason to fetch again.
  const [fns] = useState(() => ({ chunk, fetchData }));
  useEffect(() => {
    if (!asked) return;
    const abort = new AbortController();
    setLoad({ state: "loading" });
    fns.chunk()
      .then(async (m) => {
        setModule(() => m);
        const data = await fns.fetchData(m, abort.signal);
        if (!abort.signal.aborted) setLoad({ state: "ready", data });
      })
      .catch((error: unknown) => {
        if (abort.signal.aborted) return;
        window.reportError(error);
        setLoad({ state: "failed", message: error instanceof Error ? error.message : "an error" });
      });
    return () => abort.abort();
  }, [asked, attempt, fns]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { module, load, asked, retry };
}

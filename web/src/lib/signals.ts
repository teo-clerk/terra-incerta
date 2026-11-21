/** Aborts when any of the signals aborts (AbortSignal.any, with a fallback for browsers before 2024). */
export function anySignal(signals: AbortSignal[]): AbortSignal {
  if (typeof AbortSignal.any === "function") return AbortSignal.any(signals);
  const controller = new AbortController();
  for (const s of signals) {
    if (s.aborted) { controller.abort(s.reason); break; }
    s.addEventListener("abort", () => controller.abort(s.reason), { once: true });
  }
  return controller.signal;
}

/** ``signal`` and a timeout together, or the timeout alone. */
export const withTimeout = (ms: number, signal?: AbortSignal): AbortSignal =>
  signal ? anySignal([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms);

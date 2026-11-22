// Console mode (phase 2 of the fusion): a switch in the header for the heads-up display, monospace readouts and the
// sensor looks. It is a per-viewer convenience, remembered in this browser only, and marked on the root element as
// data-mode="console" so the console's tokens apply. Its monospace face is fetched the first time it is turned on.

import { useSyncExternalStore } from "react";

const KEY = "eoatlas.console-mode";

/** Whether the browser remembers console mode on; off whenever storage cannot be read. */
export function storedConsoleMode(storage: Pick<Storage, "getItem"> | null): boolean {
  try {
    return storage?.getItem(KEY) === "on";
  } catch {
    return false;
  }
}

function browserStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

let on = storedConsoleMode(browserStorage());
const listeners = new Set<() => void>();
let fontAsked = false;

function mark(value: boolean): void {
  if (typeof document === "undefined") return;
  if (value) document.documentElement.dataset.mode = "console";
  else delete document.documentElement.dataset.mode;
  if (value && !fontAsked) {
    fontAsked = true;
    // A face that fails to arrive leaves the fallback monospace; nothing else depends on it.
    import("@fontsource-variable/jetbrains-mono/index.css").catch(() => { fontAsked = false; });
  }
}
mark(on);

export function setConsoleMode(value: boolean): void {
  if (value === on) return;
  on = value;
  try {
    browserStorage()?.setItem(KEY, value ? "on" : "off");
  } catch {
    // Not remembered (private window, blocked site data); the mode still changes for this visit.
  }
  mark(value);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useConsoleMode(): boolean {
  return useSyncExternalStore(subscribe, () => on, () => false);
}

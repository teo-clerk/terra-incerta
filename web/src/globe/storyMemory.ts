// What the landing invitation remembers between visits, in the browser's own storage and nowhere else: whether this
// is a first visit, whether the guided tour was taken or skipped, and which stories the visitor dismissed. Storage can be blocked (private modes, strict settings):
// then every visit is a first one and nothing is remembered, and the page works on.

/** The same key the first-run sign used, so a returning visitor is not greeted as new. */
export const FIRST_VISIT_KEY = "eoatlas.first-run-seen";
/** Set once the guided tour (Tutorial.tsx) ends, however it ends, so it never starts by itself again. */
export const TUTORIAL_KEY = "eoatlas.tutorial-seen";
export const DISMISSED_KEY = "eoatlas.stories-dismissed";
/** Stories are a day's or a week's news: the latest few dozen dismissals are all that can still be offered. */
const KEEP_DISMISSED = 50;

type Store = { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void };

/** The page's storage, or null where reading it throws. */
export function pageStore(): Store | null {
  try { return window.localStorage; } catch { return null; }
}

function read(store: Store | null, key: string): string | null {
  try { return store?.getItem(key) ?? null; } catch { return null; }
}

function write(store: Store | null, key: string, value: string): void {
  try { store?.setItem(key, value); } catch { /* blocked: forgotten when the page closes */ }
}

export const isFirstVisit = (store: Store | null): boolean => read(store, FIRST_VISIT_KEY) !== "1";

export const rememberVisit = (store: Store | null): void => write(store, FIRST_VISIT_KEY, "1");

export const isTutorialSeen = (store: Store | null): boolean => read(store, TUTORIAL_KEY) === "1";

export const rememberTutorial = (store: Store | null): void => write(store, TUTORIAL_KEY, "1");

/** More than ``KEEP_DISMISSED`` ids could ever take: anything longer was not written by this page and is not read. */
const MAX_STORED_CHARS = 10_000;

export function readDismissed(store: Store | null): Set<string> {
  const raw = read(store, DISMISSED_KEY);
  if (!raw || raw.length > MAX_STORED_CHARS) return new Set();
  try {
    const parsed: unknown = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string").slice(-KEEP_DISMISSED) : []);
  } catch {
    return new Set();
  }
}

/** Adds a dismissed story and returns the new set (the latest ``KEEP_DISMISSED``), stored where storage allows. */
export function rememberDismissed(store: Store | null, id: string): Set<string> {
  const ids = [...readDismissed(store)].filter((d) => d !== id);
  const kept = [...ids, id].slice(-KEEP_DISMISSED);
  write(store, DISMISSED_KEY, JSON.stringify(kept));
  return new Set(kept);
}

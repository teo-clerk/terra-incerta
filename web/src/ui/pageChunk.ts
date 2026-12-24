// A page's code arrives as a file of its own. On a weak connection that file can be lost on its way, and a deploy
// renames it under a page the browser still holds; neither browser nor React asks for it again, so only a reload
// brings the page back. It is done once by itself; if that fails too, the visitor is told (ErrorBoundary.tsx).

/** Set while an automatic reload has not yet brought the page: the next failure is shown, never reloaded again. */
export const RELOADED_KEY = "eoatlas.reloaded-for-code";
/** How long the site is given to answer before the reload is given up. */
const PROBE_MS = 8000;

export interface Tab {
  store: () => Pick<Storage, "getItem" | "setItem" | "removeItem">;
  /** Whether the site answers: a reload without a connection would swap the page for the browser's own error. */
  reachable: () => Promise<boolean>;
  reload: () => void;
}

const browserTab: Tab = {
  store: () => window.sessionStorage,
  reachable: () => fetch(window.location.pathname, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(PROBE_MS) })
    .then((r) => r.ok, () => false),
  reload: () => window.location.reload(),
};

/** Whether this tab may reload by itself now, and if so, that it did. Without a store to remember it in, never. */
function claimReload(tab: Tab): boolean {
  try {
    if (tab.store().getItem(RELOADED_KEY) !== null) return false;
    tab.store().setItem(RELOADED_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

function forgetReload(tab: Tab): void {
  try { tab.store().removeItem(RELOADED_KEY); } catch { /* blocked: nothing was remembered */ }
}

/** Loads a page's code. The first failure reloads the tab (and stays pending, so "Loading…" is all that shows); a
 * failure after that, or with the site out of reach, is thrown for the page to say. */
export async function pageChunk<T>(load: () => Promise<T>, tab: Tab = browserTab): Promise<T> {
  try {
    const code = await load();
    forgetReload(tab);
    return code;
  } catch (error) {
    if (!(await tab.reachable()) || !claimReload(tab)) throw error;
    tab.reload();
    return new Promise<T>(() => {});
  }
}

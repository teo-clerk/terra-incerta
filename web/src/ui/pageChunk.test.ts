import { describe, expect, it, vi } from "vitest";
import { pageChunk, RELOADED_KEY, type Tab } from "./pageChunk";

function tabWith({ reachable = true, blocked = false } = {}) {
  const kept = new Map<string, string>();
  const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } };
  const reload = vi.fn();
  const tab: Tab = { store: () => { if (blocked) throw new Error("blocked"); return store; }, reachable: async () => reachable, reload };
  return { kept, reload, tab };
}
const lost = () => Promise.reject(new Error("Failed to fetch dynamically imported module"));
const settled = (p: Promise<unknown>) => Promise.race([p.then(() => "loaded", () => "failed"), new Promise((r) => setTimeout(() => r("pending"), 10))]);

describe("a page whose code did not arrive", () => {
  it("reloads once by itself, showing no error, and shows it the second time", async () => {
    const { reload, tab } = tabWith();
    expect(await settled(pageChunk(lost, tab))).toBe("pending");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(await settled(pageChunk(lost, tab))).toBe("failed");
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it("may reload again once a page has arrived", async () => {
    const { kept, reload, tab } = tabWith();
    await settled(pageChunk(lost, tab));
    expect(await pageChunk(async () => "code", tab)).toBe("code");
    expect(kept.has(RELOADED_KEY)).toBe(false);
    await settled(pageChunk(lost, tab));
    expect(reload).toHaveBeenCalledTimes(2);
  });
  it("does not reload without a connection, and keeps its one try for when there is one", async () => {
    const { kept, reload, tab } = tabWith({ reachable: false });
    expect(await settled(pageChunk(lost, tab))).toBe("failed");
    expect(reload).not.toHaveBeenCalled();
    expect(kept.has(RELOADED_KEY)).toBe(false);
  });
  it("never reloads by itself where it cannot remember that it did", async () => {
    const { reload, tab } = tabWith({ blocked: true });
    expect(await settled(pageChunk(lost, tab))).toBe("failed");
    expect(reload).not.toHaveBeenCalled();
    expect(await pageChunk(async () => "code", tab)).toBe("code");
  });
});

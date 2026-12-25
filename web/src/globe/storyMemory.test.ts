import { describe, expect, it } from "vitest";
import { DISMISSED_KEY, FIRST_VISIT_KEY, isFirstVisit, isTutorialSeen, readDismissed, rememberDismissed, rememberTutorial, rememberVisit, TUTORIAL_KEY } from "./storyMemory";

/** A stand-in for localStorage; ``broken`` throws as a blocked one does. */
function store(initial: Record<string, string> = {}, broken = false) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => { if (broken) throw new Error("blocked"); return data.get(k) ?? null; },
    setItem: (k: string, v: string) => { if (broken) throw new Error("blocked"); data.set(k, v); },
  };
}

describe("what the invitation remembers between visits", () => {
  it("knows a first visit, and remembers that one happened", () => {
    const s = store();
    expect(isFirstVisit(s)).toBe(true);
    rememberVisit(s);
    expect(s.data.get(FIRST_VISIT_KEY)).toBe("1");
    expect(isFirstVisit(s)).toBe(false);
  });

  it("remembers that the guided tour ended, apart from the first visit, which may go on", () => {
    const s = store();
    expect(isTutorialSeen(s)).toBe(false);
    rememberTutorial(s);
    expect(s.data.get(TUTORIAL_KEY)).toBe("1");
    expect(isTutorialSeen(s)).toBe(true);
    expect(isFirstVisit(s)).toBe(true);
  });

  it("remembers each dismissed story, without forgetting the earlier ones", () => {
    const s = store();
    expect(readDismissed(s).size).toBe(0);
    rememberDismissed(s, "eonet-1");
    const after = rememberDismissed(s, "sight-etna");
    expect([...after]).toEqual(["eonet-1", "sight-etna"]);
    expect([...readDismissed(s)]).toEqual(["eonet-1", "sight-etna"]);
  });

  it("keeps only the latest 50, so the list cannot grow without end", () => {
    const s = store();
    for (let i = 0; i < 60; i++) rememberDismissed(s, `eonet-${i}`);
    const kept = readDismissed(s);
    expect(kept.size).toBe(50);
    expect(kept.has("eonet-9")).toBe(false);
    expect(kept.has("eonet-59")).toBe(true);
  });

  it("reads a damaged or foreign value as nothing dismissed", () => {
    for (const bad of ["not json", "{\"a\":1}", "[1,2]", "null"]) {
      expect(readDismissed(store({ [DISMISSED_KEY]: bad })).size).toBe(0);
    }
    expect([...readDismissed(store({ [DISMISSED_KEY]: "[\"eonet-1\", 3]" }))]).toEqual(["eonet-1"]);
  });

  it("ignores a stored list too long to be its own, and reads at most the latest 50", () => {
    expect(readDismissed(store({ [DISMISSED_KEY]: JSON.stringify(Array.from({ length: 2000 }, (_, i) => `eonet-${i}`)) })).size).toBe(0);
    const many = Array.from({ length: 80 }, (_, i) => `e${i}`);
    const read = readDismissed(store({ [DISMISSED_KEY]: JSON.stringify(many) }));
    expect(read.size).toBe(50);
    expect(read.has("e79")).toBe(true);
    expect(read.has("e29")).toBe(false);
  });

  it("works on with storage blocked: every visit is a first one and nothing is remembered", () => {
    const s = store({}, true);
    expect(isFirstVisit(s)).toBe(true);
    expect(() => rememberVisit(s)).not.toThrow();
    expect([...rememberDismissed(s, "eonet-1")]).toEqual(["eonet-1"]);
    expect(readDismissed(s).size).toBe(0);
    expect(isFirstVisit(null)).toBe(true);
    expect(() => rememberTutorial(s)).not.toThrow();
    expect(isTutorialSeen(s)).toBe(false);
    expect(isTutorialSeen(null)).toBe(false);
  });
});

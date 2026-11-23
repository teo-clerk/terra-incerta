import { describe, expect, it } from "vitest";
import { delayAfter, locationsUrl, MAX_BACKOFF_MS, OVERLAP_MS, POLL_MS, retryAfterMs, startShipFeed, type FeedDeps, type ShipFeedView } from "./feed";

const T = Date.parse("2026-11-23T10:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

function locations(updatedMs: number, ships: { mmsi: number; atMs: number }[]) {
  return {
    type: "FeatureCollection", dataUpdatedTime: iso(updatedMs),
    features: ships.map(({ mmsi, atMs }) => ({
      mmsi, type: "Feature", geometry: { type: "Point", coordinates: [25, 60] },
      properties: { mmsi, sog: 10, cog: 90, navStat: 0, rot: 0, posAcc: true, raim: false, heading: 90, timestamp: 1, timestampExternal: atMs },
    })),
  };
}

type Answer = { status: number; retryAfter?: string | null; json?: unknown } | Error;

/** A feed whose timers, clock, tab visibility and answers the test drives. */
function harness(answers: Answer[], { visible = true } = {}) {
  let now = T;
  let shown = visible;
  const timers: { at: number; fn: () => void; live: boolean }[] = [];
  const asked: string[] = [];
  const views: ShipFeedView[] = [];
  const onShow = new Set<() => void>();
  const deps: FeedDeps = {
    fetchJson: async (url) => {
      asked.push(url);
      const a = answers.shift() ?? new Error("no answer left");
      if (a instanceof Error) throw a;
      return { status: a.status, retryAfter: a.retryAfter ?? null, json: a.json ?? null };
    },
    schedule: (fn, ms) => {
      const t = { at: now + ms, fn, live: true };
      timers.push(t);
      return () => { t.live = false; };
    },
    now: () => now,
    visible: () => shown,
    onVisibility: (cb) => { onShow.add(cb); return () => onShow.delete(cb); },
    onView: (v) => views.push(v),
  };
  const settle = () => new Promise((r) => setTimeout(r, 0));
  return {
    deps, asked, views,
    async advance(ms: number) {
      const until = now + ms;
      for (;;) {
        const due = timers.filter((t) => t.live && t.at <= until).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        now = due.at;
        due.live = false;
        due.fn();
        await settle();
      }
      now = until;
    },
    async show(on: boolean) { shown = on; for (const cb of onShow) cb(); await settle(); },
    settle,
    pending: () => timers.filter((t) => t.live).length,
  };
}

describe("locationsUrl", () => {
  it("asks for every ship first, then for what came after the last update less a margin", () => {
    expect(locationsUrl(null)).toBe("https://meri.digitraffic.fi/api/ais/v1/locations");
    expect(locationsUrl(T)).toBe(`https://meri.digitraffic.fi/api/ais/v1/locations?from=${T - OVERLAP_MS}`);
  });
});

describe("delayAfter and retryAfterMs", () => {
  it("polls once a minute, and backs off doubling on failures up to a ceiling", () => {
    expect(delayAfter({ kind: "ok" }, 0)).toBe(POLL_MS);
    expect(delayAfter({ kind: "failed" }, 1)).toBe(2 * POLL_MS);
    expect(delayAfter({ kind: "failed" }, 3)).toBe(8 * POLL_MS);
    expect(delayAfter({ kind: "failed" }, 30)).toBe(MAX_BACKOFF_MS);
  });

  it("waits as long as a throttled answer asks, and never less than its own back-off", () => {
    expect(delayAfter({ kind: "throttled", retryAfterMs: 600_000 }, 1)).toBe(600_000);
    expect(delayAfter({ kind: "throttled", retryAfterMs: 1_000 }, 1)).toBe(2 * POLL_MS);
    expect(delayAfter({ kind: "throttled", retryAfterMs: 3_600_000 }, 1)).toBe(MAX_BACKOFF_MS);
  });

  it("reads Retry-After in seconds or as a date", () => {
    expect(retryAfterMs("120", T)).toBe(120_000);
    expect(retryAfterMs(new Date(T + 90_000).toUTCString(), T)).toBe(90_000);
    expect(retryAfterMs("soon", T)).toBeNull();
    expect(retryAfterMs(null, T)).toBeNull();
  });
});

describe("startShipFeed", () => {
  it("asks at once, then every minute for what is new, and keeps each ship's fixes", async () => {
    const h = harness([
      { status: 200, json: locations(T - 5_000, [{ mmsi: 230999001, atMs: T - 30_000 }]) },
      { status: 200, json: locations(T + 55_000, [{ mmsi: 230999001, atMs: T + 50_000 }]) },
    ]);
    const stop = startShipFeed(h.deps);
    await h.settle();
    expect(h.asked).toEqual([locationsUrl(null)]);
    expect(h.views.at(-1)).toMatchObject({ state: "live", updatedMs: T - 5_000 });
    await h.advance(POLL_MS);
    expect(h.asked[1]).toBe(locationsUrl(T - 5_000));
    expect(h.views.at(-1)!.fleet.get(230999001)!.fixes.map((f) => f.atMs)).toEqual([T - 30_000, T + 50_000]);
    stop();
    expect(h.pending()).toBe(0);
  });

  it("says it is loading before the first answer and failed if that fails, then tries again later", async () => {
    const h = harness([new Error("offline"), { status: 200, json: locations(T, []) }]);
    startShipFeed(h.deps);
    expect(h.views[0]).toMatchObject({ state: "loading" });
    await h.settle();
    expect(h.views.at(-1)).toMatchObject({ state: "failed", message: "offline" });
    await h.advance(2 * POLL_MS);
    expect(h.views.at(-1)).toMatchObject({ state: "live" });
  });

  it("backs off as long as a throttled answer asks and says so", async () => {
    const h = harness([{ status: 429, retryAfter: "300" }, { status: 200, json: locations(T, []) }]);
    startShipFeed(h.deps);
    await h.settle();
    expect(h.views.at(-1)).toMatchObject({ state: "failed", throttled: true });
    await h.advance(299_000);
    expect(h.asked).toHaveLength(1);
    await h.advance(1_000);
    expect(h.asked).toHaveLength(2);
    expect(h.views.at(-1)).toMatchObject({ state: "live", throttled: false });
  });

  it("keeps the ships it has, marked stale, when later answers fail", async () => {
    const h = harness([{ status: 200, json: locations(T, [{ mmsi: 230999001, atMs: T - 1_000 }]) }, { status: 503 }, { status: 503 }]);
    startShipFeed(h.deps);
    await h.settle();
    await h.advance(POLL_MS);
    expect(h.views.at(-1)).toMatchObject({ state: "live" });
    await h.advance(2 * POLL_MS);
    expect(h.views.at(-1)!.state).toBe("stale");
    expect(h.views.at(-1)!.fleet.size).toBe(1);
  });

  it("refuses an answer that is not a list of ships, as a failure", async () => {
    const h = harness([{ status: 200, json: { hello: "world" } }]);
    startShipFeed(h.deps);
    await h.settle();
    expect(h.views.at(-1)).toMatchObject({ state: "failed" });
    expect(h.views.at(-1)!.message).toMatch(/not a list of ships/);
  });

  it("asks nothing while the tab is hidden, and asks at once when it is shown and a poll is due", async () => {
    const h = harness([{ status: 200, json: locations(T, []) }, { status: 200, json: locations(T + 120_000, []) }], { visible: false });
    startShipFeed(h.deps);
    await h.settle();
    expect(h.asked).toHaveLength(0);
    await h.show(true);
    expect(h.asked).toHaveLength(1);
    await h.show(false);
    await h.advance(5 * POLL_MS);
    expect(h.asked).toHaveLength(1);
    await h.show(true);
    expect(h.asked).toHaveLength(2);
  });

  it("asks for every ship again after a long absence, rather than hours of changes", async () => {
    const h = harness([{ status: 200, json: locations(T, []) }, { status: 200, json: locations(T, []) }]);
    startShipFeed(h.deps);
    await h.settle();
    await h.show(false);
    await h.advance(3 * 3_600_000);
    await h.show(true);
    expect(h.asked[1]).toBe(locationsUrl(null));
  });

  it("measures how far the visitor's clock is behind Digitraffic's, and reads reports by Digitraffic's time", async () => {
    // Digitraffic updated its data five minutes after the visitor's clock says it is: that clock is behind.
    const h = harness([{ status: 200, json: locations(T + 300_000, [{ mmsi: 230999001, atMs: T + 240_000 }]) }]);
    startShipFeed(h.deps);
    await h.settle();
    const view = h.views.at(-1)!;
    expect(view.skewMs).toBe(300_000);
    // The report four minutes "ahead" of the visitor's clock is a minute old by Digitraffic's, and kept.
    expect(view.fleet.get(230999001)!.last.atMs).toBe(T + 240_000);
  });

  it("never sets a clock that runs ahead back: a stale feed must not look fresh", async () => {
    const h = harness([{ status: 200, json: locations(T - 1_800_000, [{ mmsi: 230999001, atMs: T - 1_900_000 }]) }]);
    startShipFeed(h.deps);
    await h.settle();
    expect(h.views.at(-1)!.skewMs).toBe(0);
  });

  it("asks nothing once stopped, even if an answer arrives after", async () => {
    const h = harness([{ status: 200, json: locations(T, [{ mmsi: 230999001, atMs: T }]) }]);
    const stop = startShipFeed(h.deps);
    stop();
    await h.settle();
    expect(h.views.filter((v) => v.state === "live")).toHaveLength(0);
    await h.advance(10 * POLL_MS);
    expect(h.asked).toHaveLength(1);
  });
});

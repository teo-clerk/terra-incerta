import { describe, expect, it } from "vitest";
import type { ShipFeedView } from "./feed";
import { shipsWhen } from "./ShipsPlate";
import { shipsStatus } from "./useShips";

const NOW = new Date("2026-11-23T10:05:00Z");
const view = (over: Partial<ShipFeedView>): ShipFeedView =>
  ({ state: "live", fleet: new Map(), updatedMs: Date.parse("2026-11-23T10:02:00Z"), skipped: 0, skewMs: 0, throttled: false, message: null, ...over });

describe("the ships' plate in words", () => {
  it("says where the ships come from and how fresh", () => {
    expect(shipsWhen(view({}), NOW)).toBe("Reports from Digitraffic, as of 10:02 UTC, 3 minutes ago.");
    expect(shipsWhen(view({ state: "stale" }), NOW)).toBe("Digitraffic has not answered lately: the ships are its reports, as of 10:02 UTC, 3 minutes ago.");
  });

  it("says why there are none yet", () => {
    expect(shipsWhen(view({ state: "loading", updatedMs: null }), NOW)).toBe("Asking Digitraffic for the ships…");
    expect(shipsWhen(view({ state: "failed", updatedMs: null, message: "Digitraffic answered 503" }), NOW))
      .toBe("The ships did not load: Digitraffic answered 503. Trying again shortly.");
    expect(shipsWhen(view({ state: "failed", updatedMs: null, throttled: true }), NOW)).toBe("Digitraffic asked to be asked less often; trying again shortly.");
  });

  it("says aloud only the state, never the age as it ticks on", () => {
    expect(shipsStatus("live", false)).toBe("Ships drawn.");
    expect(shipsStatus("off", false)).toBe("");
    expect(shipsStatus("loading", false)).toBe("Asking Digitraffic for the ships…");
    expect(shipsStatus("failed", true)).toBe("Digitraffic asked to be asked less often.");
    expect(shipsStatus("failed", false)).toBe("The ships did not load.");
    expect(shipsStatus("stale", false)).toBe("Digitraffic has not answered lately.");
  });
});

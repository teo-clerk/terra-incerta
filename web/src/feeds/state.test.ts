import { describe, expect, it } from "vitest";
import { ageSentence, feedState } from "./state";

const NOW = new Date("2026-11-22T14:47:00Z");
const THREE_HOURLY = { everyMs: 3 * 3_600_000 };
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

describe("a feed's state", () => {
  it("is live within two of its refreshes, stale after, and unavailable when there is no file", () => {
    expect(feedState({ trueAt: ago(30), partial: [] }, NOW, THREE_HOURLY)).toBe("live");
    expect(feedState({ trueAt: ago(359), partial: [] }, NOW, THREE_HOURLY)).toBe("live");
    expect(feedState({ trueAt: ago(361), partial: [] }, NOW, THREE_HOURLY)).toBe("stale");
    expect(feedState(null, NOW, THREE_HOURLY)).toBe("unavailable");
  });

  it("is partial when some of its parts are kept from an older fetch, unless the whole is stale", () => {
    expect(feedState({ trueAt: ago(30), partial: ["geo"] }, NOW, THREE_HOURLY)).toBe("partial");
    expect(feedState({ trueAt: ago(600), partial: ["geo"] }, NOW, THREE_HOURLY)).toBe("stale");
  });
});

describe("a feed's age in words", () => {
  it("gives the time it is true for and how long ago, in minutes, hours or days", () => {
    expect(ageSentence(ago(32), NOW)).toBe("as of 14:15 UTC, 32 minutes ago");
    expect(ageSentence(ago(1), NOW)).toBe("as of 14:46 UTC, 1 minute ago");
    expect(ageSentence(ago(0.2), NOW)).toBe("as of 14:46 UTC, just now");
    expect(ageSentence(ago(5 * 60 + 2), NOW)).toBe("as of 09:45 UTC, 5 hours ago");
  });

  it("names the day once it is not today's, and never says a time to come is past", () => {
    expect(ageSentence(new Date("2026-11-21T22:10:00Z"), NOW)).toBe("as of 21 Nov 2026, 22:10 UTC, 16 hours ago");
    expect(ageSentence(new Date("2026-11-19T09:00:00Z"), NOW)).toBe("as of 19 Nov 2026, 09:00 UTC, 3 days ago");
    expect(ageSentence(new Date("2026-11-22T14:50:00Z"), NOW)).toBe("as of 14:50 UTC, just now");
  });
});

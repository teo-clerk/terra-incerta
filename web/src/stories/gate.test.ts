import { describe, expect, it } from "vitest";
import type { Chapter } from "./format";
import { pictureGate } from "./gate";

const chapter = (picture?: Chapter["picture"]): Pick<Chapter, "picture"> => ({ picture });

describe("what a chapter waits for before its time moves", () => {
  it("waits for nothing without a picture", () => {
    expect(pictureGate(chapter(), { asked: false, pair: "idle", burn: "idle", severity: true })).toBeNull();
  });

  it("waits for the visitor's yes before anything is asked of the archive", () => {
    expect(pictureGate(chapter("pair"), { asked: false, pair: "idle", burn: "idle", severity: true })).toBe("consent");
    expect(pictureGate(chapter("severity"), { asked: false, pair: "idle", burn: "idle", severity: true })).toBe("consent");
  });

  it("then for the search, and for severity's count of the burned area", () => {
    expect(pictureGate(chapter("pair"), { asked: true, pair: "idle", burn: "idle", severity: true })).toBe("searching");
    expect(pictureGate(chapter("pair"), { asked: true, pair: "searching", burn: "idle", severity: true })).toBe("searching");
    expect(pictureGate(chapter("pair"), { asked: true, pair: "ready", burn: "idle", severity: true })).toBeNull();
    expect(pictureGate(chapter("severity"), { asked: true, pair: "ready", burn: "idle", severity: true })).toBe("measuring");
    expect(pictureGate(chapter("severity"), { asked: true, pair: "ready", burn: "measuring", severity: true })).toBe("measuring");
    expect(pictureGate(chapter("severity"), { asked: true, pair: "ready", burn: "done", severity: true })).toBeNull();
  });

  it("goes on, saying so, when there is no pair or the archive or the count failed", () => {
    expect(pictureGate(chapter("pair"), { asked: true, pair: "none", burn: "idle", severity: true })).toBeNull();
    expect(pictureGate(chapter("pair"), { asked: true, pair: "error", burn: "idle", severity: true })).toBeNull();
    expect(pictureGate(chapter("severity"), { asked: true, pair: "none", burn: "idle", severity: true })).toBeNull();
    expect(pictureGate(chapter("severity"), { asked: true, pair: "ready", burn: "error", severity: true })).toBeNull();
  });

  it("does not wait for a count that never starts: the pictures lack the bands burn severity needs", () => {
    expect(pictureGate(chapter("severity"), { asked: true, pair: "ready", burn: "idle", severity: false })).toBeNull();
    expect(pictureGate(chapter("pair"), { asked: true, pair: "ready", burn: "idle", severity: false })).toBeNull();
  });
});

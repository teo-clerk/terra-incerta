import { describe, expect, it } from "vitest";
import { ByteLru } from "./lru";

describe("a cache capped in bytes, not entries", () => {
  it("drops the least recently used entries once over its cap", () => {
    const lru = new ByteLru<Uint8Array>(10, (v) => v.byteLength);
    lru.set("a", new Uint8Array(4));
    lru.set("b", new Uint8Array(4));
    lru.get("a"); // a is now the most recent
    lru.set("c", new Uint8Array(4));
    expect(lru.has("a")).toBe(true);
    expect(lru.has("b")).toBe(false);
    expect(lru.bytes).toBe(8);
  });

  it("never keeps a single entry larger than the whole cap, and replaces in place", () => {
    const lru = new ByteLru<Uint8Array>(10, (v) => v.byteLength);
    lru.set("huge", new Uint8Array(11));
    expect(lru.has("huge")).toBe(false);
    lru.set("x", new Uint8Array(3));
    lru.set("x", new Uint8Array(5));
    expect(lru.bytes).toBe(5);
    lru.clear();
    expect(lru.bytes).toBe(0);
  });
});

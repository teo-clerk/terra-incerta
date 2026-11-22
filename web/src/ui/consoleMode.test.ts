import { describe, expect, it } from "vitest";
import { storedConsoleMode } from "./consoleMode";

describe("console mode remembered in this browser", () => {
  it("is on only when the browser stored it on", () => {
    const store = (v: string | null) => ({ getItem: () => v });
    expect(storedConsoleMode(store("on"))).toBe(true);
    expect(storedConsoleMode(store("off"))).toBe(false);
    expect(storedConsoleMode(store(null))).toBe(false);
    expect(storedConsoleMode(store("1"))).toBe(false);
  });

  it("is off when storage cannot be read (a private window, blocked site data)", () => {
    expect(storedConsoleMode(null)).toBe(false);
    expect(storedConsoleMode({ getItem: () => { throw new Error("SecurityError"); } })).toBe(false);
  });
});

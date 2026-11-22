import { beforeEach, describe, expect, it, vi } from "vitest";

// Each test gets a fresh module: what a visitor allowed lasts the visit, so it must not leak from one test to another.
let ask: typeof import("./ask");
beforeEach(async () => {
  vi.resetModules();
  ask = await import("./ask");
});

const asking = (url: string) => ({ ask_first: true, tiles: { url } });
const EUMETVIEW = asking("https://view.eumetsat.int/geoserver/mtg_fd/ows?BBOX={westProjected},{southProjected}&TIME={time}");

describe("a layer from a new host", () => {
  it("names the host its tiles come from, or none", () => {
    expect(ask.hostOf(EUMETVIEW)).toBe("view.eumetsat.int");
    expect(ask.hostOf({ tiles: { url: null } })).toBeNull();
    expect(ask.hostOf({ tiles: { url: "not a url" } })).toBeNull();
  });

  it("may not be asked until the visitor turns it on, then may for the visit; other layers always may", () => {
    const other = asking("https://other.example.org/{z}/{x}/{y}.png");
    expect(ask.mayAsk({ tiles: { url: "https://gibs.earthdata.nasa.gov/x" } })).toBe(true);
    expect(ask.mayAsk(EUMETVIEW)).toBe(false);
    ask.allowAsking(EUMETVIEW);
    expect(ask.mayAsk(EUMETVIEW)).toBe(true);
    // The same host under another row is the same host; a different host is not.
    expect(ask.mayAsk(asking("https://view.eumetsat.int/geoserver/msg_iodc/ows?TIME={time}"))).toBe(true);
    expect(ask.mayAsk(other)).toBe(false);
  });

  it("never allows a layer without a host, and allowing a layer that does not ask changes nothing", () => {
    const hostless = { ask_first: true, tiles: { url: null } };
    ask.allowAsking(hostless);
    expect(ask.mayAsk(hostless)).toBe(false);
    ask.allowAsking({ tiles: { url: "https://third.example.org/x" } });
    expect(ask.mayAsk(asking("https://third.example.org/x"))).toBe(false);
  });
});

describe("a credit's year", () => {
  it("is the year of the frame or day shown, else this year", () => {
    expect(ask.withYear("EUMETSAT Meteosat product {year}", "2026-11-22T12:00:00Z")).toBe("EUMETSAT Meteosat product 2026");
    expect(ask.withYear("EUMETSAT {year}", "2027-01-02")).toBe("EUMETSAT 2027");
    expect(ask.withYear("EUMETSAT {year}", "")).toBe(`EUMETSAT ${new Date().getUTCFullYear()}`);
    expect(ask.withYear("NASA GIBS", "2026-11-22")).toBe("NASA GIBS");
  });
});

describe("a press on a row's switch", () => {
  const PLAIN = { tiles: { url: "https://gibs.earthdata.nasa.gov/x" } };

  it("asks a new host when it turns the row on, and turns rows on and off as pressed", () => {
    expect(ask.press(EUMETVIEW, false, true)).toEqual({ on: true });
    expect(ask.mayAsk(EUMETVIEW)).toBe(true);
    expect(ask.press(EUMETVIEW, true, false)).toEqual({ on: false });
    expect(ask.press(PLAIN, false, true)).toEqual({ on: true });
    expect(ask.press(PLAIN, true, false)).toEqual({ on: false });
  });

  it("on a row something else turned on before its host was asked, asks it and keeps the row on", () => {
    // The checkbox showed checked (a hold or a story turned it on), so the press unchecks it.
    expect(ask.press(EUMETVIEW, true, false)).toEqual({ on: true });
    expect(ask.mayAsk(EUMETVIEW)).toBe(true);
    // Once asked, the next press turns it off as usual.
    expect(ask.press(EUMETVIEW, true, false)).toEqual({ on: false });
  });

  it("turning a row off never asks its host", () => {
    expect(ask.press(EUMETVIEW, false, false)).toEqual({ on: false });
    expect(ask.mayAsk(EUMETVIEW)).toBe(false);
  });
});

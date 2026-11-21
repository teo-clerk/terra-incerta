import { describe, expect, it } from "vitest";
import { EVENTS_BELOW, NAMES_FROM, NAMES_FULL, reveal } from "./reveal";

const HOME_KM = 16_600;
const landing = { drawer: null, card: null, heightKm: HOME_KM, homeKm: HOME_KM } as const;

describe("what the globe draws", () => {
  it("draws only the satellites' dots at the landing view: no names, tracks, events or place names", () => {
    expect(reveal(landing)).toEqual({ satelliteDetail: false, events: false, names: 0 });
  });

  it("names the satellites and paints their strips while their tab or a satellite's card is open", () => {
    expect(reveal({ ...landing, drawer: "satellites" }).satelliteDetail).toBe(true);
    expect(reveal({ ...landing, card: "satellite" }).satelliteDetail).toBe(true);
    expect(reveal({ ...landing, drawer: "places" }).satelliteDetail).toBe(false);
    expect(reveal({ ...landing, card: "point" }).satelliteDetail).toBe(false);
  });

  it("shows the events while their tab or an event's card is open, at any height", () => {
    expect(reveal({ ...landing, drawer: "events" }).events).toBe(true);
    expect(reveal({ ...landing, card: "event" }).events).toBe(true);
    expect(reveal({ ...landing, card: "satellite" }).events).toBe(false);
  });

  it("shows the events once the camera comes below a share of the landing height", () => {
    expect(reveal({ ...landing, heightKm: HOME_KM * EVENTS_BELOW }).events).toBe(false);
    expect(reveal({ ...landing, heightKm: HOME_KM * EVENTS_BELOW - 1 }).events).toBe(true);
  });

  it("fades the place names in between two shares of the landing height", () => {
    expect(reveal({ ...landing, heightKm: HOME_KM * NAMES_FROM }).names).toBe(0);
    expect(reveal({ ...landing, heightKm: HOME_KM * NAMES_FULL }).names).toBe(1);
    expect(reveal({ ...landing, heightKm: HOME_KM * (NAMES_FROM + NAMES_FULL) / 2 }).names).toBeCloseTo(0.5, 10);
    expect(reveal({ ...landing, heightKm: 300 }).names).toBe(1);
    expect(reveal({ ...landing, heightKm: HOME_KM * 3 }).names).toBe(0);
  });

  it("shows the names while the Layers tab is open, where they are switched on and off", () => {
    expect(reveal({ ...landing, drawer: "layers" }).names).toBe(1);
  });

  it("keeps every rule relative to the landing height, which changes with the window", () => {
    const narrow = { ...landing, homeKm: 9_000 };
    expect(reveal({ ...narrow, heightKm: 9_000 })).toEqual({ satelliteDetail: false, events: false, names: 0 });
    expect(reveal({ ...narrow, heightKm: 5_000 }).events).toBe(true);
  });

  it("draws everything when the landing height is not known yet, as the globe did before", () => {
    for (const homeKm of [0, Number.NaN, -1]) {
      expect(reveal({ ...landing, homeKm })).toEqual({ satelliteDetail: true, events: true, names: 1 });
    }
  });
});

import { describe, expect, it } from "vitest";
import { inFinland } from "./finland";

describe("a place in Finland, roughly", () => {
  it("takes Finnish places, from Åland to Nuorgam", () => {
    for (const [lat, lon] of [[60.17, 24.94], [60.05, 24.0], [60.1, 19.94], [65.01, 25.47], [68.66, 27.55], [69.9, 27.0], [62.6, 29.76], [63.1, 21.6]]) {
      expect(inFinland(lat, lon), `${lat},${lon}`).toBe(true);
    }
  });
  it("leaves out its neighbours inside Finland's bounding box", () => {
    for (const [lat, lon] of [[59.44, 24.75], [59.94, 30.31], [66.0, 21.0], [67.85, 20.22], [69.65, 18.96], [61.0, 31.0], [64.0, 31.5]]) {
      expect(inFinland(lat, lon), `${lat},${lon}`).toBe(false);
    }
  });
});

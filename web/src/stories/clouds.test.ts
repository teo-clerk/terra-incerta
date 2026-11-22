import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Layer } from "../lib/types";
import { CLOUD_ROW, cloudDisc, DISCS } from "./clouds";

const registry = JSON.parse(readFileSync(new URL("../../public/data/layers.json", import.meta.url), "utf8")) as { layers: Layer[] };

describe("which cloud disc sees a storm", () => {
  it("names the registry's three discs under the clouds row, each drawn over its own sub-point", () => {
    for (const d of DISCS) {
      const row = registry.layers.find((l) => l.id === d.row)!;
      expect(row.id === CLOUD_ROW || row.part_of === CLOUD_ROW).toBe(true);
      const [lo, hi] = row.tiles.lon_band!;
      expect(d.subLon >= lo && d.subLon <= hi).toBe(true);
    }
  });

  it("sees XAVIER from GOES-West, the Gulf from GOES-East and Guam from Himawari", () => {
    expect(cloudDisc(-11.6, -167.6, registry.layers)?.name).toBe("GOES-West");
    expect(cloudDisc(25, -90, registry.layers)?.name).toBe("GOES-East");
    expect(cloudDisc(13.4, 144.8, registry.layers)?.name).toBe("Himawari-9");
  });

  it("sees nothing over the Arabian Sea or Madagascar: the bands reach there, the discs do not (Meteosat's rows do)", () => {
    expect(cloudDisc(15, 62, registry.layers)).toBeNull();
    expect(cloudDisc(-18, 45, registry.layers)).toBeNull();
    expect(cloudDisc(15, 5, registry.layers)).toBeNull();
  });

  it("still sees the eastern Atlantic from GOES-East, where Cape Verde storms form", () => {
    expect(cloudDisc(15, -25, registry.layers)?.name).toBe("GOES-East");
  });
});

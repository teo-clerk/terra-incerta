import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ElementsFile, LayerRegistry } from "../lib/types";
import { MISSIONS, missionFor } from "./missions";

const here = dirname(fileURLToPath(import.meta.url));
const read = <T,>(file: string) => JSON.parse(readFileSync(join(here, "..", "..", "public", "data", file), "utf8")) as T;
const elements = read<ElementsFile>("elements.json");
const registry = read<LayerRegistry>("layers.json");

describe("the field guide's hand-written content", () => {
  it("covers every satellite in the published fleet", () => {
    for (const s of elements.satellites) expect(missionFor(s), s.name).not.toBeNull();
  });
  it("only switches on layers that exist in the registry", () => {
    const ids = new Set(registry.layers.map((l) => l.id));
    for (const m of Object.values(MISSIONS)) for (const id of m.seesLayers) expect(ids.has(id), `${m.key}: ${id}`).toBe(true);
  });
  it("says every mission in two plain sentences at most, and links only https pages", () => {
    for (const m of Object.values(MISSIONS)) {
      expect(m.plain.split(/(?<=[.!?])\s/).length, m.key).toBeLessThanOrEqual(2);
      expect(m.goodFor.length, m.key).toBeGreaterThan(0);
      expect(m.howItWorks.length, m.key).toBeGreaterThan(0);
      for (const link of m.links) expect(link.url.startsWith("https://"), link.url).toBe(true);
    }
  });
  it("returns null for a mission it has never heard of, rather than a wrong card", () => {
    expect(missionFor({ mission: "Mystery-1" })).toBeNull();
  });
});

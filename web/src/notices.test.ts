import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("publishes the third-party notices with the site, word for word (minified code drops the files' headers)", () => {
  const root = readFileSync(new URL("../../THIRD_PARTY_NOTICES.md", import.meta.url), "utf8");
  const served = readFileSync(new URL("../public/THIRD_PARTY_NOTICES.txt", import.meta.url), "utf8");
  expect(served).toBe(root);
});

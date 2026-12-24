// Every colour, size or font the code asks for by CSS custom property must exist in a stylesheet. An undeclared
// var(--x) is not an error anywhere: an SVG stroke silently becomes "none" and a fill turns black, which is how the
// Lab's charts went blank when the palette was renamed.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = "src";
const NAME = "--[\\w-]+";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|css)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** Every stylesheet under src, outside comments: the tokens may live in one file and be used in another. */
const stylesheets = sourceFiles(SRC).filter((f) => f.endsWith(".css"));
const css = stylesheets.map((f) => readFileSync(f, "utf8")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");

/** Declared in a stylesheet (outside comments), or set on an element's inline style by a component: a computed
 * style key, ``["--name" as string]: …``, the only way this code sets one. */
const declared = new Set([
  ...[...css.matchAll(new RegExp(`(${NAME})\\s*:`, "g"))].map((m) => m[1]),
  ...sourceFiles(SRC).filter((f) => f.endsWith(".tsx")).flatMap((f) =>
    [...readFileSync(f, "utf8").matchAll(new RegExp(`\\[\\s*"(${NAME})"\\s+as\\s+string\\s*\\]\\s*:`, "g"))].map((m) => m[1])),
]);

describe("CSS custom properties", () => {
  it("reads every stylesheet, not only the first", () => {
    for (const name of ["tokens", "base", "controls", "shell", "globe", "card", "story", "pages", "narrow", "forced"]) {
      expect(stylesheets).toContain(join(SRC, "styles", `${name}.css`));
    }
  });

  it("loads the stylesheets in cascade order, with the narrow-window overrides last but for forced colours", () => {
    const index = readFileSync(join(SRC, "styles", "index.css"), "utf8");
    const order = [...index.matchAll(/@import "\.\/([\w-]+)\.css";/g)].map((m) => m[1]);
    expect(order).toEqual(["tokens", "base", "controls", "shell", "globe", "card", "story", "pages", "narrow", "forced"]);
    expect(stylesheets.filter((f) => !f.endsWith("index.css")).length).toBe(order.length);
  });

  it("lets console mode redefine only the tokens calm mode declares", () => {
    const tokens = readFileSync(join(SRC, "styles", "tokens.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const block = (selector: string) => tokens.slice(tokens.indexOf(selector)).split("}")[0];
    const names = (text: string) => [...text.matchAll(new RegExp(`(${NAME})\\s*:`, "g"))].map((m) => m[1]);
    const calm = new Set(names(block(":root {")));
    const consoleNames = names(block('[data-mode="console"] {'));
    expect(consoleNames.length).toBeGreaterThan(0);
    expect(consoleNames.filter((n) => !calm.has(n))).toEqual([]);
  });

  it("are all declared in a stylesheet (or set inline by a component) before anything uses them", () => {
    const missing = [...sourceFiles(SRC), "index.html"].flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(new RegExp(`var\\((${NAME})`, "g"))].map((m) => m[1]).filter((name) => !declared.has(name)).map((name) => `${file}: ${name}`),
    );
    expect([...new Set(missing)]).toEqual([]);
  });
});

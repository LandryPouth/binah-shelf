import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "tokens.css"), "utf8");

/** The body of the `@media (prefers-reduced-motion: reduce)` block, braces balanced. */
function reducedMotionBlock(source: string): string {
  const start = source.indexOf("@media (prefers-reduced-motion: reduce)");
  expect(start).toBeGreaterThan(-1);
  let depth = 0;
  for (let i = source.indexOf("{", start); i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    if (source[i] === "}") depth -= 1;
    if (depth === 0) return source.slice(start, i + 1);
  }
  throw new Error("unbalanced reduced-motion block");
}

describe("prefers-reduced-motion", () => {
  const block = reducedMotionBlock(css);

  it.each(["[data-vaul-drawer]", "[data-vaul-overlay]", '[data-slot$="-content"]', '[data-slot$="-overlay"]'])(
    "stops the drawer and dialog motion of %s",
    (selector) => {
      const rule = block.slice(block.indexOf(selector));
      expect(block).toContain(selector);
      const body = rule.slice(rule.indexOf("{"), rule.indexOf("}"));
      expect(body).toMatch(/animation:\s*none\s*!important/);
      expect(body).toMatch(/transition:\s*none\s*!important/);
    },
  );

  it("stops every Binah keyframe utility, variant classes included", () => {
    const rule = block.slice(block.indexOf('[class*="animate-bs-"]'));
    expect(block).toContain('[class*="animate-bs-"]');
    expect(rule.slice(rule.indexOf("{"), rule.indexOf("}"))).toMatch(/animation:\s*none\s*!important/);
  });

  it.each(["bs-rise", "bs-letter", "bs-drop", "bs-drift", "bs-ribbon"])(
    "the home hero's %s is a Binah keyframe utility, so the rule above stops it",
    (name) => {
      expect(css).toMatch(new RegExp(`--animate-${name}:\\s*${name}\\s`));
      expect(css).toContain(`@keyframes ${name} {`);
    },
  );
});

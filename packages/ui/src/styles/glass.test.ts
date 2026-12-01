import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "tokens.css"), "utf8");

/** The body of `@utility <name> { … }`, braces balanced. */
function utility(name: string): string {
  const start = css.indexOf(`@utility ${name} {`);
  expect(start, name).toBeGreaterThan(-1);
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i += 1) {
    if (css[i] === "{") depth += 1;
    if (css[i] === "}") depth -= 1;
    if (depth === 0) return css.slice(start, i + 1);
  }
  throw new Error(`unbalanced @utility ${name}`);
}

/** The surface share of a recipe's main background (the line before any fallback). */
const share = (body: string) => Number(body.match(/^\s{2}background-color: color-mix\(in oklab, var\(--color-[a-z]+\) (\d+)%, transparent\);/m)?.[1]);

const ALL = ["glass", "glass-soft", "glass-bar", "glass-panel", "glass-dark"];

describe("glass", () => {
  it("the floating glass (tab bar, back-to-top pill, the search dock): a near-white frost, 92 % so no page text reads through, blur 20 px, prefixed for iOS Safari", () => {
    const glass = utility("glass");
    expect(share(glass)).toBe(92);
    expect(glass).toContain("-webkit-backdrop-filter: blur(20px) saturate(1.4);");
    expect(glass).toContain("\n  backdrop-filter: blur(20px) saturate(1.4);");
    expect(glass).toContain("box-shadow: var(--shadow-glass);");
    // Tokens only: no raw colour in the recipe.
    expect(glass).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(/i);
  });

  it.each(ALL)("%s is mostly opaque in a white-and-blue app (85 % surface or more)", (name) => {
    expect(share(utility(name))).toBeGreaterThanOrEqual(85);
  });

  it.each(ALL)("%s: -webkit- prefix, 95 % without backdrop-filter, opaque when less transparency is asked", (name) => {
    const body = utility(name);
    const blur = body.match(/\n {2}backdrop-filter: ([^;]+);/)?.[1];
    expect(blur).toBeDefined();
    expect(body).toContain(`-webkit-backdrop-filter: ${blur};`);
    const unsupported = body.slice(body.indexOf("@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))"));
    expect(unsupported).toMatch(/^@supports not[^{]*\{\s*background-color: color-mix\(in oklab, var\(--color-[a-z]+\) 95%, transparent\);/);
    const reduced = body.slice(body.indexOf("@media (prefers-reduced-transparency: reduce)"));
    expect(reduced).toMatch(/^@media[^{]*\{\s*background-color: var\(--color-[a-z]+\);/);
    expect(reduced).toContain("-webkit-backdrop-filter: none;");
    expect(reduced).toContain("backdrop-filter: none;");
  });

  it("the glass edge is a light ink hairline with a soft lift, no white inset rim", () => {
    const shadow = css.match(/--shadow-glass: ([^;]+);/)?.[1] ?? "";
    expect(shadow).toMatch(/^0 0 0 1px rgb\(17 21 27 \/ 0\.12\)/);
    expect(shadow).not.toContain("inset");
    // The lift stays soft: no layer darker than 0.25.
    for (const alpha of shadow.matchAll(/\/ (0\.\d+)\)/g)) expect(Number(alpha[1])).toBeLessThanOrEqual(0.25);
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "globals.css"), "utf8");

/** The declarations of the first `<selector> {` block at or after `from`. */
function block(selector: string, from = 0): string {
  const start = css.indexOf(`\n  ${selector} {`, from);
  expect(start, selector).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf("}", start) + 1);
}

describe("the document's scrollbar (story 16-04)", () => {
  it("no native bar on the document at any width: hidden in Firefox and in Chrome/Safari, the window still scrolls", () => {
    // After the Firefox-only `scrollbar-width: thin` of the @supports block, so it wins for <html>.
    const thin = css.indexOf("scrollbar-width: thin;");
    const hidden = css.indexOf("\n  html {\n    scrollbar-width: none;\n  }");
    expect(hidden).toBeGreaterThan(thin);
    expect(block("html::-webkit-scrollbar")).toContain("display: none;");
    // The page is never wrapped to scroll elsewhere: no overflow moved off the window.
    expect(block("html::-webkit-scrollbar")).not.toMatch(/overflow/);
    expect(css.slice(hidden, hidden + 60)).not.toMatch(/overflow/);
  });

  it("a stray natively scrolling container keeps the thin, trackless, token-coloured thumb", () => {
    expect(block("::-webkit-scrollbar")).toMatch(/width: 5px;[\s\S]*height: 5px;/);
    expect(block("::-webkit-scrollbar-track")).toContain("background: transparent;");
    const thumb = block("::-webkit-scrollbar-thumb");
    expect(thumb).toContain("var(--color-ink)");
    expect(thumb).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(/i);
  });
});

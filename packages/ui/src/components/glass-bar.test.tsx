import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GlassBar } from "./glass-bar.tsx";

const classesOf = (element: Element | null) => (element?.getAttribute("class") ?? "").split(/\s+/);

describe("GlassBar (story 16-04)", () => {
  it("a full-width bar wears the panel's glass", () => {
    const { container } = render(<GlassBar>Payer</GlassBar>);
    const classes = classesOf(container.firstElementChild);
    expect(classes).toContain("glass-panel");
    expect(classes).not.toContain("glass");
  });

  it("a floating island above the tab bar wears the floating glass, never the panel's inner rim", () => {
    const { container } = render(<GlassBar floating>4 boutiques</GlassBar>);
    const bar = container.firstElementChild;
    const classes = classesOf(bar);
    expect(classes).toContain("glass");
    expect(classes).not.toContain("glass-panel");
    expect(bar?.getAttribute("data-floating")).toBe("true");
  });
});

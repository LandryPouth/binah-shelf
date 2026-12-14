import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Input } from "./input.tsx";

// Story 16-04 (browser check of 14/12): a hidden file input kept the shared `w-full`, which beat
// `sr-only`'s 1 px; absolutely placed and 1 435 px wide, it pushed « Ajouter un livre » sideways.
describe("Input", () => {
  it("drops its own box when visually hidden (sr-only), so it stays 1 px", () => {
    const { container } = render(<Input type="file" className="sr-only" aria-label="Photos" />);
    const classes = container.querySelector("input")?.className.split(/\s+/) ?? [];
    expect(classes).toContain("sr-only");
    for (const box of ["w-full", "h-8", "px-2.5", "py-1", "border", "min-w-0"]) expect(classes).not.toContain(box);
  });

  it("keeps its box otherwise", () => {
    const { container } = render(<Input aria-label="Titre" className="mt-2" />);
    const classes = container.querySelector("input")?.className.split(/\s+/) ?? [];
    expect(classes).toEqual(expect.arrayContaining(["w-full", "h-8", "mt-2"]));
  });
});

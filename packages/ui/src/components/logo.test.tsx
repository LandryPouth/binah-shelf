import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Logo } from "./logo.tsx";

function clipIds(container: HTMLElement) {
  return [...container.querySelectorAll("clipPath")].map((clip) => clip.id);
}

describe("Logo", () => {
  it("two logos have distinct clip ids", () => {
    const { container } = render(
      <>
        <Logo size={38} />
        <Logo size={38} />
      </>,
    );
    const ids = clipIds(container);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    // Each mark draws its waves through its own clip path.
    for (const id of ids) {
      expect(container.querySelector(`[clip-path="url(#${id})"]`)?.querySelectorAll("circle")).toHaveLength(8);
    }
    expect(screen.getAllByRole("img", { name: "Binah Shelf" })).toHaveLength(2);
  });

  it("uses flat mark below 24px", () => {
    const { container } = render(<Logo size={16} />);
    expect(container.querySelector("clipPath")).toBeNull();
    expect(container.querySelector("svg")?.getAttribute("data-mark")).toBe("flat");
    expect(container.querySelectorAll("svg rect")).toHaveLength(3);
  });

  it("keeps the wave mark from 24px", () => {
    const { container } = render(<Logo size={24} variant="mark" />);
    expect(container.querySelector("svg")?.getAttribute("data-mark")).toBe("waves");
  });

  it("writes the wordmark Bi + Shlf, hidden from assistive tech behind the brand name", () => {
    const { container } = render(<Logo size={38} />);
    const wordmark = container.querySelector("[data-wordmark]");
    expect(wordmark?.textContent).toBe("BiShlf");
    expect(wordmark?.getAttribute("aria-hidden")).toBe("true");
    expect(wordmark?.querySelector(".text-accent-strong")?.textContent).toBe("Shlf");
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("Binah Shelf");
  });

  it("switches the wordmark colours on dark backgrounds", () => {
    const { container } = render(<Logo size={38} onDark />);
    const [bi, shlf] = [...container.querySelectorAll("[data-wordmark] span")];
    expect(bi?.className).toContain("text-paper");
    expect(shlf?.className).toContain("text-logo-wave-7");
  });

  it("draws the mark alone, or in one colour", () => {
    const mark = render(<Logo size={38} variant="mark" />);
    expect(mark.container.querySelector("[data-wordmark]")).toBeNull();
    mark.unmount();

    const { container } = render(<Logo size={38} variant="mono" />);
    expect(container.querySelector("svg")?.getAttribute("data-mark")).toBe("mono");
    expect(container.querySelector("clipPath")).toBeNull();
    expect(container.querySelector("[data-wordmark]")?.textContent).toBe("BiShlf");
  });
});

import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select.tsx";

const CITIES = Array.from({ length: 40 }, (_, i) => `Ville ${i + 1}`);

function LongSelect({ position }: { position?: "item-aligned" | "popper" }) {
  return (
    <Select defaultOpen defaultValue="Ville 20">
      <SelectTrigger aria-label="Ville">
        <SelectValue />
      </SelectTrigger>
      <SelectContent position={position}>
        {CITIES.map((city) => (
          <SelectItem key={city} value={city}>
            {city}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

// jsdom has no layout: give every element a list taller than its box, scrolled to the middle,
// so Radix sees content above and below, as a 40-city list in a 600 px window does.
const sizes = ["scrollHeight", "clientHeight", "scrollTop", "scrollIntoView"] as const;
const saved = sizes.map((key) => [key, Object.getOwnPropertyDescriptor(HTMLElement.prototype, key)] as const);

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get: () => 1600 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 300 });
  Object.defineProperty(HTMLElement.prototype, "scrollTop", { configurable: true, get: () => 600, set: () => {} });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, writable: true, value: () => {} });
});

afterEach(() => {
  for (const [key, descriptor] of saved) {
    if (descriptor) Object.defineProperty(HTMLElement.prototype, key, descriptor);
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[key];
  }
});

describe("Select (story 01-07)", () => {
  it.each(["item-aligned", "popper"] as const)(
    "a long list clips its content and scrolls in the Radix viewport, with the up and down buttons (%s)",
    async (position) => {
      render(<LongSelect position={position} />);
      const listbox = await screen.findByRole("listbox");
      const content = listbox.closest<HTMLElement>('[data-slot="select-content"]')!;
      // No native scrollbar on the content: it clips, the viewport scrolls.
      expect(content).toHaveClass("overflow-hidden");
      expect(content.className).not.toMatch(/overflow-(?:[xy]-)?(?:auto|scroll)/);
      const viewport = content.querySelector<HTMLElement>("[data-radix-select-viewport]")!;
      expect(viewport).not.toBeNull();
      // Radix scrolls the viewport itself and hides its native bar.
      expect(viewport.style.overflow).toMatch(/auto/);
      expect(document.documentElement.innerHTML).toMatch(/\[data-radix-select-viewport\]\{scrollbar-width:none/);
      expect(viewport).toContainElement(screen.getByRole("option", { name: "Ville 40" }));
      expect(content.querySelector('[data-slot="select-scroll-up-button"]')).not.toBeNull();
      expect(content.querySelector('[data-slot="select-scroll-down-button"]')).not.toBeNull();
    },
  );
});

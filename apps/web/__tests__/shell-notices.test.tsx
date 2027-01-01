import { GlassBar } from "@binah/ui/components/glass-bar";
import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ShellNotices } from "@/components/shell/shell-notices";
import { renderWithIntl } from "./intl";

vi.mock("next/navigation", () => ({
  usePathname: () => "/cart",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }),
}));

const notices = () => document.querySelector<HTMLElement>("[data-slot=shell-notices]")!;

/** The condition of the class that lifts the pills over a page's bar, as a selector on `<html>`. */
function lifted(): boolean {
  const rule = [...notices().classList].find((name) => name.endsWith("[--notice-lift:180px]"))!;
  return document.documentElement.matches(/\[(html.*)_&\]/.exec(rule)![1]!);
}

/** The pixels (nothing covered, 390 and 1440 px) are checked in Chrome: jsdom has no layout. */
describe("the shell's floating notices", () => {
  beforeEach(() => sessionStorage.clear());

  it("rise over a page's bar, even one with its own slot name (the cart's « Commander »)", () => {
    renderWithIntl(
      <>
        <GlassBar data-slot="cart-bar">Commander</GlassBar>
        <ShellNotices emailUnconfirmed />
      </>,
    );
    expect(lifted()).toBe(true);
  });

  it("stay just above the tab bar on a page without one", () => {
    renderWithIntl(<ShellNotices emailUnconfirmed />);
    expect(lifted()).toBe(false);
    expect(notices()).toHaveClass("[--notice-lift:calc(var(--tab-bar-height)+12px)]");
  });

  it("take their own room at the page's end, so its last lines scroll clear", () => {
    renderWithIntl(<ShellNotices emailUnconfirmed />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(notices()).toHaveClass("sticky");
    expect(notices()).not.toHaveClass("fixed");
  });

  it("take no room when there is nothing to say", () => {
    renderWithIntl(<ShellNotices />);
    expect(notices()).toBeEmptyDOMElement();
    expect(notices()).toHaveClass("empty:hidden");
  });
});

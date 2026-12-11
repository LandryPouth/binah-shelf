import { act, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { setViewport } from "../test/viewport.ts";
import { Overlay } from "./overlay.tsx";

function Harness({ placement }: { placement?: "center" | "side" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Adresses
      </button>
      <Overlay
        open={open}
        onOpenChange={setOpen}
        title="Adresses"
        description="Vos adresses de livraison"
        closeLabel="Fermer"
        placement={placement}
        footer={<button type="button">Ajouter une adresse</button>}
      >
        <p>Maison · Bastos</p>
      </Overlay>
    </>
  );
}

/** Closed: unmounted (Radix) or kept mounted in its closed state for the exit animation (vaul). */
function expectClosed() {
  const dialog = screen.queryByRole("dialog");
  if (dialog) expect(dialog).toHaveAttribute("data-state", "closed");
}

async function openOverlay() {
  const user = userEvent.setup();
  const trigger = screen.getByRole("button", { name: "Adresses" });
  await user.click(trigger);
  const dialog = await screen.findByRole("dialog", { name: "Adresses" });
  await waitFor(() => expect(dialog).toHaveAttribute("data-state", "open"));
  // focus moves into the overlay (trapped there while open)
  await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
  return { user, trigger, dialog };
}

describe("Overlay", () => {
  it("renders drawer on mobile", async () => {
    setViewport(390);
    render(<Harness />);
    const { dialog } = await openOverlay();
    expect(dialog).toHaveAttribute("data-overlay-mode", "drawer");
    expect(dialog.querySelector('[data-slot="drawer-handle"]')).toBeVisible();
    // no visible close button: the handle and the backdrop close (AC1, amended 2026-11-28)
    expect(screen.getByRole("button", { name: "Fermer" }).className.split(/\s+/)).toContain("sr-only");
    // footer buttons stack full width, last one first (column-reverse)
    expect(dialog.querySelector('[data-slot="overlay-footer"]')?.className).toContain("flex-col-reverse");
    expect(screen.getByText("Maison · Bastos")).toBeVisible();
  });

  it.each([390, 1440])("the hidden close button is reachable by keyboard and closes (%i px)", async (width) => {
    setViewport(width);
    render(<Harness />);
    const { user, trigger, dialog } = await openOverlay();
    const close = screen.getByRole("button", { name: "Fermer" });
    for (let i = 0; i < 10 && document.activeElement !== close; i += 1) await user.tab();
    expect(document.activeElement).toBe(close);
    await user.keyboard("{Enter}");
    await waitFor(() => expect(dialog).toHaveAttribute("data-state", "closed"));
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("placement side: a full-height panel on the right on desktop, the same drawer on mobile", async () => {
    setViewport(1440);
    const { unmount } = render(<Harness placement="side" />);
    const { dialog } = await openOverlay();
    expect(dialog).toHaveAttribute("data-overlay-mode", "panel");
    expect(dialog).toHaveClass("right-0", "h-full", "rounded-l-dialog");
    unmount();
    setViewport(390);
    render(<Harness placement="side" />);
    const opened = await openOverlay();
    expect(opened.dialog).toHaveAttribute("data-overlay-mode", "drawer");
  });

  it("renders dialog on desktop", async () => {
    setViewport(1440);
    render(<Harness />);
    const { dialog } = await openOverlay();
    expect(dialog).toHaveAttribute("data-overlay-mode", "dialog");
    expect(dialog.querySelector('[data-slot="drawer-handle"]')).toBeNull();
    // No close button drawn at any width (2026-11-28): Escape and the backdrop close.
    expect(screen.getByRole("button", { name: "Fermer" }).className.split(/\s+/)).toContain("sr-only");
    expect(screen.getByText("Vos adresses de livraison")).toBeVisible();
  });

  it.each([390, 1440])("escape and backdrop close and restore focus (%i px)", async (width) => {
    setViewport(width);
    const { unmount } = render(<Harness />);
    const first = await openOverlay();
    await first.user.keyboard("{Escape}");
    await waitFor(expectClosed);
    await waitFor(() => expect(first.trigger).toHaveFocus());
    unmount();

    render(<Harness />);
    const second = await openOverlay();
    const backdrop = document.querySelector<HTMLElement>('[data-slot$="-overlay"]');
    expect(backdrop).not.toBeNull();
    await second.user.click(backdrop!);
    await waitFor(expectClosed);
    await waitFor(() => expect(second.trigger).toHaveFocus());
  });

  it("switches mode on resize while open, keeping it open", async () => {
    const viewport = setViewport(1440);
    render(<Harness />);
    await openOverlay();
    act(() => viewport.resize(390));
    const dialog = await screen.findByRole("dialog", { name: "Adresses" });
    expect(dialog).toHaveAttribute("data-overlay-mode", "drawer");
  });

  it.each([
    [1440, "center", "px-10"],
    [1440, "side", "px-10"],
    [390, "center", "px-6"],
  ] as const)("the body's ScrollArea spans the panel edge to edge, its gutter inside the viewport (story 01-07, %i px, %s)", async (width, placement, gutter) => {
    setViewport(width);
    render(<Harness placement={placement} />);
    const { dialog } = await openOverlay();
    const horizontal = (el: Element) => el.className.split(/\s+/).filter((c) => /(^|:)-?(p|px|pl|pr|mx|ml|mr)-/.test(c));
    const body = dialog.querySelector<HTMLElement>('[data-slot="overlay-body"]')!;
    // The bar is drawn at the root's right edge: neither the root nor the panel holds it off that edge.
    expect(body.parentElement).toBe(dialog);
    expect(horizontal(body)).toEqual([]);
    // The panel keeps the Dialog's base `p-4`; Tailwind emits `px-*` after `p-*`, so `px-0` zeroes its sides.
    // Nothing else (side padding, margin, a breakpoint variant) may put space back between the bar and the edge.
    expect(horizontal(dialog).filter((c) => !/^p-/.test(c))).toEqual(["px-0"]);
    const viewport = body.querySelector<HTMLElement>("[data-slot=scroll-area-viewport]")!;
    expect(viewport).toContainElement(screen.getByText("Maison · Bastos"));
    expect(viewport).toHaveClass(gutter);
    // The head and the footer keep the same gutter.
    expect(screen.getByRole("heading", { name: "Adresses" }).closest(`.${gutter}`)).not.toBeNull();
    expect(dialog.querySelector('[data-slot="overlay-footer"]')).toHaveClass(gutter);
  });

  it("scrolls long content inside the sheet", async () => {
    setViewport(390);
    render(<Harness />);
    const { dialog } = await openOverlay();
    // A ScrollArea (story 01-06): its viewport scrolls on y.
    const body = dialog.querySelector('[data-slot="overlay-body"]');
    expect(body?.querySelector<HTMLElement>("[data-slot=scroll-area-viewport]")?.style.overflowY).toBe("scroll");
  });
});

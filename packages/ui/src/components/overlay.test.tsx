import { act, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { setViewport } from "../test/viewport.ts";
import { Overlay } from "./overlay.tsx";

function Harness() {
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
    expect(screen.queryByRole("button", { name: "Fermer" })).toBeNull();
    // footer buttons stack full width, last one first (column-reverse)
    expect(dialog.querySelector('[data-slot="overlay-footer"]')?.className).toContain("flex-col-reverse");
    expect(screen.getByText("Maison · Bastos")).toBeVisible();
  });

  it("renders dialog on desktop", async () => {
    setViewport(1440);
    render(<Harness />);
    const { dialog } = await openOverlay();
    expect(dialog).toHaveAttribute("data-overlay-mode", "dialog");
    expect(dialog.querySelector('[data-slot="drawer-handle"]')).toBeNull();
    const close = screen.getByRole("button", { name: "Fermer" });
    expect(close).toBeVisible();
    // 44 px touch target: a 768 px tablet gets the dialog, by finger
    expect(close.className.split(/\s+/)).toContain("size-11");
    expect(close.className.split(/\s+/)).not.toContain("size-7");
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

  it("scrolls long content inside the sheet", async () => {
    setViewport(390);
    render(<Harness />);
    const { dialog } = await openOverlay();
    expect(dialog.querySelector('[data-slot="overlay-body"]')?.className).toContain("overflow-y-auto");
  });
});

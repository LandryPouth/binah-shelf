import { render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { setViewport } from "../test/viewport.ts";
import { AlertOverlay } from "./alert-overlay.tsx";

function Harness({ onConfirm }: { onConfirm: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Se déconnecter
      </button>
      <AlertOverlay
        open={open}
        onOpenChange={setOpen}
        title="Se déconnecter ?"
        description="Votre panier et votre étagère restent enregistrés."
        cancelLabel="Rester"
        confirmLabel="Se déconnecter"
        destructive
        onConfirm={onConfirm}
      />
    </>
  );
}

describe("AlertOverlay", () => {
  it("bottom drawer with alertdialog role at mobile width", async () => {
    setViewport(390);
    const user = userEvent.setup();
    render(<Harness onConfirm={() => {}} />);
    await user.click(screen.getByRole("button", { name: "Se déconnecter" }));
    const alert = await screen.findByRole("alertdialog", { name: "Se déconnecter ?" });
    // mobile never shows a centred modal: the confirmation is a bottom drawer
    expect(alert).toHaveAttribute("data-overlay-mode", "alert-drawer");
    expect(alert).toHaveAttribute("data-vaul-drawer-direction", "bottom");
    expect(alert.querySelector('[data-slot="drawer-handle"]')).not.toBeNull();
    expect(alert.querySelector('[data-slot="overlay-footer"]')!.className).toContain("flex-col-reverse");
    expect(screen.getByText("Votre panier et votre étagère restent enregistrés.")).toBeVisible();
    await waitFor(() => expect(alert.contains(document.activeElement)).toBe(true));
  });

  it("centred alertdialog at desktop width", async () => {
    setViewport(1440);
    const user = userEvent.setup();
    render(<Harness onConfirm={() => {}} />);
    await user.click(screen.getByRole("button", { name: "Se déconnecter" }));
    const alert = await screen.findByRole("alertdialog", { name: "Se déconnecter ?" });
    expect(alert).toHaveAttribute("data-overlay-mode", "alert");
    expect(alert.className).toContain("top-1/2");
    expect(alert.querySelector('[data-slot="drawer-handle"]')).toBeNull();
  });

  it("cancel closes, confirm runs the action and closes", async () => {
    setViewport(1440);
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);
    const trigger = screen.getByRole("button", { name: "Se déconnecter" });
    await user.click(trigger);
    await user.click(await screen.findByRole("button", { name: "Rester" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(onConfirm).not.toHaveBeenCalled();
    await waitFor(() => expect(trigger).toHaveFocus());

    await user.click(trigger);
    const alert = await screen.findByRole("alertdialog");
    const confirm = [...alert.querySelectorAll("button")].find((b) => b.textContent === "Se déconnecter")!;
    expect(confirm).toHaveAttribute("data-variant", "destructive");
    await user.click(confirm);
    expect(onConfirm).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("mobile drawer: cancel closes, confirm runs the action and closes", async () => {
    setViewport(390);
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);
    await user.click(screen.getByRole("button", { name: "Se déconnecter" }));
    const alert = await screen.findByRole("alertdialog");
    await user.click([...alert.querySelectorAll("button")].find((b) => b.textContent === "Rester")!);
    await waitFor(() => expect(alert).toHaveAttribute("data-state", "closed"));
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("mobile drawer: confirm runs the action once, closes and returns focus", async () => {
    setViewport(390);
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);
    const trigger = screen.getByRole("button", { name: "Se déconnecter" });
    await user.click(trigger);
    const alert = await screen.findByRole("alertdialog");
    expect(alert).toHaveAttribute("data-overlay-mode", "alert-drawer");
    const confirm = [...alert.querySelectorAll("button")].find((b) => b.textContent === "Se déconnecter")!;
    expect(confirm).toHaveAttribute("data-variant", "destructive");
    await user.click(confirm);
    expect(onConfirm).toHaveBeenCalledOnce();
    await waitFor(() => expect(alert).toHaveAttribute("data-state", "closed"));
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("escape closes without confirming", async () => {
    setViewport(390);
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);
    await user.click(screen.getByRole("button", { name: "Se déconnecter" }));
    await screen.findByRole("alertdialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")?.getAttribute("data-state") ?? "closed").toBe("closed"));
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("an alternative action sits beside the confirmation, at both widths", async () => {
    for (const width of [1440, 390]) {
      setViewport(width);
      const user = userEvent.setup();
      const onConfirm = vi.fn();
      const onSelect = vi.fn();
      const onOpenChange = vi.fn();
      const view = render(
        <AlertOverlay
          open
          onOpenChange={onOpenChange}
          title="2 changements ne sont pas envoyés"
          cancelLabel="Rester"
          confirmLabel="Envoyer"
          alternative={{ label: "Abandonner", onSelect }}
          onConfirm={onConfirm}
        />,
      );
      const alert = await screen.findByRole("alertdialog", { name: "2 changements ne sont pas envoyés" });
      const footer = alert.querySelector('[data-slot="overlay-footer"]')!;
      expect(Array.from(footer.querySelectorAll("button")).map((b) => b.textContent)).toEqual(["Rester", "Abandonner", "Envoyer"]);
      await user.click(screen.getByRole("button", { name: "Abandonner" }));
      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(onConfirm).not.toHaveBeenCalled();
      expect(onOpenChange).toHaveBeenCalledWith(false);
      view.unmount();
    }
  });

  it("a body under the description; a confirm answering false keeps it open, at both widths (story 10-03)", async () => {
    for (const width of [1440, 390]) {
      setViewport(width);
      const user = userEvent.setup();
      const onOpenChange = vi.fn();
      let fits = false;
      const onConfirm = vi.fn(() => fits);
      const view = render(
        <AlertOverlay open onOpenChange={onOpenChange} title="Suspendre Page 237 ?" cancelLabel="Annuler" confirmLabel="Suspendre" destructive onConfirm={onConfirm}>
          <label>
            Raison
            <textarea />
          </label>
        </AlertOverlay>,
      );
      const alert = await screen.findByRole("alertdialog", { name: "Suspendre Page 237 ?" });
      expect(alert).toContainElement(screen.getByRole("textbox", { name: "Raison" }));
      await user.click(screen.getByRole("button", { name: "Suspendre" }));
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onOpenChange).not.toHaveBeenCalledWith(false);
      expect(screen.getByRole("alertdialog", { name: "Suspendre Page 237 ?" })).toBeInTheDocument();
      fits = true;
      await user.click(screen.getByRole("button", { name: "Suspendre" }));
      expect(onConfirm).toHaveBeenCalledTimes(2);
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      view.unmount();
    }
  });
});

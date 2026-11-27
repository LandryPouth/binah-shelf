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
});

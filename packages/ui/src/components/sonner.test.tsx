import { act, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { toast } from "sonner";
import { Toaster } from "./sonner.tsx";

async function show(fire: () => void) {
  render(<Toaster />);
  await act(async () => {
    fire();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return screen.getByRole("listitem");
}

afterEach(() => toast.dismiss());

describe("Binah Shelf toasts", () => {
  it("an information is a blue tile with the logo, then the brand, the message and its description", async () => {
    const item = await show(() => toast.info("Vous êtes déconnecté.", { description: "À bientôt parmi les livres." }));
    const tile = item.querySelector('[data-slot="toast-tile"]')!;
    expect(tile).toHaveAttribute("data-tone", "info");
    expect(tile).toHaveClass("bg-accent", "text-surface");
    expect(tile.querySelector('svg[data-mark="mono"]')).not.toBeNull();
    expect(item.querySelector('[data-content]')!.className).toContain("before:content-['Binah_Shelf']");
    expect(within(item).getByText("Vous êtes déconnecté.")).toBeInTheDocument();
    expect(within(item).getByText("À bientôt parmi les livres.")).toBeInTheDocument();
    // The toast's surface is the shared opaque glass, never a hand-made translucent one.
    expect(item).toHaveClass("glass");
    expect(item.className).not.toMatch(/backdrop-blur|bg-surface\/\d/);
  });

  it.each([
    ["success", () => toast.success("Compte créé."), "bg-ok"],
    ["error", () => toast.error("Connexion impossible."), "bg-danger"],
    ["ink", () => toast.warning("Votre panier va expirer."), "bg-ink"],
  ] as const)("the tile says how it landed (%s), the logo always inside", async (tone, fire, bg) => {
    const tile = (await show(fire)).querySelector('[data-slot="toast-tile"]')!;
    expect(tile).toHaveAttribute("data-tone", tone);
    expect(tile).toHaveClass(bg);
    expect(tile.querySelector('svg[data-mark="mono"]')).not.toBeNull();
  });

  it("a wait shows a spinner in an ink tile", async () => {
    const tile = (await show(() => toast.loading("Envoi…"))).querySelector('[data-slot="toast-tile"]')!;
    expect(tile).toHaveAttribute("data-tone", "ink");
    expect(tile.querySelector(".animate-spin")).not.toBeNull();
  });

  it("the close button speaks French and the action is a real button", async () => {
    const item = await show(() => toast.info("Livre ajouté.", { action: { label: "Voir", onClick: () => {} } }));
    expect(within(item).getByRole("button", { name: "Fermer" })).toBeInTheDocument();
    expect(within(item).getByRole("button", { name: "Voir" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: /Notifications/ })).toBeInTheDocument();
  });
});

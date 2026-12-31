import { screen, within } from "@testing-library/react";
import { createTranslator } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

vi.mock("next-intl/server", () => ({
  getLocale: async () => "fr",
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "sell" }),
}));

/** A whitespace-tolerant match: amounts use narrow no-break spaces (`7 500 F`). */
const loose = (text: string) => new RegExp(text.replace(/ /g, "\\s"));

afterEach(() => {
  vi.resetModules();
});

describe("/sell", () => {
  it("the tariff (story 08-03): the price paid in full, the fee on the reader, the example's three figures", async () => {
    const { default: SellRoute, generateMetadata } = await import("@/app/[locale]/(reader)/sell/page");
    renderWithIntl(<SellRoute />);
    expect(screen.getByRole("heading", { level: 1, name: "Votre rayon, ouvert à tout le pays." })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Votre prix, versé en entier." })).toBeInTheDocument();
    expect(screen.getByText(/Le lecteur paie des frais de service en plus du prix de vos livres/)).toBeInTheDocument();
    const example = screen.getByText("Vous vendez « Les Impatientes »").closest("dl")!;
    expect(example).toHaveTextContent("Vous vendez « Les Impatientes »");
    expect(example).toHaveTextContent(loose("7 500 F"));
    const values = within(example).getAllByRole("definition").map((dd) => dd.textContent!.replace(/\s/g, " "));
    expect(values.slice(0, 3)).toEqual(["7 500 F", "0 F", "7 500 F"]);
    expect(example).toHaveTextContent("Frais à votre charge");
    // The payout delay is epic 08's: not « sous 48 h après la remise ».
    expect(example).toHaveTextContent("après la remise · frais de livraison reversés en entier");
    expect(example).not.toHaveTextContent("sous 48 h");

    for (const step of ["Publiez", "Acceptez", "Remettez", "Encaissez"]) expect(screen.getByRole("heading", { name: step })).toBeInTheDocument();
    expect(screen.getByText(/Un message à chaque commande/)).toBeInTheDocument();
    expect(screen.getByRole("table")).toHaveTextContent("Les amène, les prévient");
    // Only what exists today: no low-stock alert, no dispute delay before epic 09 sets one.
    expect(screen.getByRole("table")).toHaveTextContent("Réserve l'exemplaire 15 min pendant le paiement");
    expect(screen.getByRole("table")).toHaveTextContent("Examine chaque litige avec vous et le lecteur");
    expect(screen.getByRole("table")).not.toHaveTextContent(/stock bas|sous 48 h|sous 24 h|sur photos/);
    expect(screen.getByText(/Validation sous 48 h\./)).toBeInTheDocument();
    // Decision of 01/12/2026: no pilot counter, no testimonial, no SMS promised.
    expect(document.body).not.toHaveTextContent(/boutiques à Yaoundé et Douala|20 places|Avant, je répondais|SMS|5 %/);
    expect(await generateMetadata()).toMatchObject({ title: "Vendre sur Binah Shelf", description: "Ouvrez votre boutique sur Binah Shelf : publication gratuite, sans abonnement." });
    expect(document.body).not.toHaveTextContent(/commission|10 %/i);
  });

  it("the home's seller line says when the money comes, no rate (story 08-03)", async () => {
    const { SellerCall } = await import("@/components/home/seller-call");
    renderWithIntl(<SellerCall />);
    expect(screen.getByText("Votre argent arrive par Mobile Money après chaque remise.")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/commission|%/i);
  });

  it("links to onboarding and from the home", async () => {
    const { default: SellRoute } = await import("@/app/[locale]/(reader)/sell/page");
    const view = renderWithIntl(<SellRoute />);
    // Both « Ouvrir ma boutique » lead to the application; signed out, its guard signs in and comes back.
    const opens = screen.getAllByRole("link", { name: "Ouvrir ma boutique" });
    expect(opens).toHaveLength(2);
    for (const open of opens) expect(open).toHaveAttribute("href", "/sell/onboarding");
    expect(screen.getByRole("link", { name: "Voir le tarif" })).toHaveAttribute("href", "#tarif");
    view.unmount();

    // The home's « Vendre » block and the bookshops' tile lead to /sell, no longer to the seller space.
    const { SellerCall } = await import("@/components/home/seller-call");
    const home = renderWithIntl(<SellerCall />);
    expect(within(home.container).getByRole("link", { name: "Ouvrir ma boutique" })).toHaveAttribute("href", "/sell");
    home.unmount();
    const { Bookshops } = await import("@/components/home/bookshops");
    renderWithIntl(<Bookshops stores={[{ slug: "page-237", name: "Page 237", district: "Bastos", inStock: 3 }]} />);
    expect(screen.getByRole("link", { name: "Ouvrir ma boutique" })).toHaveAttribute("href", "/sell");
    expect(screen.getByText("Page 237").closest("a")).toHaveAttribute("href", "/stores/page-237");
  });
});

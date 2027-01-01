import { screen, within } from "@testing-library/react";
import { createTranslator } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

vi.mock("next-intl/server", () => ({
  getLocale: async () => "fr",
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "sell" }),
}));

/** The shop's share of the service fee, as `GET /v1/pricing` answers it (story 08-12). */
const pricing = vi.hoisted(() => ({ shopRateBps: 0 as number | null }));
vi.mock("@/lib/pricing-server", () => ({ getShopRateBps: async () => pricing.shopRateBps }));

/** A whitespace-tolerant match: amounts use narrow no-break spaces (`7 500 F`). */
const loose = (text: string) => new RegExp(text.replace(/ /g, "\\s"));

afterEach(() => {
  pricing.shopRateBps = 0;
  vi.resetModules();
});

describe("/sell", () => {
  it("the tariff (story 08-03): the price paid in full, the fee on the reader, the example's three figures", async () => {
    const { default: SellRoute, generateMetadata } = await import("@/app/[locale]/(reader)/sell/page");
    renderWithIntl(await SellRoute());
    expect(screen.getByRole("heading", { level: 1, name: "Votre rayon, ouvert à tout le pays." })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Votre prix, versé en entier." })).toBeInTheDocument();
    expect(screen.getByText(/S’il y a des frais de service, le lecteur les paie en plus du prix de vos livres/)).toBeInTheDocument();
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

  it("story 08-12, AC 7: the shop pays a share: its rate, and no « en entier » nor example", async () => {
    pricing.shopRateBps = 650;
    const { default: SellRoute } = await import("@/app/[locale]/(reader)/sell/page");
    renderWithIntl(await SellRoute());
    expect(screen.getByRole("heading", { name: loose("Vos frais : 6,5 % des livres remis.") })).toBeInTheDocument();
    expect(screen.getByText(/Votre part des frais de service est retirée du prix de vos livres/)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/versé en entier|le lecteur les paie|Le lecteur paie|Frais à votre charge/);
    expect(screen.queryByText("Vous vendez « Les Impatientes »")).toBeNull();
  });

  it("story 08-12: the rate unknown: no promise about who pays", async () => {
    pricing.shopRateBps = null;
    const { default: SellRoute } = await import("@/app/[locale]/(reader)/sell/page");
    renderWithIntl(await SellRoute());
    expect(screen.getByRole("heading", { name: loose("Publier est gratuit, sans abonnement.") })).toBeInTheDocument();
    expect(screen.getByText("Votre part éventuelle des frais de service est écrite sur chaque commande.")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/versé en entier|le lecteur les paie|Le lecteur paie|Frais à votre charge|%/);
  });

  it("the home's seller line says when the money comes, no rate (story 08-03)", async () => {
    // The line is the foot of the bookshops' section; with no shop it stands alone.
    const { Bookshops } = await import("@/components/home/bookshops");
    renderWithIntl(<Bookshops shops={[]} />);
    expect(screen.getByRole("heading", { name: "Vous vendez des livres ? Ouvrez votre boutique." })).toBeInTheDocument();
    expect(screen.getByText("La publication est gratuite. Votre argent arrive par Mobile Money après chaque remise.")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/commission|%/i);
  });

  it("links to onboarding and from the home", async () => {
    const { default: SellRoute } = await import("@/app/[locale]/(reader)/sell/page");
    const view = renderWithIntl(await SellRoute());
    // Both « Ouvrir ma boutique » lead to the application; signed out, its guard signs in and comes back.
    const opens = screen.getAllByRole("link", { name: "Ouvrir ma boutique" });
    expect(opens).toHaveLength(2);
    for (const open of opens) expect(open).toHaveAttribute("href", "/sell/onboarding");
    expect(screen.getByRole("link", { name: "Voir le tarif" })).toHaveAttribute("href", "#tarif");
    view.unmount();

    // The home's line for sellers leads to /sell, no longer to the seller space, beside the shops' own doors.
    const { Bookshops } = await import("@/components/home/bookshops");
    renderWithIntl(<Bookshops shops={[{ slug: "page-237", name: "Page 237", district: "Bastos", inStock: 3, books: [] }]} />);
    expect(screen.getByRole("link", { name: "Ouvrir ma boutique" })).toHaveAttribute("href", "/sell");
    for (const door of screen.getAllByRole("link", { name: /^Entrer chez Page 237/ })) expect(door).toHaveAttribute("href", "/stores/page-237");
  });
});

import type { ReliabilityView as Reliability } from "@binah/openapi-client";
import { screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { render } from "@testing-library/react";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import enMessages from "../messages/en.json";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

/** Story 18-01: « Ma fiabilité » and « Fiabilité de la boutique », and their one line on « Ma vitrine ». */
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/account/reliability",
}));
vi.mock("@/i18n/navigation", async () => {
  const actual = await vi.importActual<typeof import("@/i18n/navigation")>("@/i18n/navigation");
  return { ...actual, useRouter: () => ({ refresh, replace: vi.fn(), push: vi.fn() }) };
});
vi.mock("next-intl/server", () => ({
  getLocale: async () => "fr",
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "reliability" }),
}));

type Reply = { status: number; body?: unknown } | "down";
let reply: Reply;
const paths: string[] = [];
const client = {
  GET: async (path: string) => {
    paths.push(path);
    if (reply === "down") throw new Error("unreachable");
    const ok = reply.status === 200;
    return { data: ok ? reply.body : undefined, error: ok ? undefined : reply.body, response: new Response(null, { status: reply.status }) };
  },
};
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));
vi.mock("@/lib/session", () => ({ requireSession: async () => ({ user: { termsAccepted: true } }) }));

const { default: ReaderPage } = await import("@/app/[locale]/(reader)/account/reliability/page");
const { default: SellerPage } = await import("@/app/[locale]/(seller)/seller/reliability/page");
const { ReliabilityView } = await import("@/components/reputation/reliability-view");
const { ReliabilityLine } = await import("@/components/reputation/reliability-entry");

const fault = (kind: Reliability["faults"][number]["kind"], over: Partial<Reliability["faults"][number]> = {}) => ({
  kind,
  points: 1,
  orderRef: "BNH-1612-0042",
  title: null,
  at: "2027-01-05T10:00:00.000Z",
  until: "2028-01-05T10:00:00.000Z",
  ...over,
});
const facts = (over: Partial<Reliability> = {}): Reliability => ({ level: "RELIABLE", handedOver: 4, faults: [], moreFaults: 0, ...over });
const shown = (ui: React.ReactNode, locale: "fr" | "en") =>
  locale === "fr" ? renderWithIntl(ui) : render(<NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>);

beforeEach(() => {
  paths.length = 0;
  refresh.mockReset();
  reply = { status: 200, body: facts() };
});

describe("« Ma fiabilité » (story 18-01)", () => {
  it("very reliable: the level, its sentence, the orders counted, nothing against, how it is counted and how to improve", async () => {
    reply = { status: 200, body: facts({ level: "VERY_RELIABLE", handedOver: 5 }) };
    renderWithIntl(await ReaderPage());
    expect(paths).toEqual(["/v1/me/reliability"]);
    expect(screen.getByRole("heading", { level: 1, name: "Ma fiabilité" })).toBeInTheDocument();
    expect(screen.getByText("Très fiable")).toBeInTheDocument();
    expect(screen.getByText("Vos commandes se passent très bien.")).toBeInTheDocument();
    expect(screen.getByText("5 commandes comptées sur 12 mois")).toBeInTheDocument();
    expect(screen.getByText("Rien ne compte contre vous.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Comment c’est compté" }).closest("section")!.querySelectorAll("li")).toHaveLength(4);
    expect(screen.getByRole("heading", { level: 2, name: "Comment progresser" }).closest("section")!.textContent).toContain("Donnez le code seulement");
    expect(screen.getByRole("link", { name: "Mon compte" })).toHaveAttribute("href", "/account");
    expect(screen.queryByText("Contester")).toBeNull();
  });

  it("each level with its sentence, in French and in English", () => {
    const words = {
      fr: [messages.reliability.levels, messages.reliability.sentences],
      en: [enMessages.reliability.levels, enMessages.reliability.sentences],
    } as const;
    for (const locale of ["fr", "en"] as const)
      for (const level of ["NEW", "RELIABLE", "VERY_RELIABLE", "TO_WATCH"] as const) {
        const { unmount } = shown(<ReliabilityView reliability={facts({ level, handedOver: 1 })} side="reader" />, locale);
        expect(screen.getByText(words[locale][0][level])).toBeInTheDocument();
        expect(screen.getByText(words[locale][1][level])).toBeInTheDocument();
        expect(screen.getByText(locale === "fr" ? "1 commande comptée sur 12 mois" : "1 order counted over 12 months")).toBeInTheDocument();
        unmount();
      }
  });

  it("says no more than is true: what lowered the level, what is checked of a shared number, what happens after 12 months", () => {
    const said = {
      fr: [
        "Ce qui compte contre vous pèse lourd face à vos commandes comptées. Vous seul voyez ce niveau.",
        "Une commande remise peut compter à partir de 24 h après la remise, une fois ses litiges terminés. Si un litige est tranché contre vous, elle ne compte pas pour vous.",
        "Entre le même lecteur et la même boutique, une seule commande compte par 30 jours, à partir de 1 000 F de livres, la plus ancienne d’abord : la suivante attend que la première soit jugée.",
        "Une commande remboursée en entier ne compte pas. Une commande dont le destinataire a le numéro de la boutique non plus.",
        "La règle est la même pour les lecteurs et les boutiques. Tout cesse de compter après 12 mois.",
      ],
      en: [
        "What counts against you weighs heavily against your counted orders. Only you can see this level.",
        "An order handed over can count from 24 hours after the handover, once its disputes are over. If a dispute is decided against you, the order does not count for you.",
        "Between the same reader and the same shop, one order counts every 30 days, from 1,000 FCFA of books, the oldest first: the next one waits until the first is judged.",
        "An order refunded in full does not count. Nor does an order whose recipient has the shop’s number.",
        "The rule is the same for readers and shops. Everything stops counting after 12 months.",
      ],
    } as const;
    for (const locale of ["fr", "en"] as const) {
      const { unmount, container } = shown(<ReliabilityView reliability={facts({ level: "TO_WATCH", handedOver: 1 })} side="reader" />, locale);
      for (const sentence of said[locale]) expect(container.textContent!.replaceAll("'", "’")).toContain(sentence);
      unmount();
    }
  });

  it("each fault: what, when and until when, and a link to its order; a removed listing with its book and no link; older ones counted", () => {
    const faults = [
      fault("DISPUTE_LOST"),
      fault("DISPUTE_BAD_FAITH", { orderRef: "BNH-1612-0043", points: 2 }),
      fault("ACCEPT_DEADLINE_MISSED", { orderRef: "BNH-1612-0044", points: 0.5 }),
      fault("LISTING_MISLEADING", { orderRef: null, title: "Ville cruelle" }),
    ];
    renderWithIntl(<ReliabilityView reliability={facts({ level: "TO_WATCH", faults, moreFaults: 2 })} side="reader" />);
    const rows = within(screen.getByRole("list", { name: "Ce qui compte contre vous" })).getAllByRole("listitem");
    expect(rows.map((row) => row.querySelector("p")!.textContent)).toEqual([
      "Litige tranché contre vous",
      "Litige tranché contre vous, fausse déclaration",
      "Commande acceptée trop tard, ou pas acceptée",
      "Annonce trompeuse retirée : Ville cruelle",
    ]);
    expect(rows[0]!.textContent).toContain("Le 5 janv. 2027. Ne comptera plus après le 5 janv. 2028.");
    expect(within(rows[0]!).getByRole("link", { name: "Voir la commande BNH-1612-0042" })).toHaveAttribute("href", "/orders/BNH-1612-0042");
    expect(within(rows[3]!).queryByRole("link")).toBeNull();
    expect(screen.getByText("Et 2 autres fautes plus anciennes.")).toBeInTheDocument();
  });

  it("no history: the drawn empty state, without a label, and the explanations stay", () => {
    for (const locale of ["fr", "en"] as const) {
      const { unmount, container } = shown(<ReliabilityView reliability={facts({ level: "NEW", handedOver: 0 })} side="reader" />, locale);
      const words = locale === "fr" ? messages.reliability : enMessages.reliability;
      // Counted, not only handed over: an order just handed over, small, refunded or disputed is not.
      const starts = locale === "fr" ? "Votre historique commence à la première commande comptée." : "Your history starts with your first counted order.";
      expect(screen.getByRole("heading", { level: 2, name: starts })).toBeInTheDocument();
      expect(screen.getByText(words.sentences.NEW)).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 2, name: words.how.title })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { level: 2, name: words.faults.title })).toBeNull();
      // The drawn shelf, and no label in capitals above it.
      expect(container.querySelector('section [aria-hidden="true"]')).not.toBeNull();
      expect(container.querySelector("section span.uppercase")).toBeNull();
      unmount();
    }
  });

  it("unreadable, or the API down: « Votre fiabilité n’a pas pu être lue. » with « Réessayer », never an empty history", async () => {
    for (const failure of [{ status: 500 }, "down"] as const) {
      reply = failure;
      const { unmount } = renderWithIntl(await ReaderPage());
      expect(screen.getByRole("alert").textContent).toContain("Votre fiabilité n’a pas pu être lue.");
      expect(screen.queryByText(messages.reliability.emptyTitle)).toBeNull();
      await userEvent.setup().click(screen.getByRole("button", { name: "Réessayer" }));
      expect(refresh).toHaveBeenCalled();
      unmount();
    }
  });
});

describe("« Fiabilité de la boutique » (story 18-01)", () => {
  it("the shop's own route, its title, its advice, its order links and the way back to « Ma vitrine »", async () => {
    reply = { status: 200, body: facts({ faults: [fault("ACCEPT_DEADLINE_MISSED")] }) };
    renderWithIntl((await SellerPage())!);
    expect(paths).toEqual(["/v1/seller/reliability"]);
    expect(screen.getByRole("heading", { level: 1, name: "Fiabilité de la boutique" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Comment progresser" }).closest("section")!.textContent).toContain("Acceptez les commandes à temps.");
    expect(screen.getByRole("link", { name: "Voir la commande BNH-1612-0042" })).toHaveAttribute("href", "/seller/orders/BNH-1612-0042");
    expect(screen.getByRole("link", { name: "Ma vitrine" })).toHaveAttribute("href", "/seller");
  });

  it("no shop: the way to its application; an admin (the API keeps this route to sellers): said, never a blank page", async () => {
    reply = { status: 403, body: { error: { code: "SHOP_NOT_APPROVED" } } };
    const { unmount } = renderWithIntl((await SellerPage())!);
    expect(screen.getByRole("link", { name: messages.storefront.none.action })).toHaveAttribute("href", "/sell/onboarding");
    unmount();
    reply = { status: 403, body: { error: { code: "FORBIDDEN" } } };
    renderWithIntl((await SellerPage())!);
    expect(screen.getByRole("heading", { level: 1, name: "Cette page est réservée aux libraires." })).toBeInTheDocument();
    expect(screen.getByText("Elle montre la fiabilité d’une boutique, à son libraire seulement.")).toBeInTheDocument();
    // No label drawn in capitals above it.
    expect(document.querySelector("section span.uppercase")).toBeNull();
  });

  it("one line on « Ma vitrine » with the level and the way to the detail; absent when it cannot be read", async () => {
    reply = { status: 200, body: facts({ level: "VERY_RELIABLE" }) };
    const { unmount } = renderWithIntl((await ReliabilityLine())!);
    const line = document.querySelector('[data-slot="reliability-line"]')!;
    expect(line.textContent).toBe("Fiabilité de la boutique : Très fiable. Voir le détail");
    expect(screen.getByRole("link", { name: "Voir le détail" })).toHaveAttribute("href", "/seller/reliability");
    unmount();
    for (const failure of [{ status: 500 }, { status: 403 }, "down"] as const) {
      reply = failure;
      expect(await ReliabilityLine()).toBeNull();
    }
  });
});

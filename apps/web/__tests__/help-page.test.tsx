import { setViewport } from "@binah/ui/test/viewport";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../messages/en.json";
import fr from "../messages/fr.json";
import { leafKeys, messageAt, type MessageTree } from "./text-checks";

/** Story 10-01: `/help` (boards Aide, Aide-mobile) and its « Une idée ? ». */
const page = vi.hoisted(() => ({ locale: "fr" as "fr" | "en", user: null as null | { id: string }, shopRateBps: 0 as number | null }));
vi.mock("@/lib/pricing-server", () => ({ getShopRateBps: async () => page.shopRateBps }));
vi.mock("next-intl/server", async () => {
  const { createTranslator: translator } = await import("next-intl");
  const all = { fr: (await import("../messages/fr.json")).default, en: (await import("../messages/en.json")).default };
  return { getLocale: async () => page.locale, getTranslations: async (namespace: string) => translator({ locale: page.locale, messages: all[page.locale], namespace: namespace as "help" }) };
});
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/lib/session", () => ({ getSessionUser: async () => page.user }));
vi.mock("@/lib/seo", () => ({ pageAlternates: async () => ({}) }));
const openModal = vi.fn();
vi.mock("@/lib/overlays", () => ({ useOverlays: () => ({ openModal, hrefWithoutModal: () => "/help" }) }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { default: Help } = await import("@/app/[locale]/(reader)/help/page");
const CONTACT = { SUPPORT_WHATSAPP: "+237 6 99 00 00 00", SUPPORT_PHONE: "+237 6 99 00 00 01", SUPPORT_HOURS: "8-20" };
const IDEA = "Pouvoir réserver un livre pour samedi";

async function show({ locale = "fr", env = CONTACT, signedIn = false }: { locale?: "fr" | "en"; env?: Partial<typeof CONTACT>; signedIn?: boolean } = {}) {
  page.locale = locale;
  page.user = signedIn ? { id: "u-1" } : null;
  for (const name of Object.keys(CONTACT)) vi.stubEnv(name, env[name as keyof typeof CONTACT] ?? "");
  // The route returns <HelpPage>, an async server component: resolved here as the server does.
  const route = await Help();
  const tree = await (route.type as (props: unknown) => Promise<ReactNode>)(route.props);
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "fr" ? fr : en}>
      {tree}
    </NextIntlClientProvider>,
  );
}

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  page.shopRateBps = 0;
  openModal.mockReset();
  toast.success.mockReset();
  toast.error.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  setViewport(390);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("/help (story 10-01)", () => {
  it("a signed-out visitor on a phone opens « À quoi sert le code à 4 chiffres ? » in place; « Écrire sur WhatsApp » goes to wa.me", async () => {
    await show();
    const question = screen.getByRole("button", { name: "À quoi sert le code à 4 chiffres ?" });
    expect(question).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(question);
    expect(question).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/^Votre code de remise s’affiche sur la page de votre commande dès que le colis est prêt/)).toBeVisible();
    // Story 09-01: the code exists, the answer no longer says « bientôt ».
    expect(document.body.textContent).not.toMatch(/Bientôt : à la remise/);
    const whatsapp = screen.getByRole("link", { name: /Écrire à l’équipe sur WhatsApp/ });
    expect(whatsapp).toHaveAttribute("href", "https://wa.me/237699000000");
    expect(whatsapp).toHaveTextContent("Écrire sur WhatsApp");
    expect(screen.getByRole("link", { name: /Appeler l’équipe/ })).toHaveAttribute("href", "tel:+237699000001");
    expect(screen.getByText("+237 6 99 00 00 00 · 8 h – 20 h, 7 j / 7")).toBeInTheDocument();
  });

  it("shows the hero, the four topics as anchors to their FAQ group, « Libraires » and « Une idée ? »", async () => {
    setViewport(1440);
    const { container } = await show();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("On vous répond,sans détour.");
    const topics = screen.getByRole("navigation", { name: "Thèmes de l’aide" });
    const anchors = [...topics.querySelectorAll("a")].map((link) => link.getAttribute("href"));
    expect(anchors).toEqual(["#commander", "#payer", "#recevoir", "#souci"]);
    for (const anchor of anchors) expect(container.querySelector(anchor!)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Que me coûte une vente ?" }));
    expect(container.querySelector("#libraires")).toHaveTextContent("vous recevez le prix de vos livres et vos frais de livraison en entier");
    // Story 08-03: what the reader pays, under « Payer ».
    fireEvent.click(within(container.querySelector<HTMLElement>("#payer")!).getByRole("button", { name: "Que sont les frais de service ?" }));
    expect(container.querySelector("#payer")).toHaveTextContent("Ils se calculent sur le prix des livres, jamais sur la livraison.");
    expect(container.querySelector("#idee")).not.toBeNull();
  });

  it("without SUPPORT_WHATSAPP (nor a phone) reads « Contact bientôt disponible », with no WhatsApp or call link", async () => {
    const { container } = await show({ env: {} });
    expect(screen.getByText("Contact bientôt disponible")).toBeInTheDocument();
    expect(container.querySelector('a[href^="https://wa.me"]')).toBeNull();
    expect(container.querySelector('a[href^="tel:"]')).toBeNull();
  });

  it("with a phone but no SUPPORT_WHATSAPP still reads « Contact bientôt disponible », with no call link either", async () => {
    const { container } = await show({ env: { SUPPORT_PHONE: CONTACT.SUPPORT_PHONE, SUPPORT_HOURS: "8-20" } });
    expect(screen.getByText("Contact bientôt disponible")).toBeInTheDocument();
    expect(container.querySelector('a[href^="https://wa.me"], a[href^="tel:"]')).toBeNull();
  });

  it("« Appeler » shows the hours too", async () => {
    await show();
    const call = screen.getByRole("link", { name: /Appeler l’équipe/ }).parentElement!;
    expect(call).toHaveTextContent("8 h – 20 h, 7 j / 7");
  });

  it("a local number without its country code reads as missing, never a link to another country", async () => {
    const { container } = await show({ env: { SUPPORT_WHATSAPP: "6 99 00 00 00", SUPPORT_PHONE: "699000001" } });
    expect(screen.getByText("Contact bientôt disponible")).toBeInTheDocument();
    expect(container.querySelector('a[href^="https://wa.me"], a[href^="tel:"]')).toBeNull();
  });

  it("a number that is not one reads as missing, never a broken link", async () => {
    const { container } = await show({ env: { SUPPORT_WHATSAPP: "bientôt", SUPPORT_PHONE: "12" } });
    expect(screen.getByText("Contact bientôt disponible")).toBeInTheDocument();
    expect(container.querySelector('a[href^="https://wa.me"], a[href^="tel:"]')).toBeNull();
  });

  it("signed out, « Envoyer » opens the sign-in modal with next back to /help#idee, and sends nothing", async () => {
    await show();
    fireEvent.change(screen.getByLabelText("Votre idée"), { target: { value: IDEA } });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    expect(openModal).toHaveBeenCalledWith("login", { next: "/help#idee" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("signed in, sends the tidy text from /help once, disabled while sending, then « Merci, l’équipe la lira. »", async () => {
    let answer!: (response: Response) => void;
    fetchMock.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await show({ signedIn: true });
    const field = screen.getByLabelText("Votre idée");
    fireEvent.change(field, { target: { value: `  ${IDEA}  ` } });
    expect(screen.getByText("963 caractères restants")).toBeInTheDocument();
    const send = screen.getByRole("button", { name: "Envoyer" });
    fireEvent.click(send);
    await waitFor(() => expect(send).toBeDisabled());
    fireEvent.click(send);
    answer(new Response(JSON.stringify({ id: "i-1" }), { status: 201 }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Merci, l’équipe la lira."));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/ideas");
    expect(JSON.parse(String(init?.body))).toEqual({ text: IDEA, page: "/help" });
    expect(field).toHaveValue("");
  });

  it("a 6th idea the same day says the IDEA_LIMIT message; a short text cannot be sent", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: { code: "RATE_LIMITED", details: { limit: "perUserIdea" } } }), { status: 429 }));
    await show({ signedIn: true });
    const field = screen.getByLabelText("Votre idée");
    fireEvent.change(field, { target: { value: "Trop cour" } });
    expect(screen.getByText("Au moins 10 caractères.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Envoyer" })).toBeDisabled();
    fireEvent.change(field, { target: { value: IDEA } });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(fr.ideas.errors.IDEA_LIMIT));
  });

  it("a 429 of the per-address limit says « try again », never the 5-a-day message", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: { code: "RATE_LIMITED" } }), { status: 429 }));
    await show({ signedIn: true });
    fireEvent.change(screen.getByLabelText("Votre idée"), { target: { value: IDEA } });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(fr.ideas.errors.failed));
    expect(toast.error).not.toHaveBeenCalledWith(fr.ideas.errors.IDEA_LIMIT);
  });

  it("/en/help is English from en.json, no French left, and « Send » posts the same idea", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: "i-1" }), { status: 201 }));
    const { container } = await show({ locale: "en", signedIn: true });
    for (const question of container.querySelectorAll('[aria-expanded="false"]')) fireEvent.click(question);
    const text = container.textContent ?? "";
    expect(text).toContain("Your handover code shows on your order page once the parcel is ready.");
    for (const namespace of ["help", "ideas"] as const) {
      const french = fr[namespace] as unknown as MessageTree;
      const english = en[namespace] as unknown as MessageTree;
      for (const key of leafKeys(french)) {
        const value = messageAt(french, key)!;
        if (value.length > 12 && !/[{<]/.test(value) && value !== messageAt(english, key)) expect(text, `${namespace}.${key}`).not.toContain(value);
      }
    }
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Straight answers,no runaround.");
    fireEvent.change(screen.getByLabelText("Your idea"), { target: { value: IDEA } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Thank you, the team will read it."));
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toEqual({ text: IDEA, page: "/help" });
  });
});

describe("help messages (story 10-01)", () => {
  it("no text still waits for a payment that is there (story 08-01, review 3)", () => {
    for (const [locale, waits] of [
      [fr, /avec le paiement|paiement (?:mobile, |arrive )?(?:bientôt|à venir)/i],
      [en, /with (?:the )?payment|payment (?:is coming|to come)|payment, soon/i],
    ] as const) {
      const tree = locale as unknown as MessageTree;
      expect(leafKeys(tree).filter((key) => waits.test(messageAt(tree, key)!))).toEqual([]);
    }
  });

  it.each<[number | null, "fr" | "en", RegExp]>([
    [0, "fr", /^Rien : vous recevez le prix de vos livres et vos frais de livraison en entier\. S’il y a des frais de service, le lecteur les paie en plus\./],
    [0, "en", /^Nothing: you receive the price of your books and your delivery fee in full\. If there is a service fee, the reader pays it on top\./],
    [650, "fr", /^6,5\s% du prix de vos livres, jamais sur la livraison\./],
    [650, "en", /^6\.5% of the price of your books, never on delivery\./],
    [null, "fr", /^Votre part éventuelle des frais de service est écrite sur chaque commande\.$/],
    [null, "en", /^Any part of the service fee that you pay is written on each order\.$/],
  ])("story 08-12, AC 7: « Que me coûte une vente ? » with a shop share of %j in %s", async (shopRateBps, locale, answer) => {
    page.shopRateBps = shopRateBps;
    await show({ locale });
    fireEvent.click(screen.getByRole("button", { name: (locale === "fr" ? fr : en).help.sellers.items.commission.q }));
    expect(screen.getByText(answer)).toBeInTheDocument();
  });

  it("story 08-12: « Que sont les frais de service ? » promises no line to a reader who pays none", () => {
    expect(fr.help.faq.items.fees.a).toContain("S’il y en a à votre charge, vous les voyez dans votre panier, puis avant de payer.");
    expect(en.help.faq.items.fees.a).toContain("If any of it is yours to pay, you see it in your cart, then before you pay.");
  });

  it("fr and en hold the same keys for help, ideas and adminIdeas", () => {
    for (const namespace of ["help", "ideas", "adminIdeas"] as const)
      expect(leafKeys(en[namespace] as unknown as MessageTree).sort()).toEqual(leafKeys(fr[namespace] as unknown as MessageTree).sort());
  });

  it("the FAQ says how to pay with MTN and with Orange (story 08-02); the 4-digit code (09-01) and the dispute (09-04) are here", () => {
    expect(fr.help.faq.items.pay.a).toMatch(/^Sur la page de votre commande, touchez « Payer » et indiquez le numéro qui paie\./);
    expect(fr.help.faq.items.pay.a).toContain("Avec Orange Money, vous composez dans les 3 minutes le code affiché.");
    expect(en.help.faq.items.pay.a).toContain("With Orange Money, you dial the code shown within 3 minutes.");
    expect(fr.help.topics.pay.hint).toBe("MTN MoMo ou Orange Money");
    expect(en.help.topics.pay.hint).toBe("MTN MoMo or Orange Money");
    // Criterion 10: the request received is MTN's only, and nothing is still to come.
    expect(fr.help.faq.items.pay.a).toContain("Avec MTN MoMo, vous confirmez la demande reçue sur votre téléphone.");
    expect(`${fr.help.faq.items.pay.a} ${en.help.faq.items.pay.a}`).not.toMatch(/126|bientôt|coming soon/i);
    for (const item of ["code", "problem"] as const) {
      expect(fr.help.faq.items[item].a).not.toMatch(/bientôt/i);
      expect(en.help.faq.items[item].a).not.toMatch(/soon/i);
    }
    // Story 09-04: the answer sends the reader to the order's « Un souci avec cette commande ? ».
    expect(fr.help.faq.items.problem.a).toContain("Un souci avec cette commande ?");
    const t = createTranslator({ locale: "fr", messages: fr, namespace: "help" });
    expect(t("sellers.items.commission.a")).toContain("le lecteur les paie en plus.");
  });
});

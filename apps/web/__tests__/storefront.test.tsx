import { setViewport } from "@binah/ui/test/viewport";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { createFormatter, createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/seller" }));
const SessionRefresh = vi.fn((_props: unknown) => null);
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("next-intl/server", () => ({
  getFormatter: async () => createFormatter({ locale: "fr", timeZone: "Africa/Douala" }),
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "storefront" }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/session", () => ({ getSessionUser: async () => ({ name: "Brice Mballa" }) }));

type Answer = { status: number; data?: unknown };
let answer: Answer = { status: 200 };
const client = { GET: async () => ({ data: answer.data, response: new Response(null, { status: answer.status }) }) };
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));

const { default: SellerPage } = await import("@/app/(seller)/seller/page");
const { changesOf, checkValues, valuesOf } = await import("@/lib/seller-store");

const NOW = new Date("2026-11-27T09:00:00.000Z");

const STORE = {
  slug: "page-237",
  status: "APPROVED",
  name: "Page 237",
  tagline: "Librairie de quartier à Bastos : littérature africaine, jeunesse et nouveautés.",
  about: null,
  city: "YAOUNDE",
  district: "Bastos",
  address: "Rue 1.839, Bastos — en face de la pharmacie, à l'étage",
  hours: null,
  specialities: ["LITTERATURE_AFRICAINE", "JEUNESSE"],
  activityType: "SHOP_WITH_PREMISES",
} as const;

const HOURS = "Lun – sam · 9 h – 19 h · dimanche fermé";

const page = async () => renderWithIntl(await SellerPage());

/** By default the API answers the shop with the sent changes written (`PATCH /v1/seller/store`). */
function api(
  reply: (url: string, init?: RequestInit) => Response = (_url, init) =>
    Response.json({ ...STORE, ...(JSON.parse(init!.body as string) as { changes: object }).changes }),
) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => reply(input as string, init));
}

async function editField(button: string, label: string, value: string) {
  fireEvent.click(screen.getByRole("button", { name: button }));
  fireEvent.change(await screen.findByRole("textbox", { name: label }), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Appliquer" }));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  answer = { status: 200, data: STORE };
  router.refresh.mockReset();
  router.push.mockReset();
  for (const fn of Object.values(toast)) fn.mockReset();
  setViewport(1440);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("/seller « Ma vitrine » (stories 03-07, 04-11)", () => {
  it("shows the shop without data-less blocks", async () => {
    await page();
    expect(screen.getByText("Vendredi 27 novembre · bonjour Brice")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Votre boutique est en ligne. Voir ma page");
    expect(screen.getByRole("link", { name: "Voir ma page" })).toHaveAttribute("href", "/stores/page-237");
    expect(screen.getByRole("link", { name: "Voir comme un client" })).toHaveAttribute("href", "/stores/page-237");
    expect(screen.getByText(/voici ce que voient vos clients\. Touchez un élément pour le changer\./)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Page 237" })).toBeInTheDocument();
    expect(screen.getByText("Librairie · Bastos, Yaoundé")).toBeInTheDocument();
    expect(screen.getByText(STORE.tagline)).toBeInTheDocument();
    expect(screen.getByText(STORE.address)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Infos pratiques" })).toBeInTheDocument();
    // Nothing changed yet: nothing to publish.
    expect(screen.getByRole("button", { name: "Publier les changements · 0" })).toBeDisabled();
    // No review of changes any more (story 04-11).
    expect(screen.queryByText(/validation|Pourquoi ce changement|Annuler la demande|en attente/i)).toBeNull();
    // The board's blocks with no data yet are left out.
    expect(screen.queryByText(/Vos coups de cœur|abonnés|Derniers avis|Livraison|Changer la bannière|colis|Mon argent/)).toBeNull();
    for (const name of ["Changer le nom", "Changer la phrase", "Changer le lieu et le type d’activité", "Changer « À propos »", "Changer l’adresse", "Changer les horaires"])
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
  });

  it("edits in place, counts them, and « Publier les changements · 2 » puts them online at once", async () => {
    const fetchSpy = api();
    await page();
    await editField("Changer le nom", "Nom de la boutique", "Page 237 bis");
    expect(screen.getByRole("heading", { level: 2, name: "Page 237 bis" })).toBeInTheDocument();
    // In place on a desktop: no dialog.
    await editField("Changer les horaires", "Horaires", `  ${HOURS} `);
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Publier les changements · 2" }));
    // No reason asked: written at once.
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe("/api/v1/seller/store");
    expect(init!.method).toBe("PATCH");
    expect(JSON.parse(init!.body as string)).toEqual({ changes: { name: "Page 237 bis", hours: HOURS } });
    const [message, options] = toast.success.mock.calls[0]! as [string, { action: { label: string; onClick: () => void } }];
    expect(message).toBe("Vitrine mise à jour");
    expect(options.action.label).toBe("Voir ma page");
    options.action.onClick();
    expect(router.push).toHaveBeenCalledWith("/stores/page-237");
    expect(router.refresh).toHaveBeenCalled();
    // Live now: nothing left to publish, the edited values kept.
    expect(screen.getByRole("button", { name: "Publier les changements · 0" })).toBeDisabled();
    expect(screen.getByRole("heading", { level: 2, name: "Page 237 bis" })).toBeInTheDocument();
  });

  it("a refused publish says why and keeps the edits", async () => {
    api(() => Response.json({ error: { code: "INVALID_SHOP_NAME" } }, { status: 400 }));
    await page();
    await editField("Changer le nom", "Nom de la boutique", "Page 237 bis");
    fireEvent.click(screen.getByRole("button", { name: "Publier les changements · 1" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.storefront.publish.errors.nameInvalid));
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Publier les changements · 1" })).toBeEnabled();
  });

  it("a field's rule is said under it, and nothing is applied", async () => {
    await page();
    await editField("Changer la phrase", "En une phrase", "");
    expect(await screen.findByRole("alert")).toHaveTextContent("Présentez la boutique en une phrase.");
    expect(screen.getByRole("button", { name: "Publier les changements · 0" })).toBeDisabled();
  });

  it("on a phone the editor is a bottom drawer", async () => {
    setViewport(390);
    await page();
    fireEvent.click(screen.getByRole("button", { name: "Changer les horaires" }));
    const drawer = await screen.findByRole("dialog", { name: "Horaires" });
    expect(drawer).toHaveAttribute("data-overlay-mode", "drawer");
    fireEvent.change(within(drawer).getByRole("textbox", { name: "Horaires" }), { target: { value: "Tous les jours" } });
    fireEvent.click(within(drawer).getByRole("button", { name: "Appliquer" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Publier les changements · 1" })).toBeEnabled());
  });

  it("leaving with unpublished edits: an AlertOverlay asks to publish or drop them, or stay", async () => {
    await page();
    await editField("Changer les horaires", "Horaires", "Tous les jours");
    fireEvent.click(screen.getByRole("link", { name: "Voir ma page" }));
    const alert = await screen.findByRole("alertdialog", { name: "Un changement n’est pas publié" });
    expect([...alert.querySelectorAll("[data-slot=overlay-footer] button")].map((b) => b.textContent)).toEqual([
      "Rester sur la vitrine",
      "Abandonner les changements",
      "Publier les changements",
    ]);
    expect(router.push).not.toHaveBeenCalled();
    fireEvent.click(within(alert).getByRole("button", { name: "Abandonner les changements" }));
    expect(router.push).toHaveBeenCalledWith("/stores/page-237");
  });

  it("text typed but not applied is guarded too: « Publier » applies it, publishes, then leaves", async () => {
    const fetchSpy = api();
    await page();
    fireEvent.click(screen.getByRole("button", { name: "Changer les horaires" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "Horaires" }), { target: { value: "Tous les jours" } });
    fireEvent.click(screen.getByRole("link", { name: "Voir ma page" }));
    const alert = await screen.findByRole("alertdialog", { name: "Un changement n’est pas publié" });
    fireEvent.click(within(alert).getByRole("button", { name: "Publier les changements" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/stores/page-237"));
    expect(JSON.parse(fetchSpy.mock.calls[0]![1]!.body as string)).toEqual({ changes: { hours: "Tous les jours" } });
    expect(toast.success).toHaveBeenCalled();
  });

  it("published from the leave prompt but the shop is gone: the seller stays", async () => {
    const fetchSpy = api(() => Response.json({ error: { code: "NO_STORE" } }, { status: 404 }));
    await page();
    await editField("Changer les horaires", "Horaires", "Tous les jours");
    fireEvent.click(screen.getByRole("link", { name: "Voir ma page" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Publier les changements" }));
    await waitFor(() => expect(toast.info).toHaveBeenCalled());
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(router.refresh).toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("seller without a shop: the full-height state leads to « Ouvrir ma boutique »", async () => {
    answer = { status: 404 };
    await page();
    expect(screen.getByRole("heading", { level: 1, name: "Vous n’avez pas encore de boutique" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ouvrir ma boutique" })).toHaveAttribute("href", "/sell/onboarding");
  });

  it("a lost session renews; a reader gets nothing (the layout says « réservé »)", async () => {
    answer = { status: 401 };
    await page();
    expect(SessionRefresh).toHaveBeenCalled();
    answer = { status: 403 };
    expect(await SellerPage()).toBeNull();
  });
});

describe("the storefront's changes", () => {
  const live = { ...STORE, specialities: [...STORE.specialities] } as Parameters<typeof valuesOf>[0];

  it("hold only what differs, tidied; clearing what is empty is no change", () => {
    const values = { ...valuesOf(live), name: "  Page   237 ", about: "", specialities: ["JEUNESSE", "LITTERATURE_AFRICAINE"] as never, hours: " 9 h – 19 h " };
    expect(changesOf(live, values)).toEqual({ hours: "9 h – 19 h" });
  });

  it("check « À propos » and « Horaires » by the shared rules", () => {
    expect(checkValues({ ...valuesOf(live), about: "x".repeat(1001), hours: "x".repeat(121) })).toEqual({ about: "aboutLong", hours: "hoursLong" });
    expect(checkValues({ ...valuesOf(live), about: "Ligne\nautre", hours: "9 h" })).toEqual({});
  });
});

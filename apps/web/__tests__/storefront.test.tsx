import { setViewport } from "@binah/ui/test/viewport";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { createFormatter, createTranslator, NextIntlClientProvider } from "next-intl";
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
  getLocale: async () => "fr",
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "storefront" }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/session", () => ({ getSessionUser: async () => ({ name: "Brice Mballa" }) }));

type Answer = { status: number; data?: unknown };
let answer: Answer = { status: 200 };
const client = { GET: async () => ({ data: answer.data, response: new Response(null, { status: answer.status }) }) };
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));

const { default: SellerPage } = await import("@/app/[locale]/(seller)/seller/page");
const { changesOf, checkValues, publishStorefront, rebaseValues, valuesOf } = await import("@/lib/seller-store");
const { StorefrontEditor } = await import("@/components/storefront/storefront-editor");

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
    expect(router.refresh).toHaveBeenCalled();
    // Live now: nothing left to publish, the edited values kept.
    expect(await screen.findByRole("button", { name: "Publier les changements · 0" })).toBeDisabled();
    expect(screen.getByRole("heading", { level: 2, name: "Page 237 bis" })).toBeInTheDocument();
    // « Voir ma page » is clicked once the toast is on screen, after that render: straight to the page, no prompt.
    options.action.onClick();
    expect(router.push).toHaveBeenCalledWith("/stores/page-237");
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

  it("a contact detail in the name, district or address is said under the field while typing (14-02)", async () => {
    await page();
    fireEvent.click(screen.getByRole("button", { name: "Changer le nom" }));
    const name = await screen.findByRole("textbox", { name: "Nom de la boutique" });
    fireEvent.change(name, { target: { value: "Page 237 · 699 12 34 56" } });
    expect(await screen.findByText(/Retirez le numéro de téléphone/, undefined, { timeout: 2000 })).toBeInTheDocument();
    expect(name).toHaveAttribute("aria-invalid", "true");
    // A domain-like name stays (owner, 12/12/2026): the warning goes.
    fireEvent.change(name, { target: { value: "Librairie.cm" } });
    await waitFor(() => expect(screen.queryByText(/Retirez/)).toBeNull(), { timeout: 2000 });
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));

    fireEvent.click(screen.getByRole("button", { name: "Changer le lieu et le type d’activité" }));
    const district = await screen.findByRole("textbox", { name: "Quartier" });
    fireEvent.change(district, { target: { value: "Bastos (699) - (12) - (34) - (56)" } });
    expect(await screen.findByText(/Retirez le numéro de téléphone/, undefined, { timeout: 2000 })).toBeInTheDocument();
    expect(district).toHaveAttribute("aria-invalid", "true");
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));

    fireEvent.click(screen.getByRole("button", { name: "Changer l’adresse" }));
    const address = await screen.findByRole("textbox", { name: "Adresse" });
    fireEvent.change(address, { target: { value: "Akwa, page237 arobase gmail" } });
    expect(await screen.findByText("Retirez l’adresse e-mail : les lecteurs commandent sur Binah.", undefined, { timeout: 2000 })).toBeInTheDocument();
    expect(address).toHaveAttribute("aria-invalid", "true");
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

  it("edits made while a publish is in flight are kept (review 1, P2-1)", async () => {
    let answer!: (response: Response) => void;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve)));
    await page();
    await editField("Changer le nom", "Nom de la boutique", "Page 237 bis");
    fireEvent.click(screen.getByRole("button", { name: "Publier les changements · 1" }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    // While the publish waits, the seller changes the hours.
    await editField("Changer les horaires", "Horaires", "Tous les jours");
    answer(Response.json({ ...STORE, name: "Page 237 bis" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(screen.getByRole("heading", { level: 2, name: "Page 237 bis" })).toBeInTheDocument();
    expect(screen.getByText("Tous les jours")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publier les changements · 1" })).toBeEnabled();
  });

  it("a 2xx answer that is not JSON fails cleanly: the button and the leave guard work again (review 1, P3-3)", async () => {
    api(() => new Response("<html>proxy</html>", { status: 200, headers: { "content-type": "text/html" } }));
    await page();
    await editField("Changer les horaires", "Horaires", "Tous les jours");
    fireEvent.click(screen.getByRole("button", { name: "Publier les changements · 1" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.storefront.publish.errors.failed));
    expect(screen.getByRole("button", { name: "Publier les changements · 1" })).toBeEnabled();
    fireEvent.click(screen.getByRole("link", { name: "Voir ma page" }));
    expect(await screen.findByRole("alertdialog", { name: "Un changement n’est pas publié" })).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("the toast's « Voir ma page » goes through the leave prompt when new edits are unpublished (review 1, P3-7)", async () => {
    api();
    await page();
    await editField("Changer les horaires", "Horaires", "Tous les jours");
    fireEvent.click(screen.getByRole("button", { name: "Publier les changements · 1" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    const [, options] = toast.success.mock.calls[0]! as [string, { action: { onClick: () => void } }];
    await editField("Changer le nom", "Nom de la boutique", "Page 237 bis");
    options.action.onClick();
    expect(await screen.findByRole("alertdialog", { name: "Un changement n’est pas publié" })).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("the editor publishes in its page's language: under /en the request says en (story 12-06, review 2)", async () => {
    const fetchSpy = api();
    const cityNames = { YAOUNDE: "Yaoundé", DOUALA: "Douala" };
    renderWithIntl(<StorefrontEditor store={STORE as never} greeting="Bonjour" cityNames={cityNames} />, "en");
    await editField("Changer le nom", "Nom de la boutique", "Page 237 bis");
    fireEvent.click(screen.getByRole("button", { name: "Publier les changements · 1" }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    expect(new Headers(fetchSpy.mock.calls[0]![1]!.headers).get("accept-language")).toBe("en");
  });

  it("a new live shop from the page resyncs the storefront, keeping the seller's own edits; « rien n’a changé » reloads it (review 1, P3-4)", async () => {
    const cityNames = { YAOUNDE: "Yaoundé", DOUALA: "Douala" };
    const { rerender } = renderWithIntl(<StorefrontEditor store={STORE as never} greeting="Bonjour" cityNames={cityNames} />);
    await editField("Changer le nom", "Nom de la boutique", "Page 237 bis");
    // Another tab published new hours: the page sends the new live shop.
    rerender(
      <NextIntlClientProvider locale="fr" messages={messages}>
        <StorefrontEditor store={{ ...STORE, hours: "Tous les jours" } as never} greeting="Bonjour" cityNames={cityNames} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("Tous les jours")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Page 237 bis" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publier les changements · 1" })).toBeEnabled();

    api(() => Response.json({ error: { code: "NO_CHANGE" } }, { status: 400 }));
    fireEvent.click(screen.getByRole("button", { name: "Publier les changements · 1" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(router.refresh).toHaveBeenCalled();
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

  it("rebase: a field changed since the base is kept, the others take the server's value", () => {
    const base = valuesOf(live);
    const current = { ...base, name: "Page 237 bis" };
    const server = { ...live, hours: "Tous les jours", name: "Page 237" } as Parameters<typeof valuesOf>[0];
    expect(rebaseValues(current, base, server)).toEqual({ ...base, name: "Page 237 bis", hours: "Tous les jours" });
  });

  it("a publish sends the page's language, never the browser's, so the API stores the texts' language (story 12-06, review 1)", async () => {
    const send = vi.fn(async (_url: string, _init?: RequestInit) => Response.json(live));
    await publishStorefront({ about: "About us" }, send as typeof fetch, { locale: "en" });
    expect(new Headers(send.mock.calls[0]![1]!.headers).get("accept-language")).toBe("en");
    // Without a page language the browser's own header is left alone (nothing forced).
    await publishStorefront({ about: "About us" }, send as typeof fetch);
    expect(new Headers(send.mock.calls[1]![1]!.headers).get("accept-language")).toBeNull();
  });

  it("a publish whose 2xx body is not JSON is « failed », never a throw", async () => {
    const send = (async () => new Response("not json", { status: 200 })) as typeof fetch;
    expect(await publishStorefront({ hours: "x" }, send)).toEqual({ ok: false, error: "failed" });
  });

  it("a contact detail the API refuses names its field and reason, not a generic error (14-02)", async () => {
    const send = (async () =>
      Response.json({ error: { code: "VALIDATION_FAILED", details: [{ field: "changes.about", rules: ["TEXT_CONTAINS_PHONE"] }] } }, { status: 400 })) as typeof fetch;
    expect(await publishStorefront({ about: "Appelez le 699 12 34 56" }, send)).toEqual({ ok: false, error: "contact", field: "about", reason: "phone" });
    // The name and the address too (owner, 12/12/2026).
    const onName = (async () =>
      Response.json({ error: { code: "VALIDATION_FAILED", details: [{ field: "changes.name", rules: ["TEXT_CONTAINS_EMAIL"] }] } }, { status: 400 })) as typeof fetch;
    expect(await publishStorefront({ name: "x" }, onName)).toEqual({ ok: false, error: "contact", field: "name", reason: "email" });
    const onAddress = (async () =>
      Response.json({ error: { code: "VALIDATION_FAILED", details: [{ field: "changes.address", rules: ["TEXT_CONTAINS_LINK"] }] } }, { status: 400 })) as typeof fetch;
    expect(await publishStorefront({ address: "x" }, onAddress)).toEqual({ ok: false, error: "contact", field: "address", reason: "link" });
    // The district too (review 14-02 round 3).
    const onDistrict = (async () =>
      Response.json({ error: { code: "VALIDATION_FAILED", details: [{ field: "changes.district", rules: ["TEXT_CONTAINS_PHONE"] }] } }, { status: 400 })) as typeof fetch;
    expect(await publishStorefront({ district: "x" }, onDistrict)).toEqual({ ok: false, error: "contact", field: "district", reason: "phone" });
    const other = (async () => Response.json({ error: { code: "VALIDATION_FAILED", details: [{ field: "changes.hours", rules: ["maxLength"] }] } }, { status: 400 })) as typeof fetch;
    expect(await publishStorefront({ hours: "x" }, other)).toEqual({ ok: false, error: "invalid" });
  });

  it("check « À propos » and « Horaires » by the shared rules", () => {
    expect(checkValues({ ...valuesOf(live), about: "x".repeat(1001), hours: "x".repeat(121) })).toEqual({ about: "aboutLong", hours: "hoursLong" });
    expect(checkValues({ ...valuesOf(live), about: "Ligne\nautre", hours: "9 h" })).toEqual({});
  });
});

import type { DeliveryZone, SellerDelivery } from "@binah/openapi-client";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeliverySettings } from "@/components/seller/settings/delivery-settings";
import { checkZone, districtsOf, EMPTY_ZONE, minutesOf, pauseValid, timeOf, zoneOf } from "@/lib/seller-delivery";
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../messages/fr.json";
import { CLIENT_NAMESPACES, pickMessages } from "@/lib/client-messages";
import { renderWithIntl } from "./intl";

const toastSuccess = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (...args: unknown[]) => toastSuccess(...args), error: vi.fn() } }));

const NEAR: DeliveryZone = { districts: ["Bastos", "Nlongkak", "Etoa-Meki"], restOfCity: false, city: "YAOUNDE", delay: "NEXT_DAY", feeXaf: 1000 };
const REST: DeliveryZone = { districts: [], restOfCity: true, city: "YAOUNDE", delay: "WITHIN_48H", feeXaf: 2000 };
const DELIVERY: SellerDelivery = {
  zones: [NEAR, REST],
  address: "Rue 1.234",
  district: "Bastos",
  city: "YAOUNDE",
  pickupNote: "à l’étage",
  hours: [
    { weekday: 1, opensAt: 540, closesAt: 1140 },
    { weekday: 6, opensAt: 540, closesAt: 900 },
  ],
  pause: null,
};
const CITIES = { YAOUNDE: "Yaoundé", DOUALA: "Douala" };

function show(delivery: SellerDelivery = DELIVERY) {
  return renderWithIntl(<DeliverySettings delivery={delivery} eyebrow="Page 237 · Brice Mballa, propriétaire" cityNames={CITIES} />);
}

describe("the zone editor's own checks (story 07-03; the API decides)", () => {
  it("districts: tidied, one tariff per district, the rest of the city once", () => {
    expect(districtsOf(" Essos ,  , Mvog-Mbi  ")).toEqual(["Essos", "Mvog-Mbi"]);
    const values = { ...EMPTY_ZONE, fee: "500" };
    expect(checkZone({ ...values, districts: "" }, [])).toEqual({ districts: "districtsMissing" });
    expect(checkZone({ ...values, districts: "Essos, essos" }, [])).toEqual({ districts: "districtTwice" });
    expect(checkZone({ ...values, districts: "Essos, BASTOS" }, [NEAR])).toEqual({ districts: "districtTwice" });
    expect(checkZone({ ...values, districts: "Bastos", city: "DOUALA" }, [NEAR])).toEqual({});
    expect(checkZone({ ...values, restOfCity: true }, [REST])).toEqual({ districts: "districtTwice" });
    expect(checkZone({ ...values, districts: Array.from({ length: 31 }, (_, i) => `Q${i}`).join(",") }, [])).toEqual({ districts: "districtsTooMany" });
    expect(checkZone({ ...values, districts: "x".repeat(41) }, [])).toEqual({ districts: "districtLong" });
  });

  it("fee: a whole fee within 0–50 000; no carrier (story 07-08: the shop delivers itself)", () => {
    const values = { ...EMPTY_ZONE, districts: "Essos" };
    for (const fee of ["", "-1", "50001", "1,5", "abc"]) expect(checkZone({ ...values, fee }, [])).toEqual({ fee: "fee" });
    expect(checkZone({ ...values, fee: "50 000" }, [])).toEqual({});
    expect(zoneOf({ ...values, fee: "1 500" })).toEqual({ districts: ["Essos"], restOfCity: false, city: "YAOUNDE", delay: "NEXT_DAY", feeXaf: 1500 });
  });

  it("the pause: from ≤ until, until from today to 60 days after; times as « HH:MM »", () => {
    expect(pauseValid("2026-12-24", "2026-12-26", "2026-12-11")).toBe(true);
    expect(pauseValid("2026-12-26", "2026-12-24", "2026-12-11")).toBe(false);
    expect(pauseValid("2026-12-01", "2026-12-10", "2026-12-11")).toBe(false);
    expect(pauseValid("2026-12-11", "2027-02-09", "2026-12-11")).toBe(true);
    expect(pauseValid("2026-12-11", "2027-02-10", "2026-12-11")).toBe(false);
    expect([timeOf(540), timeOf(1440), minutesOf("17:30"), minutesOf("24:00"), minutesOf("9:00")]).toEqual(["09:00", "24:00", 1050, 1440, null]);
  });
});

describe("/seller/settings « Réglages » (story 07-03, board Vendeur-reglages)", () => {
  const sent: Array<{ url: string; method?: string; body: unknown }> = [];
  let answer: (body: Record<string, unknown>) => Response;

  beforeEach(() => {
    sent.length = 0;
    toastSuccess.mockReset();
    answer = (body) => Response.json({ ...DELIVERY, ...body });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const body = JSON.parse(init!.body as string) as Record<string, unknown>;
      sent.push({ url: input as string, method: init?.method, body });
      return answer(body);
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it("the header, « Vos prix de livraison par quartier » in order: districts, delay and fee, never who delivers (story 07-08)", () => {
    show();
    expect(screen.getByRole("heading", { level: 1, name: "Réglages" })).toBeInTheDocument();
    expect(screen.getByText("Page 237 · Brice Mballa, propriétaire")).toBeInTheDocument();
    const zones = within(screen.getByRole("tabpanel", { name: "Livraison" })).getAllByRole("button", { name: /^Modifier le prix/ });
    expect(zones.map((zone) => zone.textContent?.replace(/\s+/g, " "))).toEqual([
      expect.stringMatching(/^Bastos, Nlongkak, Etoa-MekiDemain1.000 F$/),
      expect.stringMatching(/^Reste de YaoundéSous 48 h2.000 F$/),
    ]);
    const panel = screen.getByRole("tabpanel", { name: "Livraison" });
    expect(within(panel).getByRole("heading", { name: "Vos prix de livraison par quartier" })).toBeInTheDocument();
    expect(panel).toHaveTextContent("Le client voit le prix de son quartier dès qu’il le choisit. Vous livrez vous-même ; les frais vous sont reversés en entier.");
    expect(within(panel).getByRole("button", { name: "+ Ajouter un prix" })).toBeInTheDocument();
    expect(panel).not.toHaveTextContent(/livreur|partenaire/i);
  });

  it("desktop: the sections sit in a side column beside the content (board's 220 px column), not above it", () => {
    show();
    // The Tabs base classes `data-horizontal:flex-col` (root) and `group-data-horizontal/tabs:h-8` (list)
    // carry an attribute selector: a bare `desktop:flex-row` / `desktop:flex-col` loses to them, so the
    // desktop layout must be written under the same attribute (browser check 1440 px, review 07-03 close).
    const list = screen.getByRole("tablist", { name: "Sections" });
    const root = list.closest("[data-slot=tabs]")!;
    expect(root.className).toContain("desktop:data-horizontal:flex-row");
    expect(list.className).toContain("desktop:group-data-horizontal/tabs:h-fit");
    expect(list.className).toContain("desktop:group-data-horizontal/tabs:flex-col");
  });

  it("no zone: an honest line, pickup only", () => {
    show({ ...DELIVERY, zones: [] });
    expect(screen.getByText(/Aucun prix de livraison pour l’instant/)).toBeInTheDocument();
  });

  it("zone editor: districts, delay, fee, no « Qui livre »", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "+ Ajouter un prix" }));
    const dialog = await screen.findByRole("dialog", { name: "Ajouter un prix" });
    expect(within(dialog).getByRole("textbox", { name: "Quartiers" })).toBeInTheDocument();
    expect(within(dialog).getByRole("combobox", { name: "Délai" })).toBeInTheDocument();
    expect(within(dialog).getByRole("textbox", { name: "Frais de livraison (F)" })).toBeInTheDocument();
    expect(within(dialog).queryByText("Qui livre")).toBeNull();
    expect(within(dialog).queryByRole("textbox", { name: "Son nom" })).toBeNull();
    expect(dialog).not.toHaveTextContent(/livreur|partenaire|coursier/i);
  });

  it("adds a zone: the whole ordered list is sent; the list shown is the API's", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "+ Ajouter un prix" }));
    const dialog = await screen.findByRole("dialog", { name: "Ajouter un prix" });
    await user.type(within(dialog).getByRole("textbox", { name: "Quartiers" }), "Essos, Mvog-Mbi");
    await user.type(within(dialog).getByRole("textbox", { name: "Frais de livraison (F)" }), "1500");
    await user.click(within(dialog).getByRole("button", { name: "Enregistrer le prix" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    const third = { districts: ["Essos", "Mvog-Mbi"], restOfCity: false, city: "YAOUNDE", delay: "NEXT_DAY", feeXaf: 1500 };
    expect(sent[0]).toEqual({ url: "/api/v1/seller/delivery/zones", method: "PUT", body: { zones: [NEAR, REST, third] } });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(toastSuccess).toHaveBeenCalledWith("Enregistré.");
    expect(screen.getAllByRole("button", { name: /^Modifier le prix/ })).toHaveLength(3);
  });

  it("a district already priced is refused before sending; the API's refusal shows too", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "+ Ajouter un prix" }));
    const dialog = await screen.findByRole("dialog", { name: "Ajouter un prix" });
    await user.type(within(dialog).getByRole("textbox", { name: "Quartiers" }), "bastos");
    await user.type(within(dialog).getByRole("textbox", { name: "Frais de livraison (F)" }), "500");
    await user.click(within(dialog).getByRole("button", { name: "Enregistrer le prix" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Ce quartier est déjà dans une zone");
    expect(sent).toHaveLength(0);

    answer = () => Response.json({ error: { code: "DISTRICT_TWICE", message: "« Essos » est déjà dans une autre zone." } }, { status: 400 });
    const districts = within(dialog).getByRole("textbox", { name: "Quartiers" });
    await user.clear(districts);
    await user.type(districts, "Essos");
    await user.click(within(dialog).getByRole("button", { name: "Enregistrer le prix" }));
    expect(await within(dialog).findByText("Ce quartier est déjà dans une autre zone.")).toBeInTheDocument();
  });

  it("a zone the API refuses (400 districtsMissing) says its rule in the page's words, with only the segment's messages (review 12-02 round 1, P1-1)", async () => {
    const user = userEvent.setup();
    const onError = vi.fn();
    render(
      <NextIntlClientProvider locale="fr" messages={pickMessages(messages, CLIENT_NAMESPACES.sellerSettings)} onError={onError}>
        <DeliverySettings delivery={DELIVERY} eyebrow="Page 237 · Brice Mballa, propriétaire" cityNames={CITIES} />
      </NextIntlClientProvider>,
    );
    answer = () =>
      Response.json({ error: { code: "VALIDATION_FAILED", message: "Certaines informations envoyées sont invalides.", details: [{ field: "zones.2.districts", rules: ["districtsMissing", "deliveryRule"] }] } }, { status: 400 });
    await user.click(screen.getByRole("button", { name: "+ Ajouter un prix" }));
    const dialog = await screen.findByRole("dialog", { name: "Ajouter un prix" });
    await user.type(within(dialog).getByRole("textbox", { name: "Quartiers" }), "Essos");
    await user.type(within(dialog).getByRole("textbox", { name: "Frais de livraison (F)" }), "1500");
    await user.click(within(dialog).getByRole("button", { name: "Enregistrer le prix" }));
    expect(await within(dialog).findByText(messages.validation.districtsMissing)).toBeInTheDocument();
    expect(onError).not.toHaveBeenCalled();
  });

  it("a bare bound the API refuses (400 max) gives the code's sentence, never « … au plus. » with no field name (review 12-02 round 2, P2-3)", async () => {
    const user = userEvent.setup();
    render(
      <NextIntlClientProvider locale="fr" messages={pickMessages(messages, CLIENT_NAMESPACES.sellerSettings)}>
        <DeliverySettings delivery={DELIVERY} eyebrow="Page 237 · Brice Mballa, propriétaire" cityNames={CITIES} />
      </NextIntlClientProvider>,
    );
    answer = () =>
      Response.json({ error: { code: "VALIDATION_FAILED", message: "Certaines informations envoyées sont invalides.", details: [{ field: "zones.2.feeXaf", rules: ["max"], limits: { max: 100000 } }] } }, { status: 400 });
    await user.click(screen.getByRole("button", { name: "+ Ajouter un prix" }));
    const dialog = await screen.findByRole("dialog", { name: "Ajouter un prix" });
    await user.type(within(dialog).getByRole("textbox", { name: "Quartiers" }), "Essos");
    await user.type(within(dialog).getByRole("textbox", { name: "Frais de livraison (F)" }), "1500");
    await user.click(within(dialog).getByRole("button", { name: "Enregistrer le prix" }));
    expect(await within(dialog).findByText(messages.errors.VALIDATION_FAILED)).toBeInTheDocument();
    expect(within(dialog).queryByText("100000 au plus.")).not.toBeInTheDocument();
  });

  it("a district holding a phone warns while typing; the API's refusal of a zone's districts says why (14-02, review round 2)", async () => {
    const user = userEvent.setup();
    answer = () =>
      Response.json({ error: { code: "VALIDATION_FAILED", message: "Validation failed", details: [{ field: "zones.2.districts", rules: ["TEXT_CONTAINS_LINK"] }] } }, { status: 400 });
    show();
    await user.click(screen.getByRole("button", { name: "+ Ajouter un prix" }));
    const dialog = await screen.findByRole("dialog", { name: "Ajouter un prix" });
    const districts = within(dialog).getByRole("textbox", { name: "Quartiers" });
    await user.type(districts, "Essos, Mvog 699;12;34;56");
    const warning = await within(dialog).findByText("Retirez le numéro de téléphone : les lecteurs commandent sur Binah.");
    expect(districts).toHaveAttribute("aria-invalid", "true");
    expect(districts.getAttribute("aria-describedby")).toBe(warning.id);
    await user.clear(districts);
    await user.type(districts, "Essos");
    await waitFor(() => expect(within(dialog).queryByText("Retirez le numéro de téléphone : les lecteurs commandent sur Binah.")).toBeNull());
    await user.type(within(dialog).getByRole("textbox", { name: "Frais de livraison (F)" }), "500");
    await user.click(within(dialog).getByRole("button", { name: "Enregistrer le prix" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(await within(dialog).findByText("Retirez le lien : les lecteurs commandent sur Binah.")).toBeInTheDocument();
  });

  it("deletes a zone from its editor", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "Modifier le prix Reste de Yaoundé" }));
    const dialog = await screen.findByRole("dialog", { name: "Modifier le prix" });
    await user.click(within(dialog).getByRole("button", { name: "Supprimer ce prix" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.body).toEqual({ zones: [NEAR] });
  });

  it("« Retrait & horaires »: the address and note, the week with « Fermé », the pause row", async () => {
    const user = userEvent.setup();
    show({ ...DELIVERY, pause: { from: "2026-12-24", until: "2026-12-26", note: "Inventaire" } });
    await user.click(screen.getByRole("tab", { name: "Retrait & horaires" }));
    const panel = screen.getByRole("tabpanel", { name: "Retrait & horaires" });
    expect(within(panel).getByText(/Rue 1\.234, Bastos/)).toHaveTextContent("Rue 1.234, Bastos · à l’étage");
    const days = within(within(panel).getByRole("list", { name: "Retrait et horaires" })).getAllByRole("listitem");
    expect(days.map((day) => day.textContent?.replace(/\s+/g, " "))).toEqual([
      "LUNLundi9 h – 19 h",
      "MARMardiFermé",
      "MERMercrediFermé",
      "JEUJeudiFermé",
      "VENVendrediFermé",
      "SAMSamedi9 h – 15 h",
      "DIMDimancheFermé",
    ]);
    expect(within(panel).getByText(/24 déc\. – 26 déc\./)).toHaveTextContent(/la vitrine reste visible.*· Inventaire$/);
  });

  it("the pickup editor sends the note and the open days only", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("tab", { name: "Retrait & horaires" }));
    await user.click(screen.getByRole("button", { name: "modifier" }));
    const dialog = await screen.findByRole("dialog", { name: "Retrait et horaires" });
    await user.click(within(dialog).getByRole("switch", { name: "Ouvert le Samedi" }));
    await user.click(within(dialog).getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({ url: "/api/v1/seller/delivery/pickup", method: "PUT", body: { note: "à l’étage", hours: [{ weekday: 1, opensAt: 540, closesAt: 1140 }] } });
  });

  it("the pickup note, shown on every book page, warns of a phone while typing; the API's refusal says why (14-02)", async () => {
    const user = userEvent.setup();
    answer = () => Response.json({ error: { code: "VALIDATION_FAILED", message: "Validation failed", details: [{ field: "note", rules: ["TEXT_CONTAINS_PHONE"] }] } }, { status: 400 });
    show();
    await user.click(screen.getByRole("tab", { name: "Retrait & horaires" }));
    await user.click(screen.getByRole("button", { name: "modifier" }));
    const dialog = await screen.findByRole("dialog", { name: "Retrait et horaires" });
    const note = within(dialog).getByLabelText("Repère pour trouver la boutique");
    await user.clear(note);
    await user.type(note, "appelez le 699 12 34 56");
    const warning = await within(dialog).findByText("Retirez le numéro de téléphone : les lecteurs commandent sur Binah.");
    expect(note).toHaveAttribute("aria-invalid", "true");
    expect(note.getAttribute("aria-describedby")).toBe(warning.id);
    await user.click(within(dialog).getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(await within(dialog).findAllByText("Retirez le numéro de téléphone : les lecteurs commandent sur Binah.")).toHaveLength(2);
  });

  it("a pause is lifted from its editor", async () => {
    const user = userEvent.setup();
    show({ ...DELIVERY, pause: { from: "2026-12-24", until: "2026-12-26", note: null } });
    await user.click(screen.getByRole("tab", { name: "Retrait & horaires" }));
    await user.click(screen.getByRole("button", { name: "Modifier" }));
    const dialog = await screen.findByRole("dialog", { name: "Fermeture exceptionnelle" });
    await user.click(within(dialog).getByRole("button", { name: "Rouvrir les commandes" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({ url: "/api/v1/seller/delivery/pause", method: "PUT", body: { pause: null } });
  });
});

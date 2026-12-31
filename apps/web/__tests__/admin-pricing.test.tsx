import { setViewport } from "@binah/ui/test/viewport";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { percentText, pricingReasonError, readPercent, readRate } from "@/lib/admin-pricing";
import { renderWithIntl } from "./intl";

/** Story 08-12: « Réglages » of the guichet. */
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/settings",
}));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "adminSettings" }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const answer: { status: number; data?: unknown } = { status: 200 };
const client = { GET: async () => ({ data: answer.data, response: new Response(null, { status: answer.status }) }) };
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));

const { default: SettingsPage } = await import("@/app/[locale]/(admin)/admin/settings/page");

const DEFAULTS = {
  id: null,
  source: "DEFAULT",
  changedAt: null,
  commissionRateBps: 1000,
  providerFeeBps: 300,
  buyerShareBps: 10_000,
  example: { booksXaf: 10_000, readerPaysXaf: 11_300, shopReceivesXaf: 10_000, commissionXaf: 1000, providerFeeXaf: 300 },
  history: [],
};
const ID = "6f1c2d4e-0b7a-4c3e-9f10-2a3b4c5d6e7f";
const line = (id: string, actor: { type: string; name: string | null }, overrides: Record<string, unknown> = {}) => ({
  id,
  commissionRateBps: 800,
  providerFeeBps: 300,
  buyerShareBps: 5000,
  reason: "tarif pilote",
  actor,
  createdAt: "2026-12-31T09:30:00.000Z",
  ...overrides,
});
const PILOT = {
  id: ID,
  source: "SETTING",
  changedAt: "2026-12-31T09:30:00.000Z",
  commissionRateBps: 800,
  providerFeeBps: 300,
  buyerShareBps: 5000,
  example: { booksXaf: 10_000, readerPaysXaf: 10_550, shopReceivesXaf: 9450, commissionXaf: 800, providerFeeXaf: 300 },
  history: [line(ID, { type: "you", name: null })],
};

const loose = (text: string) => text.replace(/\s/g, " ");
const show = async (settings: unknown = DEFAULTS) => {
  answer.status = 200;
  answer.data = settings;
  return renderWithIntl(await SettingsPage());
};
const region = (name: string | RegExp) => screen.getByRole("region", { name });
const edit = () => fireEvent.click(screen.getByRole("button", { name: "Modifier" }));
const dialog = () => screen.getByRole("dialog");
const field = (name: string) => within(dialog()).getByLabelText(name);
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const commission = "Commission Binah Shelf";
const provider = "Frais du prestataire de paiement";
const share = "Part payée par le lecteur";
const reasonLabel = "Pourquoi ? (gardé dans le journal)";
/** The footer's button: the overlay's never-drawn close button also reads « Annuler ». */
const press = (name: string, detail = 1) => fireEvent.click(within(dialog().querySelector("[data-slot=overlay-footer]") as HTMLElement).getByRole("button", { name }), { detail });

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  refresh.mockReset();
  for (const fn of Object.values(toast)) fn.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  setViewport(1440);
});
afterEach(() => vi.unstubAllGlobals());

describe("percent ↔ basis points", () => {
  it.each<[string, number]>([["8", 800], ["8,5", 850], ["8.5", 850], [" 8,50 % ", 850], ["10 %", 1000], ["0", 0], ["2,55", 255], ["100", 10_000]])("reads %j as %i", (text, bps) => {
    expect(readPercent(text)).toBe(bps);
  });

  it.each(["", "-1", "8,", ",5", "8,555", "1 0a", "8..5", "1e1", "1000"])("does not read %j", (text) => {
    expect(readPercent(text)).toBeNull();
  });

  it("keeps each field's bounds and steps", () => {
    expect(readRate("commissionRateBps", "30")).toBe(3000);
    for (const refused of ["30,5", "7,3", "31"]) expect(readRate("commissionRateBps", refused)).toBeNull();
    expect(readRate("providerFeeBps", "7,3")).toBe(730);
    for (const refused of ["15,1", "2,55"]) expect(readRate("providerFeeBps", refused)).toBeNull();
    expect(readRate("buyerShareBps", "0")).toBe(0);
    for (const refused of ["52", "105"]) expect(readRate("buyerShareBps", refused)).toBeNull();
  });

  it("writes them as the page's language does", () => {
    expect(percentText(650, "fr")).toBe("6,5\u202F%");
    expect(percentText(650, "en")).toBe("6.5%");
    expect(percentText(51, "fr")).toBe("0,51\u202F%");
    expect(percentText(1000, "en")).toBe("10%");
  });

  it("takes a reason of 10 to 300 characters, without invisible ones", () => {
    expect(pricingReasonError("  tarif   pilote ")).toBeNull();
    expect(pricingReasonError("trop bref")).toBe("length");
    expect(pricingReasonError("x".repeat(301))).toBe("length");
    expect(pricingReasonError("tarif\u200Bpilote 2")).toBe("hidden");
  });
});

describe("/admin/settings (story 08-12)", () => {
  it("AC 1: the env values, « Par défaut », the example on 10 000 F and no change yet", async () => {
    await show();
    expect(screen.getByRole("heading", { level: 1, name: "Frais et taux" })).toBeInTheDocument();
    const rates = region("Taux d’aujourd’hui");
    expect(within(rates).getAllByRole("definition").map((dd) => loose(dd.textContent!))).toEqual(["10 %", "3 %", "100 %"]);
    expect(within(rates).getByText("Par défaut")).toBeInTheDocument();
    expect(rates).toHaveTextContent("Appliqué aux commandes passées à partir du changement. Calculé sur le prix des livres, jamais sur la livraison.");
    const example = region(/^Pour 10.000.F de livres$/);
    expect(within(example).getAllByRole("term").map((dt) => dt.textContent)).toEqual(["Le lecteur paie", "La boutique reçoit", "Commission", "Frais du prestataire prévus"]);
    expect(within(example).getAllByRole("definition").map((dd) => loose(dd.textContent!))).toEqual(["11 300 F", "10 000 F", "1 000 F", "300 F"]);
    expect(screen.getByText("Aucun changement pour l’instant.")).toBeInTheDocument();
  });

  it("the history names « Vous », a first name and initial, and a deleted account, with the reason and the date in Douala", async () => {
    await show({ ...PILOT, history: [line("a", { type: "you", name: null }), line("b", { type: "account", name: "Joël T." }), line("c", { type: "deleted", name: null })] });
    expect(screen.getByText(/^Modifié le .*31.*10/)).toBeInTheDocument();
    const rows = within(screen.getByRole("list", { name: "Changements" })).getAllByRole("listitem");
    expect(rows.map((row) => /Par (.*) · /.exec(row.textContent!)![1])).toEqual(["Vous", "Joël T.", "Compte supprimé"]);
    expect(loose(rows[0]!.textContent!)).toContain("Commission Binah Shelf : 8 %");
    expect(loose(rows[0]!.textContent!)).toContain("Part payée par le lecteur : 50 %");
    expect(rows[0]).toHaveTextContent("Raison : tarif pilote");
  });

  it("AC 9: the form holds the current rates under labels, each field with its own bounds and error", async () => {
    await show();
    edit();
    expect(dialog()).toHaveAccessibleName("Modifier les taux");
    expect([commission, provider, share].map((name) => (field(name) as HTMLInputElement).value)).toEqual(["10", "3", "100"]);
    expect(field(commission)).toHaveAccessibleDescription("De 0 à 30 %, par pas de 0,5");
    expect(field(provider)).toHaveAccessibleDescription("De 0 à 15 %, par pas de 0,1");
    expect(field(share)).toHaveAccessibleDescription("De 0 à 100 %, par pas de 5");
    type(commission, "30,5");
    type(provider, "2,55");
    type(share, "52");
    type(reasonLabel, "trop bref");
    press("Continuer");
    expect(within(dialog()).getAllByRole("alert").map((alert) => alert.textContent)).toEqual([
      "Tapez un nombre de 0 à 30, par pas de 0,5.",
      "Tapez un nombre de 0 à 15, par pas de 0,1.",
      "Tapez un nombre de 0 à 100, par pas de 5.",
      "Écrivez entre 10 et 300 caractères.",
    ]);
    expect(field(commission)).toHaveAttribute("aria-invalid", "true");
    expect(field(commission)).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("AC 2 and 9: « 8,5 » and « 8.5 » are both read, the confirmation lists what changes, then it saves with the reason", async () => {
    await show();
    fetchMock.mockImplementation(async () => Response.json(PILOT));
    edit();
    type(commission, "8,5");
    type(provider, "3.0");
    type(share, "50");
    type(reasonLabel, "  tarif    pilote ");
    press("Continuer");
    expect(dialog()).toHaveAccessibleName("Appliquer ces taux aux prochaines commandes ?");
    expect(within(dialog()).getAllByRole("listitem").map((row) => loose(row.textContent!))).toEqual(["Commission Binah Shelf : 10 % → 8,5 %", "Part payée par le lecteur : 100 % → 50 %"]);
    expect(dialog()).toHaveTextContent("Appliqué aux commandes passées à partir du changement.");
    // Back: the first step, as typed.
    press("Retour");
    expect((field(commission) as HTMLInputElement).value).toBe("8,5");
    type(commission, "8.5");
    press("Continuer");
    press("Enregistrer");
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Taux enregistrés."));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/admin/settings/pricing");
    expect(init).toMatchObject({ method: "PUT" });
    expect(JSON.parse(init!.body as string)).toEqual({ commissionRateBps: 850, providerFeeBps: 300, buyerShareBps: 5000, reason: "tarif pilote", basedOnId: null });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText(/^Modifié le /)).toBeInTheDocument();
    expect(screen.getByText(/Par Vous/)).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });

  it("a double click on « Continuer » never saves: its second click is ignored", async () => {
    await show();
    edit();
    type(commission, "8");
    type(reasonLabel, "tarif pilote");
    press("Continuer");
    press("Enregistrer", 2);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(dialog()).toHaveAccessibleName("Appliquer ces taux aux prochaines commandes ?");
  });

  it("the same three values are said at the first step, with nothing sent", async () => {
    await show();
    edit();
    type(reasonLabel, "tarif pilote");
    press("Continuer");
    expect(within(dialog()).getByRole("alert")).toHaveTextContent("Ces taux sont déjà ceux d’aujourd’hui.");
    expect(dialog()).toHaveAccessibleName("Modifier les taux");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("AC 4: refused as stale: the first step again, the message, the fields at the rates of now, the reason kept; the next save names them", async () => {
    await show();
    fetchMock.mockImplementation(async () => Response.json({ error: { code: "PRICING_STALE", details: PILOT } }, { status: 409 }));
    edit();
    type(commission, "15");
    type(reasonLabel, "tarif pilote");
    press("Continuer");
    press("Enregistrer");
    await waitFor(() => expect(within(dialog()).getByRole("alert")).toHaveTextContent("Les taux viennent de changer. Voici ceux de maintenant : vérifiez avant d’enregistrer."));
    expect(dialog()).toHaveAccessibleName("Modifier les taux");
    expect([commission, provider, share].map((name) => (field(name) as HTMLInputElement).value)).toEqual(["8", "3", "50"]);
    expect((field(reasonLabel) as HTMLTextAreaElement).value).toBe("tarif pilote");
    expect(toast.success).not.toHaveBeenCalled();
    fetchMock.mockImplementation(async () => Response.json(PILOT));
    type(commission, "9");
    press("Continuer");
    expect(within(dialog()).getAllByRole("listitem").map((row) => loose(row.textContent!))).toEqual(["Commission Binah Shelf : 8 % → 9 %"]);
    press("Enregistrer");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[1]![1]!.body as string)).toMatchObject({ commissionRateBps: 900, basedOnId: ID });
  });

  it("refused as unchanged by the API: the first step with the message", async () => {
    await show();
    fetchMock.mockImplementation(async () => Response.json({ error: { code: "PRICING_UNCHANGED" } }, { status: 409 }));
    edit();
    type(commission, "8");
    type(reasonLabel, "tarif pilote");
    press("Continuer");
    press("Enregistrer");
    await waitFor(() => expect(within(dialog()).getByRole("alert")).toHaveTextContent("Ces taux sont déjà ceux d’aujourd’hui."));
  });

  it("a lost answer says so and keeps the confirmation", async () => {
    await show();
    fetchMock.mockRejectedValue(new Error("offline"));
    edit();
    type(commission, "8");
    type(reasonLabel, "tarif pilote");
    press("Continuer");
    press("Enregistrer");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Les taux n’ont pas pu être enregistrés. Réessayez."));
    expect(dialog()).toHaveAccessibleName("Appliquer ces taux aux prochaines commandes ?");
  });

  it("the second factor's time over: the page is read again, so the code screen comes back", async () => {
    await show();
    fetchMock.mockImplementation(async () => Response.json({ error: { code: "SECOND_FACTOR_REQUIRED" } }, { status: 403 }));
    edit();
    type(commission, "8");
    type(reasonLabel, "tarif pilote");
    press("Continuer");
    press("Enregistrer");
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("« Annuler » sends nothing; on a phone the form is a drawer", async () => {
    setViewport(390);
    await show();
    edit();
    expect(dialog()).toHaveAttribute("data-overlay-mode", "drawer");
    press("Annuler");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refused by the gate: the page renders nothing, the layout shows the 404 or the code screen", async () => {
    for (const status of [401, 403, 404]) {
      answer.status = status;
      answer.data = undefined;
      expect(await SettingsPage()).toBeNull();
    }
  });
});

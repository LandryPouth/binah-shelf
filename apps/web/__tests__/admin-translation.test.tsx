import { setViewport } from "@binah/ui/test/viewport";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../messages/en.json";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/translation",
}));
const SessionRefresh = vi.fn((_props: unknown) => null);
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "adminTranslation" }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const answer: { status: number; data?: unknown } = { status: 200 };
const client = { GET: async () => ({ data: answer.data, response: new Response(null, { status: answer.status }) }) };
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));
// The terms are accepted (terms-private-pages.test.tsx covers the pages that wait for it).
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));

const { default: TranslationPage } = await import("@/app/[locale]/(admin)/admin/translation/page");

const OVERVIEW = {
  configured: true,
  enabled: false,
  changedAt: "2026-12-12T09:30:00.000Z",
  monthBilledCharacters: 125_000,
  monthlyBudget: 500_000,
  todayBilledCharacters: 4_200,
  dailyBudget: 200_000,
  shopDailyBudget: 20_000,
  topShopsToday: [
    { shopName: "Librairie Le Baobab", billedCharacters: 3_000 },
    { shopName: "Mama Rose Livres", billedCharacters: 1_200 },
  ],
  circuit: { open: false, reason: null, until: null },
};

const show = async (overview: Partial<typeof OVERVIEW> | Record<string, unknown> = {}) => {
  answer.status = 200;
  answer.data = { ...OVERVIEW, ...overview };
  return renderWithIntl(await TranslationPage());
};
const toggle = () => screen.getByRole("switch", { name: "Traduire les descriptions" });

beforeEach(() => {
  refresh.mockReset();
  for (const fn of Object.values(toast)) fn.mockReset();
  setViewport(1440);
});
afterEach(() => vi.restoreAllMocks());

describe("/admin/translation (story 12-05, R8)", () => {
  it("no key disables switch: « Non configurée » and how to turn it on", async () => {
    await show({ configured: false });
    expect(toggle()).toBeDisabled();
    expect(screen.getByText("Non configurée")).toBeInTheDocument();
    expect(screen.getByText("Ajoutez une clé DeepL pour l’allumer.")).toBeInTheDocument();
  });

  it("no key but still on (the key was removed): the switch can still be turned off", async () => {
    await show({ configured: false, enabled: true });
    expect(toggle()).toBeEnabled();
    expect(toggle()).toBeChecked();
  });

  it("two shops with the same name are two rows, without a duplicate key", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await show({
      topShopsToday: [
        { shopName: "Librairie du Centre", billedCharacters: 3_000 },
        { shopName: "Librairie du Centre", billedCharacters: 1_200 },
      ],
    });
    expect(screen.getAllByText("Librairie du Centre")).toHaveLength(2);
    expect(error.mock.calls.some((call) => String(call[0]).includes("same key"))).toBe(false);
  });

  it("shows the state, the month and the day against the budgets, the top shops and the circuit, dates in Douala", async () => {
    await show();
    expect(toggle()).not.toBeChecked();
    expect(screen.getByText("Coupée")).toBeInTheDocument();
    // 09:30 UTC is 10:30 in Douala.
    expect(screen.getByText(/Dernier changement le 12 décembre.*10:30/)).toBeInTheDocument();
    const month = screen.getByRole("meter", { name: "Ce mois-ci" });
    expect(month).toHaveAttribute("aria-valuenow", "125000");
    expect(month).toHaveAttribute("aria-valuemax", "500000");
    expect(screen.getByRole("meter", { name: "Aujourd’hui" })).toHaveAttribute("aria-valuemax", "200000");
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([expect.stringContaining("Librairie Le Baobab"), expect.stringContaining("Mama Rose Livres")]);
    expect(screen.getByText("Normal : les traductions partent.")).toBeInTheDocument();
  });

  it("no shop translated today: an honest empty line, no table", async () => {
    await show({ topShopsToday: [], todayBilledCharacters: 0 });
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText("Aucune description traduite aujourd’hui.")).toBeInTheDocument();
  });

  it("an open circuit after a quota says until when, in Douala", async () => {
    await show({ circuit: { open: true, reason: "quota", until: "2027-01-01T00:00:00.000Z" } });
    expect(screen.getByText(/En pause jusqu’au 1 janvier.*01:00 : le quota DeepL du mois est atteint\./)).toBeInTheDocument();
  });

  it("turning it on asks for a reason, refuses a short one, then sends it and shows the new state", async () => {
    await show();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ ...OVERVIEW, enabled: true }));
    fireEvent.click(toggle());
    const dialog = await screen.findByRole("dialog", { name: "Allumer la traduction ?" });
    const reason = within(dialog).getByLabelText("Pourquoi ? (gardé dans le journal)");
    fireEvent.change(reason, { target: { value: "Trop bref" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Allumer" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Écrivez au moins 10 caractères.");
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(reason, { target: { value: "  Lancement   de la version anglaise.  " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Allumer" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Traduction allumée."));
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/admin/translation");
    expect(init).toMatchObject({ method: "PUT" });
    expect(JSON.parse(init!.body as string)).toEqual({ enabled: true, reason: "Lancement de la version anglaise." });
    expect(toggle()).toBeChecked();
    expect(screen.getByText("Allumée")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });

  it("cancelling leaves the switch as it was and sends nothing", async () => {
    await show({ enabled: true });
    const fetchMock = vi.spyOn(globalThis, "fetch");
    fireEvent.click(toggle());
    const dialog = await screen.findByRole("dialog", { name: "Couper la traduction ?" });
    fireEvent.click(within(dialog).getAllByRole("button", { name: "Annuler" })[0]!);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(toggle()).toBeChecked();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a failed change says so and keeps the state", async () => {
    await show();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 500 }));
    fireEvent.click(toggle());
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Lancement de la version anglaise." } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Allumer" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Le changement n’a pas abouti. Réessayez."));
    // The reason stays open, kept, to try again; the switch behind it has not moved.
    expect(within(dialog).getByRole("textbox")).toHaveValue("Lancement de la version anglaise.");
    expect(screen.getByRole("switch", { name: "Traduire les descriptions", hidden: true })).not.toBeChecked();
  });

  it("on a phone the reason opens in the bottom drawer", async () => {
    setViewport(390);
    await show();
    fireEvent.click(toggle());
    expect(await screen.findByRole("dialog", { name: "Allumer la traduction ?" })).toBeInTheDocument();
  });

  it("refused by the guichet's gate (404, 403, 401): nothing, the layout shows the 404 or the code screen (story 10-07)", async () => {
    answer.data = undefined;
    for (const status of [404, 403, 401]) {
      answer.status = status;
      expect(await TranslationPage()).toBeNull();
    }
    expect(SessionRefresh).not.toHaveBeenCalled();
  });

  it("every word exists in English too", () => {
    const keys = (o: object, prefix = ""): string[] =>
      Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v as object, `${prefix}${k}.`) : [`${prefix}${k}`]));
    expect(keys(en.adminTranslation).sort()).toEqual(keys(messages.adminTranslation).sort());
  });
});

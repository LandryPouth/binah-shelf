import { setViewport } from "@binah/ui/test/viewport";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { feeDays, readAmount } from "@/lib/owner-entries";
import { renderWithIntl } from "./intl";

/** Story 08-16: « Frais et retraits » of the guichet. Every amount below is what the API answered. */
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/money/entries",
}));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "ownerEntries" }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const server: { status: number; data?: unknown } = { status: 200 };
const client = { GET: async () => ({ data: server.data, response: new Response(null, { status: server.status }) }) };
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));

const { default: MoneyPage } = await import("@/app/[locale]/(admin)/admin/money/entries/page");

const EMPTY = { yourShareXaf: 3708, shortXaf: 0, lastOverDay: "2026-12-31", firstUncoveredDay: null as string | null, feesNotRecordedSince: null as string | null, items: [] as unknown[], nextCursor: null as string | null };
const row = (overrides: Record<string, unknown> = {}) => ({
  id: "11111111-1111-4111-8111-111111111111",
  kind: "FEE",
  amountXaf: 1362,
  periodFrom: "2026-12-01",
  periodTo: "2026-12-15",
  reason: "relevé du tableau de bord",
  actor: { type: "you", name: null },
  createdAt: "2026-12-16T09:00:00.000Z",
  reversesId: null,
  reversesAt: null,
  undoneAt: null,
  ...overrides,
});
const withdrawalRow = (overrides: Record<string, unknown> = {}) =>
  row({ id: "22222222-2222-4222-8222-222222222222", kind: "WITHDRAWAL", amountXaf: 3000, periodFrom: null, periodTo: null, createdAt: "2026-12-17T09:00:00.000Z", ...overrides });

const loose = (text: string | null) => (text ?? "").replace(/\s/g, " ");
const show = async (entries: unknown = EMPTY) => {
  server.status = 200;
  server.data = entries;
  return renderWithIntl(await MoneyPage());
};

type Call = { method: string; url: string; body?: Record<string, unknown> };
type Reply = { status: number; body?: unknown } | "lost";
let calls: Call[] = [];
let replies: Array<Reply | Promise<Reply>> = [];
const reply = (body: unknown, status = 200) => replies.push({ status, body });
/** A slow answer: nothing comes back until the returned function is called. */
const held = () => {
  let answer!: (reply: Reply) => void;
  replies.push(new Promise<Reply>((resolve) => (answer = resolve)));
  return (body: unknown) => act(async () => answer({ status: 200, body }));
};
const refuse = (code: string, amountXaf?: number) => reply({ error: { code, message: "x", ...(amountXaf === undefined ? {} : { details: { amountXaf } }) } }, 409);
const posts = () => calls.filter((call) => call.method === "POST");

beforeEach(() => {
  refresh.mockReset();
  for (const fn of Object.values(toast)) fn.mockReset();
  calls = [];
  replies = [];
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    calls.push({ method: init?.method ?? "GET", url: input, ...(init?.body ? { body: JSON.parse(init.body as string) as Record<string, unknown> } : {}) });
    const next = await replies.shift();
    if (!next) throw new Error(`no reply prepared for ${input}`);
    if (next === "lost") throw new TypeError("network");
    return new Response(JSON.stringify(next.body), { status: next.status, headers: { "content-type": "application/json" } });
  });
  setViewport(1440);
});
afterEach(() => vi.unstubAllGlobals());

const dialog = () => screen.getByRole("dialog");
const footer = () => within(dialog().querySelector("[data-slot=overlay-footer]") as HTMLElement);
const press = (name: string, detail = 1) => fireEvent.click(footer().getByRole("button", { name }), { detail });
const type = (label: string, value: string) => fireEvent.change(within(dialog()).getByLabelText(label), { target: { value } });
const open = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const pick = async (label: string, day: RegExp) => {
  fireEvent.keyDown(within(dialog()).getByRole("combobox", { name: label }), { key: "ArrowDown" });
  fireEvent.keyDown(await screen.findByRole("option", { name: day }), { key: "Enter" });
};
const AMOUNT = "Montant retiré";
const UNANSWERED = "Pas de réponse. Réessayez : la même ligne n’est jamais enregistrée deux fois.";
const FEE_AMOUNT = "Frais lus dans le tableau de bord MMGate";
const preview = (yourShareXaf: number, yourShareAfterXaf: number, more: Record<string, unknown> = {}) => ({ yourShareXaf, yourShareAfterXaf, refusal: null, expected: null, ...more });

/** The withdrawal form filled and taken to its confirmation. */
async function toConfirmation(amount = "3 000") {
  open("Enregistrer un retrait");
  type(AMOUNT, amount);
  type("Pourquoi", "retrait du mois");
  reply(preview(3708, 708));
  press("Continuer");
  await screen.findByRole("heading", { name: /^Enregistrer un retrait de/ });
}

describe("the amount typed and the days offered", () => {
  it.each<[string, string, number]>([["3000", "fr", 3000], [" 3 000 ", "fr", 3000], ["3\u202F000", "fr", 3000], ["3,000", "en", 3000], ["100000000", "fr", 100_000_000]])("reads %j (%s) as %i", (text, locale, amount) => {
    expect(readAmount(text, locale)).toBe(amount);
  });

  it.each(["", "0", "-5", "3,5", "3.5", "3,000", "1e3", "100000001", "12 F"])("does not read %j in French", (text) => {
    expect(readAmount(text, "fr")).toBeNull();
  });

  it("offers the 92 days that are over, the newest first", () => {
    const days = feeDays("2026-03-01");
    expect(days).toHaveLength(92);
    expect(days.slice(0, 2)).toEqual(["2026-03-01", "2026-02-28"]);
    expect(days.at(-1)).toBe("2025-11-30");
  });

  it("offers older days too, back to the first one no fee covers", () => {
    const days = feeDays("2026-03-01", "2025-09-01");
    expect(days[0]).toBe("2026-03-01");
    expect(days.at(-1)).toBe("2025-09-01");
    expect(days).toHaveLength(182);
    // A hole inside the 92 days changes nothing.
    expect(feeDays("2026-03-01", "2026-02-01")).toHaveLength(92);
    expect(feeDays("2026-03-01", null)).toHaveLength(92);
  });
});

describe("/admin/money/entries (story 08-16)", () => {
  it("says what it is, what is yours, and that nothing is recorded yet", async () => {
    await show();
    expect(screen.getByText("Guichet · Argent")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Frais et retraits" })).toBeInTheDocument();
    expect(screen.getByText("Ce que MMGate a pris et ce que vous avez retiré. Cette page l’écrit au grand livre ; elle n’envoie rien.")).toBeInTheDocument();
    expect(loose(screen.getByText(/^À vous :/).textContent)).toBe("À vous : 3 708 F");
    expect(screen.getByText("Rien d’enregistré pour l’instant.")).toBeInTheDocument();
    expect(screen.queryByText(/^Il manque/)).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByRole("button", { name: "Enregistrer des frais" })).toBeInTheDocument();
  });

  it("when fees took more than was yours, « à vous » reads 0 and the page says how much is missing", async () => {
    await show({ ...EMPTY, yourShareXaf: 0, shortXaf: 1000 });
    expect(loose(screen.getByText(/^Il manque/).textContent)).toBe("Il manque 1 000 F : ne retirez rien pour l’instant.");
  });

  it("draws nothing for a visitor the API refuses: the gate answers", async () => {
    server.status = 404;
    server.data = undefined;
    expect(await MoneyPage()).toBeNull();
  });

  it("lists the lines, names an undone one and the one undoing it, and reads older ones on demand", async () => {
    await show({
      ...EMPTY,
      items: [withdrawalRow({ id: "3", reversesId: "2", reversesAt: "2026-12-17T09:00:00.000Z" }), withdrawalRow({ id: "2", undoneAt: "2026-12-18T09:00:00.000Z" }), row()],
      nextCursor: "next",
    });
    const [undo, undone, fee] = within(screen.getByRole("list", { name: "Lignes enregistrées" })).getAllByRole("listitem");
    expect(loose(fee!.textContent)).toMatch(/Frais MMGate · du 1.*déc.*2026 au 15.*déc.*2026/);
    expect(loose(fee!.textContent)).toContain("1 362 F");
    expect(loose(fee!.textContent)).toContain("relevé du tableau de bord");
    expect(loose(fee!.textContent)).toContain("Vous");
    expect(undone!.textContent).toMatch(/Retrait.*Annulé le 18.*déc/s);
    expect(undo!.textContent).toMatch(/Retrait.*Annule la ligne du 17.*déc/s);
    reply({ ...EMPTY, items: [row(), row({ id: "4", periodFrom: "2026-11-01", periodTo: "2026-11-30" })] });
    open("Plus ancien");
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(4));
    expect(calls[0]!.url).toBe("/api/v1/admin/money/entries?after=next");
    expect(screen.queryByRole("button", { name: "Plus ancien" })).toBeNull();
  });

  it("a withdrawal: the form, then its confirmation with « à vous » before and after, then written", async () => {
    await show({ ...EMPTY, firstUncoveredDay: "2026-12-01", feesNotRecordedSince: "2026-12-01" });
    open("Enregistrer un retrait");
    expect(within(dialog()).getByText("Enregistrez-le ici avant de le faire chez MMGate.")).toBeInTheDocument();
    expect(loose(within(dialog()).getByText(/^Des jours sans frais/).textContent)).toMatch(/^Des jours sans frais enregistrés, le premier : 1.* déc.* 2026\. Enregistrez-les d’abord : il vous reste peut-être moins\.$/);
    type(AMOUNT, "3 000");
    type("Pourquoi", "  retrait   du mois ");
    reply(preview(3708, 708));
    press("Continuer");
    expect(loose((await screen.findByRole("heading", { name: /^Enregistrer un retrait de/ })).textContent)).toBe("Enregistrer un retrait de 3 000 F ?");
    expect(calls[0]!.url).toBe("/api/v1/admin/money/entries/preview?kind=WITHDRAWAL&amountXaf=3000");
    expect(loose(within(dialog()).getByText(/^À vous :/).textContent)).toBe("À vous : 3 708 F → 708 F");
    expect(posts()).toHaveLength(0);

    // « Retour » keeps what was typed.
    press("Retour");
    expect(within(dialog()).getByLabelText(AMOUNT)).toHaveValue("3 000");
    reply(preview(3708, 708));
    press("Continuer");
    await screen.findByRole("heading", { name: /^Enregistrer un retrait de/ });

    reply({ ...EMPTY, yourShareXaf: 708, items: [withdrawalRow()] });
    press("Enregistrer");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(posts()[0]).toMatchObject({ url: "/api/v1/admin/money/entries", body: { kind: "WITHDRAWAL", amountXaf: 3000, reason: "retrait du mois" } });
    expect(Object.keys(posts()[0]!.body!).sort()).toEqual(["amountXaf", "id", "kind", "reason"]);
    expect(posts()[0]!.body!.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(toast.success).toHaveBeenCalledWith("Enregistré.");
    expect(loose(screen.getByText(/^À vous :/).textContent)).toBe("À vous : 708 F");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("a retry after a lost answer, or a refusal of the server, sends the same id; a new form another one", async () => {
    await show();
    await toConfirmation();
    replies.push("lost");
    press("Enregistrer");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(UNANSWERED));
    await waitFor(() => expect(footer().getByRole("button", { name: "Enregistrer" })).toBeEnabled());
    reply({ error: { code: "INTERNAL" } }, 500);
    press("Enregistrer");
    await waitFor(() => expect(posts()).toHaveLength(2));
    await waitFor(() => expect(footer().getByRole("button", { name: "Enregistrer" })).toBeEnabled());
    reply({ error: { code: "RATE_LIMITED" } }, 429);
    press("Enregistrer");
    // An earlier answer was lost: that the line is not written cannot be said.
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(3));
    expect(toast.error).toHaveBeenLastCalledWith(UNANSWERED);
    await waitFor(() => expect(footer().getByRole("button", { name: "Enregistrer" })).toBeEnabled());
    reply(EMPTY);
    press("Enregistrer");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(new Set(posts().map((call) => call.body!.id)).size).toBe(1);

    await toConfirmation();
    reply(EMPTY);
    press("Enregistrer");
    await waitFor(() => expect(posts()).toHaveLength(5));
    expect(posts()[4]!.body!.id).not.toBe(posts()[0]!.body!.id);
  });

  it("a refusal of the server with no lost answer before it says nothing was recorded", async () => {
    await show();
    await toConfirmation();
    reply({ error: { code: "RATE_LIMITED" } }, 429);
    press("Enregistrer");
    await waitFor(() => expect(toast.error).toHaveBeenLastCalledWith("Rien n’a été enregistré. Réessayez."));
  });

  it.each([429, 503])("after a lost answer, a preview answered %i does not say nothing was recorded", async (status) => {
    await show();
    await toConfirmation();
    replies.push("lost");
    press("Enregistrer");
    await waitFor(() => expect(footer().getByRole("button", { name: "Retour" })).toBeEnabled());
    reply(EMPTY);
    press("Retour");
    reply({ error: { code: "X" } }, status);
    press("Continuer");
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2));
    expect(toast.error).toHaveBeenLastCalledWith(UNANSWERED);
  });

  it("after a lost answer to an undo, a later 429 does not say nothing was recorded", async () => {
    await show({ ...EMPTY, items: [withdrawalRow()] });
    open("Détail");
    press("Annuler cette ligne");
    type("Pourquoi", "tapée par erreur");
    replies.push("lost");
    press("Annuler cette ligne");
    await waitFor(() => expect(footer().getByRole("button", { name: "Annuler cette ligne" })).toBeEnabled());
    reply({ error: { code: "RATE_LIMITED" } }, 429);
    press("Annuler cette ligne");
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2));
    expect(toast.error).toHaveBeenLastCalledWith(UNANSWERED);
  });

  it("the second tap of a double tap does nothing", async () => {
    await show();
    await toConfirmation();
    press("Enregistrer", 2);
    expect(posts()).toHaveLength(0);
  });

  it("the same amount within 24 h is asked, and « Oui, une autre » sends the same id with « confirmed »", async () => {
    await show();
    await toConfirmation();
    refuse("SAME_ENTRY_RECENTLY", 3000);
    // The other line exists: the list behind the question is read again.
    reply({ ...EMPTY, yourShareXaf: 708, items: [withdrawalRow()] });
    press("Enregistrer");
    expect(loose((await within(dialog()).findByRole("alert")).textContent)).toBe("Vous avez déjà enregistré 3 000 F aujourd’hui ou hier. Est-ce une autre opération ?");
    expect(posts()[0]!.body).not.toHaveProperty("confirmed");
    await waitFor(() => expect(screen.getAllByRole("listitem", { hidden: true })).toHaveLength(1));
    reply(EMPTY);
    press("Oui, une autre");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(posts()[1]!.body).toMatchObject({ id: posts()[0]!.body!.id, confirmed: true });
  });

  it("« Retour » forgets the question: the next save is not confirmed by itself", async () => {
    await show();
    await toConfirmation();
    refuse("SAME_ENTRY_RECENTLY", 3000);
    reply(EMPTY);
    press("Enregistrer");
    await within(dialog()).findByRole("alert");
    press("Retour");
    reply(preview(3708, 708));
    press("Continuer");
    await screen.findByRole("heading", { name: /^Enregistrer un retrait de/ });
    reply(EMPTY);
    press("Enregistrer");
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect(posts()[1]!.body).not.toHaveProperty("confirmed");
  });

  it("says the most that can be withdrawn, from the preview or from the write", async () => {
    await show();
    open("Enregistrer un retrait");
    type(AMOUNT, "709");
    type("Pourquoi", "retrait du mois");
    reply(preview(708, -1, { refusal: { code: "ABOVE_YOUR_SHARE", amountXaf: 708 } }));
    press("Continuer");
    expect(loose((await within(dialog()).findByRole("alert")).textContent)).toBe("Vous pouvez retirer 708 F au plus. Si vous avez déjà retiré plus, remettez la différence chez MMGate.");
    type(AMOUNT, "708");
    expect(within(dialog()).queryByRole("alert")).toBeNull();
    reply(preview(708, 0));
    press("Continuer");
    await screen.findByRole("heading", { name: /^Enregistrer un retrait de/ });
    refuse("ABOVE_YOUR_SHARE", 100);
    press("Enregistrer");
    expect(loose((await within(dialog()).findByRole("alert")).textContent)).toMatch(/^Vous pouvez retirer 100 F au plus/);
    expect(within(dialog()).getByLabelText(AMOUNT)).toHaveValue("708");
  });

  it("a fee: its days, then how it compares with the rates; each refusal in its words", async () => {
    await show();
    open("Enregistrer des frais");
    expect(within(dialog()).queryByText(/Enregistrez-le ici/)).toBeNull();
    press("Continuer");
    expect(within(dialog()).getByText("Choisissez le premier et le dernier jour.")).toBeInTheDocument();
    await pick("Du", /^15\sdéc\.\s2026$/);
    await pick("Au", /^1(er)?\sdéc\.\s2026$/);
    press("Continuer");
    expect(within(dialog()).getByText("Le dernier jour vient avant le premier.")).toBeInTheDocument();
    await pick("Du", /^1(er)?\sdéc\.\s2026$/);
    await pick("Au", /^15\sdéc\.\s2026$/);
    type(FEE_AMOUNT, "1362");
    type("Pourquoi", "relevé du tableau de bord");
    expect(calls).toHaveLength(0);
    reply(preview(5070, 3708, { expected: { expectedXaf: 1170, gapXaf: 192 } }));
    press("Continuer");
    expect(loose((await screen.findByRole("heading", { name: /de frais \?$/ })).textContent)).toBe("Enregistrer 1 362 F de frais ?");
    expect(calls[0]!.url).toBe("/api/v1/admin/money/entries/preview?kind=FEE&amountXaf=1362&from=2026-12-01&to=2026-12-15");
    expect(loose(within(dialog()).getByText(/^Attendu/).textContent)).toBe(
      "Attendu d’après vos taux : 1 170 F. Écart : +192 F. Un écart est normal : MMGate prend aussi des frais sur la livraison et les remboursements.",
    );
    for (const [code, sentence] of [
      ["PERIOD_OVERLAP", "Des frais sont déjà enregistrés pour une partie de ces jours."],
      ["PERIOD_NOT_OVER", "Choisissez des jours terminés : hier au plus tard."],
    ]) {
      refuse(code!);
      // Days already recorded prove a line the list may not show: it is read again.
      if (code === "PERIOD_OVERLAP") reply({ ...EMPTY, items: [row()] });
      press("Enregistrer");
      expect((await within(dialog()).findByRole("alert")).textContent).toBe(sentence);
      if (code === "PERIOD_OVERLAP") await waitFor(() => expect(screen.getAllByRole("listitem", { hidden: true })).toHaveLength(1));
      reply(preview(5070, 3708));
      press("Continuer");
      await screen.findByRole("heading", { name: /de frais \?$/ });
    }
    refuse("ABOVE_CASH", 5070);
    press("Enregistrer");
    expect(loose((await within(dialog()).findByRole("alert")).textContent)).toBe("C’est plus que ce qu’il y a chez MMGate d’après notre grand livre : 5 070 F.");
    expect(posts()[0]!.body).toMatchObject({ kind: "FEE", amountXaf: 1362, periodFrom: "2026-12-01", periodTo: "2026-12-15" });
  });

  it("checks the amount and the reason before asking anything", async () => {
    await show();
    open("Enregistrer un retrait");
    type(AMOUNT, "0");
    type("Pourquoi", "trop bref");
    press("Continuer");
    expect(loose(within(dialog()).getAllByRole("alert")[0]!.textContent)).toBe("Tapez un nombre entier de francs, de 1 à 100 000 000 F.");
    expect(within(dialog()).getByText("Écrivez entre 10 et 300 caractères.")).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it("an id already holding another content closes the form and reads the list again", async () => {
    await show();
    await toConfirmation();
    refuse("ENTRY_ID_TAKEN");
    reply({ ...EMPTY, items: [withdrawalRow()] });
    press("Enregistrer");
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(1));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(toast.error).toHaveBeenCalledWith("Cette ligne avait déjà été enregistrée autrement : vérifiez la liste.");
  });

  it("signed out meanwhile, or the second factor over: the form closes and the gate answers", async () => {
    await show();
    await toConfirmation();
    reply({ error: { code: "SECOND_FACTOR_REQUIRED" } }, 403);
    reply({ error: { code: "SECOND_FACTOR_REQUIRED" } }, 403);
    press("Enregistrer");
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a fee's sheet reads what the rates expected; « Annuler cette ligne » asks a reason and sends its own id", async () => {
    await show({ ...EMPTY, items: [row()] });
    reply({ expectedXaf: 1170, recordedXaf: 1362, gapXaf: 192 });
    open("Détail");
    expect(loose((await within(dialog()).findByText(/^Attendu/)).textContent)).toMatch(/1 170 F. Écart : \+192 F/);
    expect(calls[0]!.url).toBe("/api/v1/admin/money/expected-fee?from=2026-12-01&to=2026-12-15");
    press("Annuler cette ligne");
    expect(loose(within(dialog()).getByRole("heading").textContent)).toBe("Annuler 1 362 F ?");
    expect(within(dialog()).getByText("La ligne reste, une ligne inverse est ajoutée.")).toBeInTheDocument();
    press("Annuler cette ligne");
    expect(within(dialog()).getByText("Écrivez entre 10 et 300 caractères.")).toBeInTheDocument();
    expect(posts()).toHaveLength(0);
    type("Pourquoi", "tapée par erreur");
    replies.push("lost");
    press("Annuler cette ligne");
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await waitFor(() => expect(footer().getByRole("button", { name: "Annuler cette ligne" })).toBeEnabled());
    reply({ ...EMPTY, items: [row({ id: "9", reversesId: row().id, reversesAt: row().createdAt }), row({ undoneAt: "2027-01-01T09:00:00.000Z" })] });
    press("Annuler cette ligne");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(posts().map((call) => call.url)).toEqual(Array(2).fill(`/api/v1/admin/money/entries/${row().id}/undo`));
    expect(posts()[1]!.body).toEqual({ id: posts()[0]!.body!.id, reason: "tapée par erreur" });
    expect(posts()[0]!.body!.id).not.toBe(row().id);
    expect(toast.success).toHaveBeenCalledWith("Enregistré.");
  });

  it("a line undone, or undoing one, has no undo and no comparison", async () => {
    await show({ ...EMPTY, items: [row({ id: "9", reversesId: row().id, reversesAt: row().createdAt }), row({ undoneAt: "2027-01-01T09:00:00.000Z" })] });
    for (const button of screen.getAllByRole("button", { name: "Détail" })) {
      fireEvent.click(button);
      expect(footer().queryByRole("button", { name: "Annuler cette ligne" })).toBeNull();
      expect(within(dialog()).queryByText(/^Attendu/)).toBeNull();
      press("Fermer");
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    }
    expect(calls).toHaveLength(0);
  });

  it("undone meanwhile: said, and the list read again", async () => {
    await show({ ...EMPTY, items: [withdrawalRow()] });
    open("Détail");
    press("Annuler cette ligne");
    type("Pourquoi", "tapée par erreur");
    refuse("ENTRY_ALREADY_UNDONE");
    reply({ ...EMPTY, items: [withdrawalRow({ undoneAt: "2027-01-01T09:00:00.000Z" })] });
    press("Annuler cette ligne");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(toast.error).toHaveBeenCalledWith("Cette ligne est déjà annulée.");
    expect(await screen.findByText(/^Annulé le/)).toBeInTheDocument();
  });

  it("on a phone the form is the bottom drawer", async () => {
    setViewport(390);
    await show();
    open("Enregistrer un retrait");
    expect(dialog()).toHaveAttribute("data-overlay-mode", "drawer");
  });

  const STALE = "La liste n’a pas pu être relue : elle n’est peut-être pas à jour.";
  const reads = () => calls.filter((call) => call.method === "GET" && call.url === "/api/v1/admin/money/entries");
  /** The overlay closed as Escape, the backdrop or the drawer's handle close it. */
  const dismiss = () => fireEvent.click(dialog().querySelector("[data-slot=overlay-close]") as HTMLElement);
  /** A withdrawal sent, its answer lost. */
  async function lostWithdrawal() {
    await toConfirmation();
    replies.push("lost");
    press("Enregistrer");
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await waitFor(() => expect(footer().getByRole("button", { name: "Retour" })).toBeEnabled());
  }

  it("after a lost answer, « Retour » then closing each read the list again: the line written shows", async () => {
    await show();
    await lostWithdrawal();
    expect(reads()).toHaveLength(0);
    reply({ ...EMPTY, yourShareXaf: 708, items: [withdrawalRow()] });
    press("Retour");
    await waitFor(() => expect(screen.getAllByRole("listitem", { hidden: true })).toHaveLength(1));
    expect(reads()).toHaveLength(1);
    expect(within(dialog()).getByLabelText(AMOUNT)).toHaveValue("3 000");
    reply({ ...EMPTY, yourShareXaf: 708, items: [withdrawalRow(), row()] });
    press("Annuler");
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(2));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(reads()).toHaveLength(2);
    expect(screen.queryByText(STALE)).toBeNull();
  });

  it("after a lost answer, dismissing the confirmation reads the list again", async () => {
    await show();
    await lostWithdrawal();
    reply({ ...EMPTY, yourShareXaf: 708, items: [withdrawalRow()] });
    dismiss();
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(1));
    expect(reads()).toHaveLength(1);
  });

  it("a list that cannot be read again says so, until « Relire » reads it", async () => {
    await show();
    await lostWithdrawal();
    replies.push("lost");
    dismiss();
    expect(await screen.findByText(STALE)).toHaveAttribute("role", "alert");
    expect(refresh).toHaveBeenCalled();
    replies.push("lost");
    fireEvent.click(screen.getByRole("button", { name: "Relire" }));
    await waitFor(() => expect(reads()).toHaveLength(2));
    expect(screen.getByText(STALE)).toBeInTheDocument();
    reply({ ...EMPTY, yourShareXaf: 708, items: [withdrawalRow()] });
    fireEvent.click(await screen.findByRole("button", { name: "Relire" }));
    await waitFor(() => expect(screen.queryByText(STALE)).toBeNull());
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("without a lost answer, « Retour » and closing read nothing", async () => {
    await show();
    await toConfirmation();
    press("Retour");
    press("Annuler");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(reads()).toHaveLength(0);
  });

  it("an undo whose answer is lost: « Retour » reads the list and the sheet shows the line undone", async () => {
    await show({ ...EMPTY, items: [withdrawalRow()] });
    open("Détail");
    press("Annuler cette ligne");
    type("Pourquoi", "tapée par erreur");
    replies.push("lost");
    press("Annuler cette ligne");
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await waitFor(() => expect(footer().getByRole("button", { name: "Retour" })).toBeEnabled());
    const undone = { ...EMPTY, items: [withdrawalRow({ undoneAt: "2027-01-01T09:00:00.000Z" })] };
    reply(undone);
    press("Retour");
    expect(await within(dialog()).findByText(/^Annulé le/)).toBeInTheDocument();
    expect(footer().queryByRole("button", { name: "Annuler cette ligne" })).toBeNull();
    reply(undone);
    press("Fermer");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(reads()).toHaveLength(2);
  });

  it("a fee's form offers the days back to the first one not recorded, 92 at most at a time", async () => {
    // 1 September to 31 December 2026: 122 days.
    await show({ ...EMPTY, firstUncoveredDay: "2026-09-01", feesNotRecordedSince: "2026-09-01" });
    open("Enregistrer des frais");
    await pick("Du", /^1(er)?\ssept\.\s2026$/);
    await pick("Au", /^2\sdéc\.\s2026$/);
    type(FEE_AMOUNT, "1362");
    type("Pourquoi", "relevé du tableau de bord");
    press("Continuer");
    expect(within(dialog()).getByRole("alert").textContent).toBe("Choisissez 92 jours au plus.");
    expect(calls).toHaveLength(0);
    // 92 days, both included.
    await pick("Au", /^1(er)?\sdéc\.\s2026$/);
    reply(preview(5070, 3708));
    press("Continuer");
    await screen.findByRole("heading", { name: /de frais \?$/ });
    expect(calls[0]!.url).toBe("/api/v1/admin/money/entries/preview?kind=FEE&amountXaf=1362&from=2026-09-01&to=2026-12-01");
  });

  it("an old hole too short to be warned of can still be typed", async () => {
    // Nothing is late (7 days or less uncovered), but 1 September is uncovered.
    await show({ ...EMPTY, firstUncoveredDay: "2026-09-01" });
    open("Enregistrer des frais");
    await pick("Du", /^1(er)?\ssept\.\s2026$/);
    press("Annuler");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    open("Enregistrer un retrait");
    expect(within(dialog()).queryByText(/^Des jours sans frais/)).toBeNull();
  });

  it("an older page answered after a newer list is dropped: the figures stay, and « Plus ancien » reads from the new end", async () => {
    await show({ ...EMPTY, items: [row()], nextCursor: "old" });
    const answerOlder = held();
    open("Plus ancien");
    await toConfirmation();
    reply({ ...EMPTY, yourShareXaf: 708, items: [withdrawalRow()], nextCursor: "new" });
    press("Enregistrer");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await answerOlder({ ...EMPTY, items: [row({ id: "4", periodFrom: "2026-11-01", periodTo: "2026-11-30" })] });
    expect(loose(screen.getByText(/^À vous :/).textContent)).toBe("À vous : 708 F");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    reply({ ...EMPTY, yourShareXaf: 708, items: [row()] });
    fireEvent.click(screen.getByRole("button", { name: "Plus ancien" }));
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(2));
    expect(calls.at(-1)!.url).toBe("/api/v1/admin/money/entries?after=new");
  });

  it("a list read again and answered after a newer write is dropped", async () => {
    await show();
    await lostWithdrawal();
    const answerRead = held();
    dismiss();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await toConfirmation();
    reply({ ...EMPTY, yourShareXaf: 708, items: [withdrawalRow()] });
    press("Enregistrer");
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(1));
    await answerRead(EMPTY);
    expect(loose(screen.getByText(/^À vous :/).textContent)).toBe("À vous : 708 F");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });
});

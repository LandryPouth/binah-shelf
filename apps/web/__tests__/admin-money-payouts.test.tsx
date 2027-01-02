import { setViewport } from "@binah/ui/test/viewport";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { join } from "node:path";
import { createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../messages/en.json";
import fr from "../messages/fr.json";
import { adminNavItems, currentAdminTab } from "@/lib/admin-nav";
import { getDeskPayoutNews } from "@/lib/payout-desk";
import { renderWithIntl } from "./intl";
import { readText } from "./text-checks";

/** Story 08-19: « Versements aux boutiques » of the guichet. Every figure below is what the API answered. */
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/money/payouts",
}));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages: fr, namespace: namespace as "adminPayouts" }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const server: { status: number; money?: unknown; list?: unknown } = { status: 200 };
const client = { GET: async (path: string) => ({ data: server.status === 200 ? (path === "/v1/admin/money-out" ? server.money : server.list) : undefined, response: new Response(null, { status: server.status }) }) };
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));

const { default: PayoutsPage } = await import("@/app/[locale]/(admin)/admin/money/payouts/page");

const OPEN = { enabled: true, stopped: false, stopCode: null, stopId: null, stoppedAt: null, laterStop: null, roomAt: null, queued: { count: 0, amountXaf: 0 }, dailyMaxXaf: 1_000_000 };
const stopped = (overrides: Record<string, unknown> = {}) => ({ ...OPEN, stopped: true, stopCode: "BALANCE", stopId: "5f0c1111-1111-4111-8111-111111111111", stoppedAt: "2027-01-01T09:05:00.000Z", queued: { count: 2, amountXaf: 28_000 }, ...overrides });
const row = (overrides: Record<string, unknown> = {}) => ({
  id: "11111111-1111-4111-8111-111111111111",
  shopName: "Page 237",
  day: "2026-12-31",
  amountXaf: 14_000,
  sentXaf: 0,
  numberMasked: "+237 6•• •• •• 21",
  status: "HELD",
  reason: "ORIGIN_REFUSED",
  actions: ["resume", "cancel"],
  notPayable: false,
  overDailyMax: false,
  noRoom: false,
  roomAt: null,
  waiting: false,
  parts: [],
  ...overrides,
});
const page = (items: unknown[] = [row()], nextCursor: string | null = null) => ({ items, nextCursor, attentionCount: items.length });

type Call = { method: string; url: string; body?: Record<string, unknown> };
type Reply = { status: number; body?: unknown } | "lost";
let calls: Call[] = [];
let replies: Reply[] = [];
const reply = (body: unknown, status = 200) => replies.push({ status, body });
/** What the page reads after an action: the gate, then the list. */
const reread = (money: unknown, list: unknown) => {
  reply(money);
  reply(list);
};
const posts = () => calls.filter((call) => call.method === "POST");

beforeEach(() => {
  refresh.mockReset();
  for (const fn of Object.values(toast)) fn.mockReset();
  calls = [];
  replies = [];
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    calls.push({ method: init?.method ?? "GET", url: input, ...(init?.body ? { body: JSON.parse(init.body as string) as Record<string, unknown> } : {}) });
    const next = replies.shift();
    if (!next) throw new Error(`no reply prepared for ${input}`);
    if (next === "lost") throw new TypeError("network");
    return new Response(JSON.stringify(next.body), { status: next.status, headers: { "content-type": "application/json" } });
  });
  setViewport(1440);
});
afterEach(() => vi.unstubAllGlobals());

const loose = (text: string | null) => (text ?? "").replace(/\s/g, " ");
const show = async (money: unknown = OPEN, list: unknown = page(), locale: "fr" | "en" = "fr") => {
  server.status = 200;
  server.money = money;
  server.list = list;
  return renderWithIntl(await PayoutsPage(), locale);
};
const dialog = () => screen.getByRole("alertdialog");
const footer = () => within(dialog().querySelector("[data-slot=overlay-footer]") as HTMLElement);
const press = (name: string) => fireEvent.click(footer().getByRole("button", { name }));
const because = (value: string) => fireEvent.change(within(dialog()).getByLabelText("Votre raison (10 à 300 caractères)"), { target: { value } });
const open = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const WHY = "Vérifié avec la boutique.";

describe("/admin/money/payouts: the band (story 08-19)", () => {
  it("says money is going out, or that it is switched off, with no button", async () => {
    const { container, unmount } = await show();
    expect(screen.getByRole("heading", { level: 1, name: "Versements aux boutiques" })).toBeInTheDocument();
    expect(screen.getByText("L’argent sort normalement.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Relancer les sorties" })).toBeNull();
    // No eyebrow, no all-caps label.
    expect(container.querySelector(".uppercase")).toBeNull();
    unmount();
    await show({ ...OPEN, enabled: false });
    expect(screen.getByText("Les sorties d’argent sont désactivées. Rien ne part.")).toBeInTheDocument();
  });

  it.each<[string, string]>([
    ["CEILING", "Le plafond de notre compte MMGate est atteint. Relevez-le, puis relancez."],
    ["BALANCE", "Il n’y a plus assez d’argent sur le compte MMGate. Approvisionnez-le, puis relancez."],
    ["DAILY_LIMIT", "La limite d’envoi en 24 h (1 000 000 F) est atteinte. Vérifiez les envois chez MMGate, puis relancez."],
    ["AUTH", "MMGate refuse notre accès. Vérifiez notre compte et sa clé avant de relancer."],
    ["IDENTIFICATION", "MMGate refuse notre accès. Vérifiez notre compte et sa clé avant de relancer."],
    ["UNKNOWN_ANSWER", "Un versement ou un remboursement n’a pas eu de réponse sûre. Vérifiez-le chez MMGate avant de relancer. (UNKNOWN_ANSWER)"],
    ["MISMATCH", "Pour un versement ou un remboursement, MMGate a répondu avec un autre montant ou un autre numéro que celui demandé. Vérifiez-le chez MMGate avant de relancer."],
    ["RESTORE", "La base a été restaurée depuis une sauvegarde : elle peut renvoyer de l’argent déjà parti. Ne relancez pas avant d’avoir comparé avec elle chaque envoi parti chez MMGate depuis la sauvegarde (étape 7 de la restauration)."],
  ])("says why it stopped: %s", async (stopCode, sentence) => {
    const { container } = await show(stopped({ stopCode }));
    expect(loose(container.textContent)).toContain(sentence);
    expect(loose(container.textContent)).toMatch(/Sorties d’argent arrêtées depuis le .+ à 10 h 05\. 2 envois attendent, versements et remboursements compris, 28 000 F en tout\./);
  });

  it("says from when there is room after DAILY_LIMIT", async () => {
    const { container } = await show(stopped({ stopCode: "DAILY_LIMIT", roomAt: "2027-01-02T09:05:00.000Z" }));
    expect(loose(container.textContent)).toMatch(/Avant le .*2 janv.*, l’arrêt reviendra aussitôt\./);
  });

  it("after a restore: says to compare every transfer, in English too", () => {
    const t = createTranslator({ locale: "en", messages: en, namespace: "adminPayouts.band.causes" });
    expect(t("RESTORE")).toBe("The database was restored from a backup: it could send again money that has already left. Do not restart before checking against it every transfer that went to MMGate since the backup (step 7 of the restore).");
  });

  it("after a restore, a later cause is named beside it, and the restart still names the latest stop", async () => {
    const restored = stopped({ stopCode: "RESTORE", laterStop: { code: "UNKNOWN_ANSWER", at: "2027-01-02T08:30:00.000Z" } });
    const { container } = await show(restored);
    const text = loose(container.textContent);
    expect(text).toContain("Ne relancez pas avant d’avoir comparé avec elle chaque envoi parti chez MMGate");
    expect(text).toMatch(/Une autre alerte s’est ajoutée le .*2 janv.* à 9 h 30, à régler aussi/);
    expect(text).toContain("Un versement ou un remboursement n’a pas eu de réponse sûre.");
    open("Relancer les sorties");
    because(WHY);
    reply({ ...OPEN });
    reread(OPEN, page([]));
    press("Relancer les sorties");
    await waitFor(() => expect(posts()[0]?.body).toEqual({ reason: WHY, stopId: restored.stopId }));
  });

  it("no later cause: nothing more is said", async () => {
    const { container } = await show(stopped({ stopCode: "RESTORE" }));
    expect(loose(container.textContent)).not.toContain("Une autre alerte");
  });

  it("the gate’s line missing: no restart button, which could only fail; the runbook instead", async () => {
    const { container } = await show(stopped({ stopCode: null, stopId: null, stoppedAt: null }));
    expect(loose(container.textContent)).toContain("L’état des sorties d’argent est introuvable dans la base : rien ne part, et cette page ne peut pas relancer. Suivez le guide d’exploitation, « L’argent ne sort plus » (MONEY_OUT_STOPPED_GATE_MISSING).");
    expect(screen.queryByRole("button", { name: "Relancer les sorties" })).toBeNull();
    expect(loose(container.textContent)).not.toContain("arrêtées depuis le");
  });

  it("restarted while MONEY_OUT is off: never says money leaves again", async () => {
    await show(stopped({ enabled: false }));
    open("Relancer les sorties");
    expect(loose(dialog().textContent)).toContain("rien ne partira tant qu’elles le restent.");
    because(WHY);
    reply({ ...OPEN, enabled: false });
    reread({ ...OPEN, enabled: false }, page([]));
    press("Relancer les sorties");
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("L’arrêt est levé. Les sorties d’argent restent désactivées : rien ne part."));
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it("restarts the stop on screen, with its reason; a short one keeps the dialog open", async () => {
    await show(stopped());
    open("Relancer les sorties");
    expect(loose(dialog().textContent)).toContain("Les 2 versements et remboursements en attente partiront, dans la limite des 24 h.");
    because("trop");
    press("Relancer les sorties");
    expect(within(dialog()).getByRole("alert")).toHaveTextContent("Écrivez une raison de 10 à 300 caractères.");
    expect(posts()).toHaveLength(0);
    because(`  ${WHY}  `);
    reply({ ...OPEN });
    reread(OPEN, page([]));
    press("Relancer les sorties");
    await waitFor(() => expect(screen.getByText("L’argent sort normalement.")).toBeInTheDocument());
    expect(posts()).toEqual([{ method: "POST", url: "/api/v1/admin/money-out/restart", body: { reason: WHY, stopId: stopped().stopId } }]);
    expect(toast.success).toHaveBeenCalledWith("Les sorties d’argent ont repris.");
    expect(screen.getByText("Aucun versement n’attend de décision.")).toBeInTheDocument();
  });

  it("a newer stop: says so, and shows the new cause", async () => {
    const { container } = await show(stopped());
    open("Relancer les sorties");
    because(WHY);
    reply({ error: { code: "STOP_CHANGED", message: "x" } }, 409);
    reread(stopped({ stopCode: "CEILING", stopId: "5f0c2222-2222-4222-8222-222222222222" }), page());
    press("Relancer les sorties");
    await waitFor(() => expect(loose(container.textContent)).toContain("Le plafond de notre compte MMGate est atteint."));
    expect(toast.error).toHaveBeenCalledWith("Une nouvelle alerte est arrivée depuis. Lisez-la avant de relancer.");
  });
});

describe("/admin/money/payouts: the rows", () => {
  it.each<[string, string, string, string]>([
    ["HELD", "ORIGIN_REFUSED", "En attente", "La boutique ne pouvait pas être payée sur ce numéro au moment de l’envoi."],
    ["HELD", "ABOVE_DAILY_LIMIT", "En attente", "L’envoi dépasse la limite de 24 h à lui seul."],
    ["HELD", "IDENTIFICATION", "En attente", "MMGate refuse notre demande."],
    ["HELD", "INVALID_REQUEST", "En attente", "MMGate refuse notre demande."],
    ["HELD", "TRIES_EXHAUSTED", "En attente", "Trop de refus en 24 h."],
    ["HELD", "NOT_SENT", "En attente", "Tout ou partie de la somme n’est pas partie après un doute."],
    ["FAILED", "BAD_NUMBER", "Refusé", "L’opérateur a refusé le +237 6•• •• •• 21. La boutique est prévenue."],
    ["FAILED", "REFUSED", "Refusé", "L’opérateur a refusé. La part non envoyée est revenue dans le solde de la boutique."],
    ["FAILED", "CANCELLED", "Annulé", "Annulé. La part non envoyée est revenue à la boutique."],
  ])("%s %s: the state and the reason in plain words, never the code", async (status, reason, state, sentence) => {
    const { container } = await show(OPEN, page([row({ status, reason, actions: [] })]));
    expect(screen.getByText(state)).toBeInTheDocument();
    expect(loose(container.textContent)).toContain(sentence);
    expect(container.textContent).not.toContain(reason);
  });

  it("an unknown payout says nobody knows, with no button", async () => {
    await show(OPEN, page([row({ status: "UNKNOWN", reason: null, actions: [], parts: [{ amountXaf: 14_000, state: "UNKNOWN", at: "2027-01-01T09:00:00.000Z" }] })]));
    expect(screen.getByText("Sans réponse sûre")).toBeInTheDocument();
    expect(screen.getByText(/Personne ne sait si cet argent est parti\./)).toBeInTheDocument();
    for (const name of ["Relancer", "Annuler", "Le numéro est bon"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(loose(screen.getByRole("list", { name: "Envois à MMGate" }).textContent)).toContain("14 000 F · sans réponse sûre");
  });

  it("a held payout of a shop that cannot be paid now: no « Relancer », and why", async () => {
    const { container } = await show(OPEN, page([row({ actions: ["cancel"], notPayable: true, reason: "TRIES_EXHAUSTED" })]));
    expect(screen.queryByRole("button", { name: "Relancer" })).toBeNull();
    expect(screen.getByRole("button", { name: "Annuler" })).toBeInTheDocument();
    expect(loose(container.textContent)).toContain("« Relancer » n’est pas proposé : la boutique ne peut pas être payée sur ce numéro pour le moment.");
  });

  it.each<[string, string, string]>([
    ["TRIES_EXHAUSTED", "Trop de refus en 24 h. Attendez, ou relancez.", "Trop de refus en 24 h."],
    ["NOT_SENT", "Tout ou partie de la somme n’est pas partie après un doute. Vérifiez chez MMGate, puis relancez.", "Tout ou partie de la somme n’est pas partie après un doute. Vérifiez chez MMGate."],
  ])("%s says to send again only when the button is there", async (reason, offered, notOffered) => {
    const first = await show(OPEN, page([row({ reason, actions: ["resume", "cancel"] })]));
    expect(loose(first.container.textContent)).toContain(offered);
    first.unmount();
    const { container } = await show(OPEN, page([row({ reason, actions: ["cancel"], noRoom: true })]));
    expect(loose(container.textContent)).toContain(notOffered);
    expect(loose(container.textContent)).not.toMatch(/relancez/);
    expect(en.heldReasons.why.TRIES_EXHAUSTED_NO_RESUME).toBe("Too many refusals in 24 hours.");
    expect(en.heldReasons.why.NOT_SENT_NO_RESUME).toBe("All or part of the amount did not leave after a doubt. Check at MMGate.");
  });

  it.each<[string, Record<string, unknown>, RegExp]>([
    ["above the daily limit", { overDailyMax: true }, /« Relancer » n’est pas proposé : ce qui reste à envoyer dépasse à lui seul la limite de 24 h\. Annulez ce versement : l’argent revient à la boutique et repartira en plusieurs versements\./],
    ["no room until a time", { noRoom: true, roomAt: "2027-01-02T09:05:00.000Z" }, /« Relancer » n’est pas proposé : la limite d’envoi en 24 h n’a pas assez de place\. Si rien d’autre ne part d’ici là, elle se libère à partir du .*2 janv.*« Annuler » rend à la boutique ce qui n’est pas parti\./],
    ["no room, whatever the time", { noRoom: true }, /« Relancer » n’est pas proposé : la limite d’envoi en 24 h est prise par les envois en attente\./],
  ])("a held payout %s: no « Relancer », and why", async (_, overrides, sentence) => {
    const { container } = await show(OPEN, page([row({ actions: ["cancel"], ...overrides })]));
    expect(screen.queryByRole("button", { name: "Relancer" })).toBeNull();
    expect(loose(container.textContent)).toMatch(sentence);
  });

  it("a refused payout promises no next one, and says when the shop cannot be paid now", async () => {
    const refused = { status: "FAILED", reason: "REFUSED", actions: [] };
    const first = await show(OPEN, page([row(refused)]));
    expect(loose(first.container.textContent)).not.toMatch(/prochain envoi|ne peut pas être payée/);
    first.unmount();
    const { container } = await show(OPEN, page([row({ ...refused, notPayable: true })]));
    expect(loose(container.textContent)).toContain("La part non envoyée est revenue dans le solde de la boutique, qui ne peut pas être payée pour le moment.");
    expect(loose(container.textContent)).not.toContain("« Relancer »");
    expect(container.textContent).not.toContain("REFUSED");
    expect(en.heldReasons.why.REFUSED).toBe("The operator refused. What had not been sent is back in the shop’s balance.");
    expect(en.heldReasons.why.REFUSED_NOT_PAYABLE).toBe("The operator refused. What had not been sent is back in the shop’s balance, and the shop cannot be paid at the moment.");
    expect(en.heldReasons.why.ORIGIN_REFUSED).toBe("The shop could not be paid to this number when the transfer was due to leave.");
    expect(en.heldReasons.why.NOT_SENT).toBe("All or part of the amount did not leave after a doubt. Check at MMGate, then try again.");
  });

  it("a payout sent again while nothing can leave is said to wait, never sent", async () => {
    await show({ ...OPEN, enabled: false });
    open("Relancer");
    because(WHY);
    reply(row({ status: "QUEUED", reason: null, actions: ["cancel"], waiting: true }));
    reread({ ...OPEN, enabled: false }, page([]));
    press("Relancer");
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Versement relancé : il attend, rien ne part pour le moment."));
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(en.adminPayouts.actions.resume.doneWaiting).toBe("Payout queued again: it waits, nothing leaves for now.");
  });

  it("a queued payout while nothing leaves says it waits, not that it is on its way", async () => {
    await show({ ...OPEN, enabled: false }, page([row({ status: "QUEUED", reason: null, actions: ["cancel"], waiting: true })]));
    expect(screen.getByText("Attend de partir")).toBeInTheDocument();
    expect(screen.queryByText("En route")).toBeNull();
    expect(en.adminPayouts.states.WAITING).toBe("Waiting to leave");
  });

  it("shows the masked number, what was already sent, and sends back only the rest", async () => {
    const { container } = await show(OPEN, page([row({ sentXaf: 9_999 })]));
    expect(loose(container.textContent)).toContain("9 999 F sur 14 000 F déjà envoyés");
    expect(loose(container.textContent)).toContain("+237 6•• •• •• 21");
    open("Relancer");
    expect(loose(dialog().textContent)).toContain("Renvoyer 4 001 F à Page 237, sur le +237 6•• •• •• 21 ?");
    because(WHY);
    reply(row({ status: "QUEUED" }));
    reread(OPEN, page([]));
    press("Relancer");
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Versement relancé."));
    expect(posts()).toEqual([{ method: "POST", url: `/api/v1/admin/payouts/${row().id}/resume`, body: { reason: WHY } }]);
  });

  it("cancels after saying the money can leave again within minutes", async () => {
    await show();
    open("Annuler");
    expect(loose(dialog().textContent)).toContain(
      "14 000 F reviennent à Page 237 et peuvent repartir dès le prochain envoi, peut-être dans les minutes qui suivent. Pour l’empêcher, bloquez d’abord son numéro ou suspendez d’abord la boutique.",
    );
    expect(loose(dialog().textContent)).not.toContain("demain");
    because(WHY);
    reply(row({ status: "FAILED", reason: "CANCELLED" }));
    reread(OPEN, page([]));
    press("Annuler le versement");
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Versement annulé."));
    expect(posts()[0]!.url).toBe(`/api/v1/admin/payouts/${row().id}/cancel`);
  });

  it("confirms a refused number", async () => {
    await show(OPEN, page([row({ status: "FAILED", reason: "BAD_NUMBER", actions: ["clearNumber"] })]));
    open("Le numéro est bon");
    expect(loose(dialog().textContent)).toContain("Page 237 pourra être payée sur le +237 6•• •• •• 21 dès le prochain envoi, peut-être dans les minutes qui suivent.");
    because(WHY);
    reply(row());
    reread(OPEN, page([]));
    press("Le numéro est bon");
    await waitFor(() => expect(posts()[0]?.url).toBe(`/api/v1/admin/payouts/${row().id}/clear-number`));
  });

  it.each<[string, number, string]>([
    ["PAYOUT_NOT_PAYABLE", 409, "Cette boutique ne peut pas être payée sur ce numéro. Annulez le versement, ou réglez la cause d’abord."],
    ["PAYOUT_NOT_HELD", 409, "Ce versement a changé entre-temps : la page se met à jour."],
    ["PAYOUT_ABOVE_DAILY_LIMIT", 409, "Ce qui reste à envoyer dépasse la limite de 24 h : ce versement ne peut pas repartir. Annulez-le : l’argent revient à la boutique et repartira en plusieurs versements."],
    ["PAYOUT_NO_ROOM", 409, "La limite d’envoi en 24 h n’a pas assez de place : relancé maintenant, ce versement arrêterait toutes les sorties d’argent. Réessayez plus tard."],
    ["OWN_SHOP", 409, "C’est votre boutique : un autre administrateur s’en occupe."],
  ])("says a refusal: %s, then reads again", async (code, status, sentence) => {
    await show();
    open("Relancer");
    because(WHY);
    reply({ error: { code, message: "x" } }, status);
    reread(OPEN, page([]));
    press("Relancer");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(sentence));
    await waitFor(() => expect(screen.getByText("Aucun versement n’attend de décision.")).toBeInTheDocument());
  });

  it("no answer: says to check, and reads again; unreadable, the page says it may be old", async () => {
    await show();
    open("Relancer");
    because(WHY);
    replies.push("lost", "lost", "lost");
    press("Relancer");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("ce qui est affiché date peut-être"));
    expect(toast.error).toHaveBeenCalledWith("Aucune réponse : vérifiez la page avant de recommencer.");
  });

  it("« Tous » reads every payout, and older ones page by page", async () => {
    await show();
    reread(OPEN, page([row({ id: "22222222-2222-4222-8222-222222222222", status: "PAID", reason: null, actions: [], shopName: "Librairie du Wouri" })], "next"));
    fireEvent.click(screen.getByRole("radio", { name: "Tous" }));
    await screen.findByText("Librairie du Wouri");
    expect(calls.at(-1)!.url).toBe("/api/v1/admin/payouts?state=all");
    reply(page([row({ id: "33333333-3333-4333-8333-333333333333", status: "PAID", reason: null, actions: [], shopName: "La Plume" })]));
    open("Versements plus anciens");
    await screen.findByText("La Plume");
    expect(calls.at(-1)!.url).toBe("/api/v1/admin/payouts?state=all&cursor=next");
    expect(screen.getByText("Librairie du Wouri")).toBeInTheDocument();
  });

  it("« Tous » unreadable: the page says it may be old, never that there is no payout", async () => {
    await show();
    replies.push("lost", "lost");
    fireEvent.click(screen.getByRole("radio", { name: "Tous" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("ce qui est affiché date peut-être"));
    expect(screen.queryByText("Aucun versement pour le moment.")).toBeNull();
    expect(refresh).toHaveBeenCalled();
  });

  it("at 390 px the dialog is a bottom drawer", async () => {
    setViewport(390);
    await show();
    open("Annuler");
    expect(dialog()).toHaveAttribute("data-overlay-mode", "alert-drawer");
  });

  it("refused by the gate: nothing of the page", async () => {
    server.status = 404;
    expect(await PayoutsPage()).toBeNull();
  });
});

describe("« À traiter » and the tab (story 08-19)", () => {
  it("says money is stopped and how many payouts wait; nothing when it cannot be read", async () => {
    server.status = 200;
    server.money = stopped();
    server.list = page([row(), row({ id: "2" })]);
    expect(await getDeskPayoutNews(client as never)).toEqual({ stopped: true, waiting: 2 });
    server.status = 500;
    expect(await getDeskPayoutNews(client as never)).toEqual({ stopped: false, waiting: 0 });
    const broken = { GET: async () => Promise.reject(new Error("network")) };
    expect(await getDeskPayoutNews(broken as never)).toEqual({ stopped: false, waiting: 0 });
  });

  it.each([
    ["fr", fr, "Les sorties d’argent sont arrêtées", "1 versement attend votre décision", "2 versements attendent votre décision"],
    ["en", en, "Money going out is stopped", "1 payout is waiting for your decision", "2 payouts are waiting for your decision"],
  ] as const)("its sentences in %s", (locale, messages, stoppedSentence, one, two) => {
    const t = createTranslator({ locale, messages: messages as typeof fr, namespace: "adminDesk.brief" });
    expect([t("moneyOutStopped"), t("heldPayouts", { count: 1 }), t("heldPayouts", { count: 2 })]).toEqual([stoppedSentence, one, two]);
  });

  it("the payouts page is under « Argent »", () => {
    const items = adminNavItems((key) => key, 0);
    for (const path of ["/admin/money/payouts", "/fr/admin/money/payouts", "/admin/money/entries"]) expect(currentAdminTab(items, path, null)).toBe("money");
  });

  it.each([
    ["fr", fr],
    ["en", en],
  ] as const)("no sentence of a decision names tomorrow or 10:00 (%s)", (_, messages) => {
    const { cancel, clearNumber } = messages.adminPayouts.actions;
    for (const text of [cancel.description, clearNumber.description, clearNumber.done]) expect(text).not.toMatch(/demain|tomorrow|10 h|10:00/);
  });

  it("every cause and reason the API writes has its sentence in both languages", () => {
    const source = readText(join(import.meta.dirname, "..", "..", "api"), "src/payments/disbursements/disbursement-rule.ts");
    const union = (name: string) => [...new RegExp(`\\btype ${name} = ([^;]+);`).exec(source)![1]!.matchAll(/'([A-Z_]+)'/g)].map((found) => found[1]!);
    const reasons = [...union("HeldReason"), ...union("FailedReason"), "UNKNOWN"];
    for (const messages of [fr, en]) {
      expect(reasons.filter((reason) => !(reason in messages.heldReasons.why))).toEqual([]);
      // Any cause without its own line reads « other » (plan): those that have one are the API’s.
      for (const cause of ["CEILING", "BALANCE", "DAILY_LIMIT", "AUTH", "IDENTIFICATION", "MISMATCH"]) expect(union("GateStopCode")).toContain(cause);
      // `RESTORE` is written by hand, in the restore's step 3 (docs/ops/backups.md): it has its own line too.
      expect(readText(join(import.meta.dirname, "..", "..", ".."), "docs/ops/backups.md")).toContain(`"stopCode" = 'RESTORE'`);
      expect(Object.keys(messages.adminPayouts.band.causes).sort()).toEqual(["AUTH", "BALANCE", "CEILING", "DAILY_LIMIT", "IDENTIFICATION", "MISMATCH", "RESTORE", "other"]);
    }
  });
});

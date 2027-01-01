import type { OwnerPayoutNumber } from "@binah/openapi-client";
import { setViewport } from "@binah/ui/test/viewport";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Desk } from "@/components/admin/desk";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
const url = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, replace: vi.fn() }),
  useSearchParams: () => url.params,
  usePathname: () => "/admin",
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const ITEM: OwnerPayoutNumber = {
  id: "n-1",
  storeName: "Librairie Le Baobab",
  ownerName: "Brice Mballa",
  holderName: "MBARGA PAUL",
  approvedName: "Brice Mballa",
  nameChanged: false,
  reason: "NAME_MISMATCH",
  operator: "ORANGE",
  phone: "+237699000021",
  change: true,
  currentPhoneMasked: "+237 6•• •• •• 08",
  askedAt: "2026-12-30T10:00:00.000Z",
};

describe("« Versements » of the guichet (story 08-05)", () => {
  const sent: Array<{ url: string; body: unknown }> = [];
  let answer: () => Response;

  beforeEach(() => {
    setViewport(1440);
    url.params = new URLSearchParams();
    sent.length = 0;
    refresh.mockReset();
    for (const fn of Object.values(toast)) fn.mockReset();
    answer = () => Response.json({ status: "SCHEDULED" });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      sent.push({ url: input as string, body: JSON.parse(init!.body as string) });
      return answer();
    });
  });
  afterEach(() => vi.restoreAllMocks());

  const show = (payouts: OwnerPayoutNumber[] = [ITEM]) =>
    renderWithIntl(<Desk shops={[]} callbacks={[]} payouts={payouts} now="2026-12-31T10:00:00.000Z" cityNames={{}} />);
  const reason = "Appel passé au titulaire du compte";

  it("the row: shop, account name beside the holder's, why it waits, the whole number to call and the one replaced", () => {
    show();
    expect(screen.getByRole("radio", { name: "Versements · 1" })).toBeInTheDocument();
    const row = screen.getByRole("listitem");
    for (const text of ["Librairie Le Baobab", "Compte : Brice Mballa", "Titulaire lu chez l’opérateur : MBARGA PAUL", "Nom à la validation de la boutique : Brice Mballa", "Le titulaire diffère du nom à la validation", "Remplacerait +237 6•• •• •• 08"])
      expect(row).toHaveTextContent(text);
    expect(within(row).getByRole("link", { name: /^Appeler le/ })).toHaveAttribute("href", "tel:+237699000021");
  });

  it("no chip while no number waits", () => {
    show([]);
    expect(screen.queryByRole("radio", { name: /^Versements/ })).not.toBeInTheDocument();
  });

  it("a decision needs its reason: a short one sends nothing", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Confirmer le numéro de Librairie Le Baobab" }));
    const ask = await screen.findByRole("alertdialog");
    expect(ask).toHaveTextContent("Ce numéro sera payé dans 72 h");
    fireEvent.change(within(ask).getByRole("textbox"), { target: { value: "ok" } });
    fireEvent.click(within(ask).getByRole("button", { name: "Confirmer" }));
    expect(within(ask).getByRole("alert")).toHaveTextContent("10 caractères au moins");
    expect(sent).toEqual([]);
  });

  it.each([
    ["Confirmer le numéro de Librairie Le Baobab", "Confirmer", true, "Numéro de Librairie Le Baobab confirmé."],
    ["Refuser le numéro de Librairie Le Baobab", "Refuser", false, "Numéro de Librairie Le Baobab refusé."],
  ])("« %s » sends the decision and its reason, then the queue is read again", async (opener, button, confirm, done) => {
    show();
    fireEvent.click(screen.getByRole("button", { name: opener }));
    const ask = await screen.findByRole("alertdialog");
    fireEvent.change(within(ask).getByRole("textbox"), { target: { value: `  ${reason} ` } });
    fireEvent.click(within(ask).getByRole("button", { name: button }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(done));
    expect(sent).toEqual([{ url: "/api/v1/admin/payout-numbers/n-1/decision", body: { confirm, reason } }]);
    expect(refresh).toHaveBeenCalled();
  });

  it("a change: the admin is told the old number's warning does not reach one that replied « STOP »", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Confirmer le numéro de Librairie Le Baobab" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("sauf s’il a répondu « STOP » : en cas de doute, appelez la boutique");
  });

  it("an account renamed since the approval: both names, and said", () => {
    show([{ ...ITEM, ownerName: "Paul Mbarga", nameChanged: true, reason: "SHOP_REJECTED" }]);
    const row = screen.getByRole("listitem");
    for (const text of ["Compte : Paul Mbarga", "Nom à la validation de la boutique : Brice Mballa", "Le nom du compte a changé depuis la validation"]) expect(row).toHaveTextContent(text);
  });

  it("no name recorded at approval: said as such; a change with no number still paid names none", async () => {
    show([{ ...ITEM, approvedName: null, reason: "NAME_UNRECORDED", currentPhoneMasked: null }]);
    const row = screen.getByRole("listitem");
    expect(row).toHaveTextContent("Aucun nom de référence pour le titulaire");
    expect(row).not.toHaveTextContent("Le titulaire diffère");
    expect(row).toHaveTextContent("Payé 72 h après la confirmation : aucun numéro n’est payé aujourd’hui");
    fireEvent.click(screen.getByRole("button", { name: "Confirmer le numéro de Librairie Le Baobab" }));
    const ask = await screen.findByRole("alertdialog");
    expect(ask).toHaveTextContent("Ce numéro sera payé dans 72 h.");
    expect(ask).not.toHaveTextContent("L’ancien est prévenu");
  });

  it("an admin's own shop: said, nothing decided", async () => {
    answer = () => Response.json({ error: { code: "OWN_SHOP" } }, { status: 403 });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Confirmer le numéro de Librairie Le Baobab" }));
    const ask = await screen.findByRole("alertdialog");
    fireEvent.change(within(ask).getByRole("textbox"), { target: { value: reason } });
    fireEvent.click(within(ask).getByRole("button", { name: "Confirmer" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("C’est votre boutique : un autre administrateur doit décider."));
    expect(toast.success).not.toHaveBeenCalled();
  });
});

import type { PayoutNumberView } from "@binah/openapi-client";
import { setViewport } from "@binah/ui/test/viewport";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PayoutSettings } from "@/components/seller/settings/payout-settings";
import enMessages from "../messages/en.json";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

const toastSuccess = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (...args: unknown[]) => toastSuccess(...args), error: vi.fn() } }));

const NONE: PayoutNumberView = { active: null, pending: null, refused: null, blockedNumbers: [], notice: null, canEdit: true, holderCheckOpen: true };
const PASSWORD = { hasPassword: true, providers: [] };
const SOCIAL = { hasPassword: false, providers: ["google" as const] };
const ACTIVE = { operator: "ORANGE", phoneMasked: "+237 6•• •• •• 21", holderName: "BRICE MBALLA", checkedAt: "2026-03-03T10:00:00.000Z" } as const;
const pending = (step: string, more: object = {}) => ({ id: "n-1", step, operator: "MTN", phoneMasked: "+237 6•• •• •• 08", holderName: null, activeFrom: null, ...more });
const view = (more: object): PayoutNumberView => ({ ...NONE, ...more }) as PayoutNumberView;

describe("« Réglages » › Versements (story 08-05)", () => {
  const sent: Array<{ url: string; method?: string; body: unknown }> = [];
  let answers: Array<() => Response>;

  beforeEach(() => {
    setViewport(1440);
    sent.length = 0;
    answers = [];
    toastSuccess.mockReset();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      sent.push({ url: input as string, method: init?.method, body: init?.body ? JSON.parse(init.body as string) : undefined });
      return answers.shift()!();
    });
  });
  afterEach(() => vi.restoreAllMocks());

  const reply = (body: unknown, status = 200) => answers.push(() => Response.json(body, { status }));
  const refusal = (code: string, status: number, details?: object) => reply({ error: { code, details, message: "x", requestId: "r-1" } }, status);
  const show = (payout: PayoutNumberView = NONE, proof: { hasPassword: boolean; providers: ("google" | "facebook")[] } = PASSWORD) => renderWithIntl(<PayoutSettings payout={payout} proof={proof} />);
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

  it("the first number: the number, then the code, the holder's question, and saved", async () => {
    show();
    expect(screen.getByRole("heading", { level: 2, name: "Où recevoir votre argent" })).toBeInTheDocument();
    const send = screen.getByRole("button", { name: "Recevoir le code sur WhatsApp" });
    expect(send).toBeDisabled();
    type("Numéro Mobile Money (MTN ou Orange)", "677 00 00 08");
    // The password too (review round 1): no code without it.
    expect(send).toBeDisabled();
    type("Mot de passe actuel", "lecture8");
    reply(view({ pending: pending("CODE") }));
    fireEvent.click(send);
    expect(await screen.findByText("Saisissez le code envoyé sur WhatsApp au +237 6•• •• •• 08.")).toBeInTheDocument();
    expect(sent[0]).toEqual({ url: "/api/v1/seller/payout-number", method: "POST", body: { phone: "677 00 00 08", current: "lecture8" } });
    expect(document.body.textContent).not.toContain("677 00 00 08");

    reply(view({ pending: pending("CONFIRM", { holderName: "NGONO MARIE" }) }));
    fireEvent.change(screen.getByLabelText("Code à 6 chiffres"), { target: { value: "123456" } });
    expect(await screen.findByText("Titulaire : NGONO MARIE — c’est bien vous ?")).toBeInTheDocument();
    expect(sent[1]).toEqual({ url: "/api/v1/seller/payout-number/n-1/verification", method: "POST", body: { code: "123456" } });

    reply(view({ active: { ...ACTIVE, holderName: "NGONO MARIE" } }));
    click("Oui, c’est mon compte");
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Numéro de versement enregistré."));
    expect(sent[2]).toEqual({ url: "/api/v1/seller/payout-number/n-1/answer", method: "POST", body: { confirm: true } });
    expect(screen.getByRole("button", { name: "Changer" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Numéro Mobile Money (MTN ou Orange)")).not.toBeInTheDocument();
  });

  it("the active number: operator, masked number, holder and the day it was checked", () => {
    show(view({ active: ACTIVE }));
    expect(screen.getByText("+237 6•• •• •• 21")).toBeInTheDocument();
    expect(screen.getByText("BRICE MBALLA")).toBeInTheDocument();
    expect(screen.getByText("Nom vérifié auprès de l’opérateur le 3 mars 2026")).toBeInTheDocument();
  });

  it("« Changer » asks first; « Garder ce numéro » leaves everything as it was", async () => {
    show(view({ active: ACTIVE }));
    click("Changer");
    const ask = await screen.findByRole("alertdialog");
    expect(ask).toHaveTextContent("72 h");
    // The old number's warning is not promised to one that replied « STOP » (review round 1, P3-6).
    expect(ask).toHaveTextContent("sauf s’il a répondu « STOP »");
    fireEvent.click(within(ask).getByRole("button", { name: "Saisir un nouveau numéro" }));
    expect(await screen.findByLabelText("Numéro Mobile Money (MTN ou Orange)")).toBeInTheDocument();
    click("Garder ce numéro");
    expect(screen.queryByLabelText("Numéro Mobile Money (MTN ou Orange)")).not.toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it("a scheduled change says its date and that the old number is paid; cancelling is confirmed first", async () => {
    show(view({ active: ACTIVE, pending: pending("SCHEDULED", { activeFrom: "2027-01-03T09:30:00.000Z" }) }));
    expect(screen.getByText(/^Nouveau numéro actif le 3 janv\. 2027, 10:30$/)).toBeInTheDocument();
    expect(screen.getByText(/vos versements vont toujours à l’ancien numéro/)).toBeInTheDocument();
    click("Annuler le changement");
    const ask = await screen.findByRole("alertdialog");
    expect(sent).toEqual([]);
    reply(view({ active: ACTIVE }));
    fireEvent.click(within(ask).getByRole("button", { name: "Annuler le changement" }));
    await waitFor(() => expect(sent[0]).toEqual({ url: "/api/v1/seller/payout-number/n-1/cancel", method: "POST", body: undefined }));
    await waitFor(() => expect(screen.queryByText(/^Nouveau numéro actif/)).not.toBeInTheDocument());
  });

  it("waiting on the operator or on Binah Shelf: said as such, never as checked", () => {
    const { unmount } = show(view({ active: ACTIVE, pending: pending("HOLDER_CHECK") }));
    expect(screen.getByText("Vérification du titulaire en cours")).toBeInTheDocument();
    expect(screen.getByText("En attendant, vos versements vont toujours au +237 6•• •• •• 21.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Changer" })).not.toBeInTheDocument();
    unmount();
    show(view({ pending: pending("REVIEW") }));
    expect(screen.getByText("Binah Shelf vérifie ce numéro")).toBeInTheDocument();
    expect(screen.queryByText(/Nom vérifié/)).not.toBeInTheDocument();
  });

  it("a refused number says the admin's reason and offers the form again", () => {
    show(view({ refused: { phoneMasked: "+237 6•• •• •• 08", reason: "Titulaire inconnu de la boutique" } }));
    expect(screen.getByText("Le numéro +237 6•• •• •• 08 a été refusé : Titulaire inconnu de la boutique")).toBeInTheDocument();
    expect(screen.getByLabelText("Numéro Mobile Money (MTN ou Orange)")).toBeInTheDocument();
  });

  it("a wrong code is said with the tries left; a state that moved is read again", async () => {
    show(view({ pending: pending("CODE") }));
    refusal("CODE_INVALID", 400, { attemptsLeft: 4 });
    fireEvent.change(screen.getByLabelText("Code à 6 chiffres"), { target: { value: "000000" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Encore 4 essais.");

    refusal("PAYOUT_NUMBER_STALE", 409);
    reply(view({ active: ACTIVE }));
    click("Renvoyer le code");
    expect(await screen.findByRole("button", { name: "Changer" })).toBeInTheDocument();
    expect(sent.at(-1)).toMatchObject({ url: "/api/v1/seller/payout-number", method: "GET" });
  });
  it("a wrong password is said as such, not as a wrong email; the number stays typed", async () => {
    show();
    type("Numéro Mobile Money (MTN ou Orange)", "677 00 00 08");
    type("Mot de passe actuel", "pas-le-bon");
    refusal("INVALID_CREDENTIALS", 400);
    click("Recevoir le code sur WhatsApp");
    expect(await screen.findByRole("alert")).toHaveTextContent("Mot de passe actuel incorrect.");
    expect(screen.getByLabelText("Numéro Mobile Money (MTN ou Orange)")).toHaveValue("677 00 00 08");
  });

  it("an account without a password: no field, and a new sign-in is offered when the API asks for it", async () => {
    show(NONE, SOCIAL);
    expect(screen.queryByLabelText("Mot de passe actuel")).not.toBeInTheDocument();
    expect(screen.getByText("Pour saisir un numéro, il faut vous être connecté avec Google depuis moins de 10 minutes.")).toBeInTheDocument();
    type("Numéro Mobile Money (MTN ou Orange)", "677 00 00 08");
    refusal("REAUTH_REQUIRED", 403);
    click("Recevoir le code sur WhatsApp");
    expect(await screen.findByRole("link", { name: "Me reconnecter avec Google" })).toHaveAttribute("href", "/api/v1/auth/social/google?next=%2Fseller%2Fsettings%3Ftab%3Dpayout");
    expect(sent[0]!.body).toEqual({ phone: "677 00 00 08" });
  });

  it("a shop that may not write only drops what waits: no change, no code, no form", () => {
    const { unmount } = show(view({ canEdit: false, active: ACTIVE, pending: pending("SCHEDULED", { activeFrom: "2027-01-03T09:30:00.000Z" }) }));
    expect(screen.getByText(/vous pouvez seulement annuler un numéro en attente/)).toBeInTheDocument();
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Annuler le changement"]);
    unmount();
    show(view({ canEdit: false, active: ACTIVE, pending: pending("CODE") }));
    expect(screen.queryByLabelText("Code à 6 chiffres")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Abandonner ce numéro"]);
  });

  it.each([
    ["fr", messages, /toujours|continueront|payé à partir|reste payé/, /rien (ne lui est|n’est) versé/i],
    ["en", enMessages, /still go|keep going|is paid from|still paid/, /nothing is paid/i],
  ] as const)("a shop not approved is never told payouts go to a number (review 4, P3-1), %s", async (locale, words, goes, nothing) => {
    const notice = { change: true, phoneMasked: "+237 6•• •• •• 08", confirmedAt: "2026-12-30T09:00:00.000Z", activeFrom: "2027-01-03T09:30:00.000Z", blockedAt: null };
    const showIn = (payout: PayoutNumberView) =>
      render(
        <NextIntlClientProvider locale={locale} messages={words}>
          <PayoutSettings payout={payout} proof={PASSWORD} />
        </NextIntlClientProvider>,
      );
    for (const step of ["SCHEDULED", "REVIEW", "HOLDER_CHECK", "CODE", "CONFIRM"]) {
      const { container, unmount } = showIn(view({ canEdit: false, active: ACTIVE, notice, pending: pending(step, step === "SCHEDULED" ? { activeFrom: notice.activeFrom } : {}) }));
      expect(container.textContent).toMatch(nothing);
      expect(container.textContent).not.toMatch(goes);
      unmount();
    }
    // The cancel's question, with a number that was paid and without one.
    for (const active of [ACTIVE, null]) {
      const { unmount } = showIn(view({ canEdit: false, active, pending: pending("SCHEDULED", { activeFrom: notice.activeFrom }) }));
      fireEvent.click(screen.getByRole("button", { name: words.sellerSettings.payout.scheduled.cancel }));
      const ask = await screen.findByRole("alertdialog");
      expect(ask.textContent).toMatch(nothing);
      expect(ask.textContent).not.toMatch(goes);
      unmount();
    }
  });

  it("while no operator can be asked, the page promises no retry", () => {
    show(view({ holderCheckOpen: false, pending: pending("HOLDER_CHECK") }));
    expect(screen.getByText(/ne peut pas encore vérifier le titulaire/)).toBeInTheDocument();
    expect(screen.queryByText(/chaque heure/)).not.toBeInTheDocument();
  });

  it("a number approved lately is said, with the way to say it was not you", () => {
    show(view({ active: ACTIVE, notice: { change: false, phoneMasked: ACTIVE.phoneMasked, confirmedAt: "2026-12-30T09:00:00.000Z", activeFrom: "2026-12-30T09:00:00.000Z", blockedAt: null } }));
    expect(screen.getByText(/^Le numéro de versement \+237 6•• •• •• 21 a été enregistré le 30 déc\. 2026\.$/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Contactez-nous" })).toHaveAttribute("href", expect.stringContaining("/help#contact"));
  });

  const BLOCKED = { change: false, phoneMasked: ACTIVE.phoneMasked, confirmedAt: "2026-12-20T09:00:00.000Z", activeFrom: "2026-12-20T09:00:00.000Z", blockedAt: "2026-12-30T09:00:00.000Z" };

  it("a blocked number: said with the reason, once, and the form is offered again", () => {
    show(view({ refused: { phoneMasked: ACTIVE.phoneMasked, reason: "La boutique a appelé", blocked: true }, blockedNumbers: [{ phoneMasked: ACTIVE.phoneMasked, reason: "La boutique a appelé", decidedAt: BLOCKED.blockedAt }], notice: BLOCKED }));
    expect(screen.getByText("Binah Shelf a bloqué le numéro +237 6•• •• •• 21 : rien n’y sera versé pour cette boutique. Raison : La boutique a appelé")).toBeInTheDocument();
    expect(screen.queryByText(/a été bloqué le/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Numéro Mobile Money (MTN ou Orange)")).toBeInTheDocument();
  });

  it("a block said by the notice while another number is on its way; no old number is promised", async () => {
    show(view({ notice: BLOCKED, pending: pending("SCHEDULED", { activeFrom: "2027-01-03T09:30:00.000Z" }) }));
    expect(screen.getByText("Le numéro de versement +237 6•• •• •• 21 a été bloqué le 30 déc. 2026 : rien n’y sera versé pour cette boutique.")).toBeInTheDocument();
    expect(screen.getByText("Une question ?")).toBeInTheDocument();
    expect(screen.queryByText(/ancien numéro/)).not.toBeInTheDocument();
    expect(screen.getByText("MTN MoMo · +237 6•• •• •• 08. D’ici là, aucun numéro n’est payé.")).toBeInTheDocument();
    click("Annuler le changement");
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Aucun numéro ne sera payé tant que vous n’en aurez pas saisi un autre.");
  });

  it("the paid number blocked while a change waits: its reason is read next to it, under the number on its way (review 3)", () => {
    show(view({ pending: pending("SCHEDULED", { activeFrom: "2027-01-03T09:30:00.000Z" }), blockedNumbers: [{ phoneMasked: ACTIVE.phoneMasked, reason: "La boutique a appelé", decidedAt: BLOCKED.blockedAt }], notice: BLOCKED }));
    expect(screen.getByText("Binah Shelf a bloqué le numéro +237 6•• •• •• 21 : rien n’y sera versé pour cette boutique. Raison : La boutique a appelé")).toBeInTheDocument();
    expect(screen.getByText(/^Nouveau numéro actif le/)).toBeInTheDocument();
    // Said once, with its reason.
    expect(screen.queryByText(/a été bloqué le/)).not.toBeInTheDocument();
  });

  it("both numbers blocked: each reason next to its masked number, the form offered again (review 3)", () => {
    const second = { phoneMasked: "+237 6•• •• •• 08", reason: "Raison du second blocage", decidedAt: "2026-12-30T10:00:00.000Z" };
    show(view({ refused: { ...second, blocked: true }, blockedNumbers: [second, { phoneMasked: ACTIVE.phoneMasked, reason: "La boutique a appelé", decidedAt: BLOCKED.blockedAt }], notice: { ...BLOCKED, phoneMasked: second.phoneMasked, blockedAt: second.decidedAt } }));
    const lines = screen.getAllByText(/^Binah Shelf a bloqué le numéro/).map((line) => line.textContent!.replaceAll("\u00a0", " "));
    expect(lines).toEqual([
      "Binah Shelf a bloqué le numéro +237 6•• •• •• 08 : rien n’y sera versé pour cette boutique. Raison : Raison du second blocage",
      "Binah Shelf a bloqué le numéro +237 6•• •• •• 21 : rien n’y sera versé pour cette boutique. Raison : La boutique a appelé",
    ]);
    expect(screen.getByLabelText("Numéro Mobile Money (MTN ou Orange)")).toBeInTheDocument();
  });

  it("a block is for this shop, in both languages (review 3, P3-3)", () => {
    for (const [words, scope] of [[messages, "pour cette boutique"], [enMessages, "for this shop"]] as const) {
      expect(words.sellerSettings.payout.blocked).toContain(scope);
      expect(words.sellerSettings.payout.notice.blocked).toContain(scope);
      expect(words.adminDesk.shops.payout.description).toContain(scope);
    }
  });

  it("a « Oui » too late: said, and the page is read again", async () => {
    show(view({ pending: pending("CONFIRM", { holderName: "NGONO MARIE" }) }));
    refusal("PAYOUT_NUMBER_EXPIRED", 409);
    reply(view({}));
    click("Oui, c’est mon compte");
    expect(await screen.findByRole("alert")).toHaveTextContent("Cette vérification a expiré");
    expect(await screen.findByLabelText("Numéro Mobile Money (MTN ou Orange)")).toBeInTheDocument();
  });

  it("French keeps the question mark and a masked number on one line", () => {
    show(view({ active: ACTIVE, pending: pending("CONFIRM", { holderName: "NGONO MARIE" }) }));
    expect(screen.getByText(/c’est bien vous/).textContent).toContain("c’est bien vous\u00a0?");
    expect(screen.getByText(/toujours au/).textContent).toContain("+237\u00a06••\u00a0••\u00a0••\u00a021");
  });
});

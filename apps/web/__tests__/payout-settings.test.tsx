import type { PayoutNumberView } from "@binah/openapi-client";
import { setViewport } from "@binah/ui/test/viewport";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PayoutSettings } from "@/components/seller/settings/payout-settings";
import { renderWithIntl } from "./intl";

const toastSuccess = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (...args: unknown[]) => toastSuccess(...args), error: vi.fn() } }));

const NONE: PayoutNumberView = { active: null, pending: null, refused: null };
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
  const show = (payout: PayoutNumberView = NONE) => renderWithIntl(<PayoutSettings payout={payout} />);
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

  it("the first number: the number, then the code, the holder's question, and saved", async () => {
    show();
    expect(screen.getByRole("heading", { level: 2, name: "Où recevoir votre argent" })).toBeInTheDocument();
    const send = screen.getByRole("button", { name: "Recevoir le code sur WhatsApp" });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Numéro Mobile Money (MTN ou Orange)"), { target: { value: "677 00 00 08" } });
    reply(view({ pending: pending("CODE") }));
    fireEvent.click(send);
    expect(await screen.findByText("Saisissez le code envoyé sur WhatsApp au +237 6•• •• •• 08.")).toBeInTheDocument();
    expect(sent[0]).toEqual({ url: "/api/v1/seller/payout-number", method: "POST", body: { phone: "677 00 00 08" } });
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
});

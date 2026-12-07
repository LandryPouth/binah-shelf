import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { PhoneCodeStep } = await import("@/components/onboarding/phone-code-step");
const { checkCode, deliveryOfCurrentCode, requestCode, requestCallback } = await import("@/lib/phone-verification");

/** `delayMs`: the answer comes that late (a slow network). */
type Reply = { status: number; body?: unknown; delayMs?: number };
/** The API's answers, by path; each call is recorded with its body. */
let replies: Record<string, Reply[]> = {};
/** Each call: its path with the query, its body; `signal` kept aside (an aborted call is visible). */
const calls: { path: string; body: unknown }[] = [];
const signals: (AbortSignal | undefined)[] = [];
let sends = 0;
const MASKED = "+237 6•• •• •• 21";
const sent = (resendInMs = 42_000): Reply => ({
  status: 201,
  body: {
    id: `send-${++sends}`,
    phoneMasked: MASKED,
    expiresAt: new Date(Date.now() + 600_000).toISOString(),
    resendAfter: new Date(Date.now() + resendInMs).toISOString(),
  },
});
const refused = (status: number, code: string, details?: unknown): Reply => ({ status, body: { error: { code, message: "…", details } } });

beforeEach(() => {
  replies = {};
  calls.length = 0;
  signals.length = 0;
  sends = 0;
  refresh.mockReset();
  for (const fn of Object.values(toast)) fn.mockReset();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const path = input as string;
    calls.push({ path, body: init?.body ? JSON.parse(init.body as string) : undefined });
    signals.push(init?.signal ?? undefined);
    const reply = replies[path.split("?")[0]!]?.shift() ?? { status: 500 };
    if (reply.delayMs) await new Promise((resolve) => setTimeout(resolve, reply.delayMs));
    return reply.body === undefined ? new Response(null, { status: reply.status }) : Response.json(reply.body, { status: reply.status });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

function renderStep(props: Partial<Parameters<typeof PhoneCodeStep>[0]> = {}) {
  const onVerified = vi.fn();
  renderWithIntl(<PhoneCodeStep onVerified={onVerified} {...props} />);
  return onVerified;
}

/** Types the number and asks the code. */
async function askCode(number = "6 99 12 40 21") {
  fireEvent.change(screen.getByLabelText("Numéro (+237)"), { target: { value: number } });
  fireEvent.click(screen.getByRole("button", { name: "Recevoir le code sur WhatsApp" }));
}

const codeField = () => screen.getByLabelText("Code à 6 chiffres");

describe("the WhatsApp code step (boards Code-whatsapp*)", () => {
  it("the number, then « Le code est sur WhatsApp. » with the masked number and six boxes", async () => {
    replies["/api/v1/phone-verifications"] = [sent()];
    renderStep();
    await askCode();
    expect(await screen.findByRole("heading", { name: "Le code est sur WhatsApp." })).toBeInTheDocument();
    // The API gets the E.164 number; the page shows only the mask it answered.
    expect(calls[0]).toEqual({ path: "/api/v1/phone-verifications", body: { phone: "+237699124021" } });
    expect(screen.getByText(MASKED)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pas le bon numéro ?" })).toBeInTheDocument();
    expect(screen.getByText("Ouvrez WhatsApp sur votre téléphone")).toBeInTheDocument();
    expect(screen.getByText("Valide 10 minutes. On vérifie dès le 6ᵉ chiffre.")).toBeInTheDocument();
    // One field for the code: numeric keyboard, the phone's one-time-code autofill, focused.
    const field = codeField();
    expect(field).toHaveAttribute("inputmode", "numeric");
    expect(field).toHaveAttribute("autocomplete", "one-time-code");
    await waitFor(() => expect(field).toHaveFocus());
  });

  it("a foreign or short number is refused before any request", async () => {
    renderStep();
    await askCode("+33 6 12 34 56 78");
    expect(await screen.findByRole("alert")).toHaveTextContent("Entrez un numéro camerounais : 9 chiffres commençant par 6 ou 2.");
    expect(calls).toHaveLength(0);
  });

  it("checks at the 6th digit, a paste included; the right code verifies the number", async () => {
    replies["/api/v1/phone-verifications"] = [sent()];
    replies["/api/v1/phone-verifications/check"] = [{ status: 200, body: { phoneMasked: MASKED, verifiedAt: "2026-12-01T12:00:00Z" } }];
    const onVerified = renderStep();
    await askCode();
    fireEvent.change(await screen.findByLabelText("Code à 6 chiffres"), { target: { value: "47 19" } });
    expect(calls.filter((c) => c.path.endsWith("/check"))).toHaveLength(0);
    // A paste from WhatsApp (« 471 905 »): only the digits, checked at once.
    fireEvent.change(codeField(), { target: { value: "471 905" } });
    expect(await screen.findByText("Votre numéro est vérifié.")).toBeInTheDocument();
    expect(calls.at(-1)).toEqual({ path: "/api/v1/phone-verifications/check", body: { code: "471905" } });
    expect(onVerified).toHaveBeenLastCalledWith("+237699124021");
    // Changing the number afterwards un-verifies it.
    fireEvent.click(screen.getByRole("button", { name: "Changer de numéro" }));
    expect(onVerified).toHaveBeenLastCalledWith(null);
    expect(screen.getByLabelText("Numéro (+237)")).toHaveFocus();
  });

  it("a wrong code: « Encore N essais. », the boxes empty at the next digit; Entrée never resends the refused code", async () => {
    replies["/api/v1/phone-verifications"] = [sent()];
    replies["/api/v1/phone-verifications/check"] = [refused(422, "CODE_INVALID", { attemptsLeft: 2 }), refused(422, "CODE_INVALID", { attemptsLeft: 1 })];
    renderStep();
    await askCode();
    fireEvent.change(await screen.findByLabelText("Code à 6 chiffres"), { target: { value: "471903" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Ce code ne correspond pas. Encore 2 essais.");
    expect(screen.getByText("Code faux")).toBeInTheDocument();
    // The board's line under the boxes (review 1).
    expect(screen.getByText("Les cases se vident au prochain chiffre tapé.")).toBeInTheDocument();
    expect(codeField()).toHaveAttribute("aria-invalid", "true");
    // Entrée on the refused code sends nothing (review 1).
    fireEvent.keyDown(codeField(), { key: "Enter" });
    // The next digit typed empties the boxes and starts a new code.
    fireEvent.change(codeField(), { target: { value: "4719035" } });
    expect(codeField()).toHaveValue("5");
    expect(codeField()).not.toHaveAttribute("aria-invalid");
    fireEvent.change(codeField(), { target: { value: "512345" } });
    expect(await screen.findByText("Ce code ne correspond pas. Encore 1 essai.")).toBeInTheDocument();
    fireEvent.keyDown(codeField(), { key: "Enter" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(calls.filter((c) => c.path.endsWith("/check")).map((c) => c.body)).toEqual([{ code: "471903" }, { code: "512345" }]);
  });

  it("after a refused code, a pasted new code replaces it whole and is checked (review P2-3)", async () => {
    replies["/api/v1/phone-verifications"] = [sent()];
    replies["/api/v1/phone-verifications/check"] = [refused(422, "CODE_INVALID", { attemptsLeft: 2 }), refused(422, "CODE_INVALID", { attemptsLeft: 1 })];
    renderStep();
    await askCode();
    fireEvent.change(await screen.findByLabelText("Code à 6 chiffres"), { target: { value: "471903" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Ce code ne correspond pas. Encore 2 essais.");
    // The caret sits after the sixth digit; a real paste (clipboard data) of « 512 345 ».
    const field = codeField() as HTMLInputElement;
    field.setSelectionRange(6, 6);
    fireEvent.paste(field, { clipboardData: { getData: () => "512 345" } });
    expect(await screen.findByText("Ce code ne correspond pas. Encore 1 essai.")).toBeInTheDocument();
    expect(calls.filter((c) => c.path.endsWith("/check")).map((c) => c.body)).toEqual([{ code: "471903" }, { code: "512345" }]);
  });

  it("a full code pasted over a half-typed one replaces it (review P2-3)", async () => {
    replies["/api/v1/phone-verifications"] = [sent()];
    replies["/api/v1/phone-verifications/check"] = [refused(422, "CODE_INVALID", { attemptsLeft: 2 })];
    renderStep();
    await askCode();
    fireEvent.change(await screen.findByLabelText("Code à 6 chiffres"), { target: { value: "47" } });
    const field = codeField() as HTMLInputElement;
    field.setSelectionRange(2, 2);
    fireEvent.paste(field, { clipboardData: { getData: () => "512345" } });
    await waitFor(() => expect(calls.filter((c) => c.path.endsWith("/check")).map((c) => c.body)).toEqual([{ code: "512345" }]));
  });

  it("Entrée checks six digits again when the last check did not answer", async () => {
    replies["/api/v1/phone-verifications"] = [sent()];
    replies["/api/v1/phone-verifications/check"] = [{ status: 500 }, { status: 200, body: { phoneMasked: MASKED, verifiedAt: new Date().toISOString() } }];
    renderStep();
    await askCode();
    fireEvent.change(await screen.findByLabelText("Code à 6 chiffres"), { target: { value: "471903" } });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Ça n’a pas marché. Réessayez."));
    fireEvent.keyDown(codeField(), { key: "Enter" });
    expect(await screen.findByRole("heading", { name: "Votre numéro est vérifié." })).toBeInTheDocument();
  });

  it("a number verified earlier (reload) shows verified at once, without a code (review 1)", () => {
    renderStep({ initialVerified: { phone: "+237699124021", phoneMasked: MASKED } });
    expect(screen.getByRole("heading", { name: "Votre numéro est vérifié." })).toBeInTheDocument();
    expect(screen.getByText(MASKED)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it("an unconfirmed email: the step says why and sends nothing (review 1)", () => {
    renderStep({ disabled: true });
    expect(screen.getByText("Confirmez d’abord votre adresse email : le code part ensuite sur WhatsApp.")).toBeInTheDocument();
    expect(screen.getByLabelText("Numéro (+237)")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Recevoir le code sur WhatsApp" })).toBeDisabled();
    expect(calls).toHaveLength(0);
  });

  it("a dead code (expired, 3 tries): « Ce code ne marche plus. », a new code or another number", async () => {
    replies["/api/v1/phone-verifications"] = [sent(), refused(429, "TOO_MANY_CODES", { retryAfter: 1500 })];
    replies["/api/v1/phone-verifications/check"] = [refused(422, "CODE_INVALID", { attemptsLeft: 0 })];
    renderStep();
    await askCode();
    fireEvent.change(await screen.findByLabelText("Code à 6 chiffres"), { target: { value: "000000" } });
    expect(await screen.findByRole("heading", { name: "Ce code ne marche plus." })).toBeInTheDocument();
    expect(screen.getByText("3 codes par heure au maximum, pour protéger votre compte.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Changer de numéro" })).toBeInTheDocument();
    // A 4th code in the hour: told when.
    fireEvent.click(screen.getByRole("button", { name: "Recevoir un nouveau code" }));
    expect(await screen.findByText("3 codes par heure au maximum, pour protéger votre compte. Réessayez dans 25 min.")).toBeInTheDocument();
  });

  it("a 410 on check is the dead state too", async () => {
    replies["/api/v1/phone-verifications"] = [sent()];
    replies["/api/v1/phone-verifications/check"] = [refused(410, "CODE_DEAD")];
    renderStep();
    await askCode();
    fireEvent.change(await screen.findByLabelText("Code à 6 chiffres"), { target: { value: "471905" } });
    expect(await screen.findByRole("heading", { name: "Ce code ne marche plus." })).toBeInTheDocument();
  });

  it("no WhatsApp on the number: another number, or « Être rappelé par l’équipe » once", async () => {
    replies["/api/v1/phone-verifications"] = [refused(422, "PHONE_NOT_ON_WHATSAPP")];
    replies["/api/v1/phone-verifications/callback"] = [{ status: 200, body: { phoneMasked: "+237 6•• •• •• 21", replaced: false } }];
    renderStep();
    await askCode();
    expect(await screen.findByRole("heading", { name: "Ce numéro n’a pas WhatsApp." })).toBeInTheDocument();
    expect(screen.getByText("+237 6 99 12 40 21")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Être rappelé par l’équipe" }));
    expect(await screen.findByText("L’équipe vous rappelle sous 24 h.")).toBeInTheDocument();
    expect(calls.at(-1)).toEqual({ path: "/api/v1/phone-verifications/callback", body: { phone: "+237699124021" } });
    fireEvent.click(screen.getByRole("button", { name: "Utiliser un autre numéro" }));
    expect(screen.getByLabelText("Numéro (+237)")).toBeInTheDocument();
  });

  it("« Être rappelé »: another number the same day replaces the first, and says so; a refused request says why (review 1)", async () => {
    replies["/api/v1/phone-verifications"] = [refused(422, "PHONE_NOT_ON_WHATSAPP"), refused(422, "PHONE_NOT_ON_WHATSAPP")];
    replies["/api/v1/phone-verifications/callback"] = [
      { status: 200, body: { phoneMasked: "+237 6•• •• •• 21", replaced: true } },
      refused(409, "CALLBACK_NOT_NEEDED"),
    ];
    renderStep();
    await askCode();
    fireEvent.click(await screen.findByRole("button", { name: "Être rappelé par l’équipe" }));
    expect(await screen.findByText("Demande mise à jour : l’équipe vous rappelle sous 24 h à ce numéro.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Utiliser un autre numéro" }));
    await askCode("6 99 12 40 22");
    fireEvent.click(await screen.findByRole("button", { name: "Être rappelé par l’équipe" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Le rappel sert quand WhatsApp n’a pas pu remettre le code. Utilisez un autre numéro.");
  });

  it("WhatsApp down: a toast « Réessayez dans un instant. », the number kept", async () => {
    replies["/api/v1/phone-verifications"] = [refused(503, "PHONE_PROVIDER_UNAVAILABLE")];
    renderStep();
    await askCode();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("WhatsApp ne répond pas. Réessayez dans un instant."));
    expect(screen.getByLabelText("Numéro (+237)")).toHaveValue("6 99 12 40 21");
  });

  it("« Renvoyer sur WhatsApp · 0:42 » counts down, then sends a new code", async () => {
    replies["/api/v1/phone-verifications"] = [sent(42_000), sent(2_000), sent(60_000)];
    renderStep();
    await askCode();
    const resend = await screen.findByRole("button", { name: /Renvoyer sur WhatsApp/ });
    // Disabled with its countdown from the first render on.
    expect(resend).toHaveTextContent("Renvoyer sur WhatsApp · 0:42");
    expect(resend).toBeDisabled();
    // Another number, sent 2 s ago: it ticks down to zero, then « Renvoyer » sends.
    fireEvent.click(screen.getByRole("button", { name: "Changer de numéro" }));
    await askCode("6 99 12 40 22");
    await waitFor(() => expect(screen.getByRole("button", { name: /Renvoyer sur WhatsApp/ })).toHaveTextContent("· 0:02"));
    await waitFor(() => expect(screen.getByRole("button", { name: /Renvoyer sur WhatsApp/ })).toHaveTextContent("· 0:01"), { timeout: 2_000 });
    await waitFor(() => expect(screen.getByRole("button", { name: /Renvoyer sur WhatsApp/ })).toBeEnabled(), { timeout: 2_000 });
    expect(screen.getByRole("button", { name: /Renvoyer sur WhatsApp/ })).toHaveTextContent(/^Renvoyer sur WhatsApp$/);
    fireEvent.click(screen.getByRole("button", { name: /Renvoyer sur WhatsApp/ }));
    await waitFor(() => expect(calls.filter((c) => c.path === "/api/v1/phone-verifications")).toHaveLength(3));
    expect(calls.at(-1)!.body).toEqual({ phone: "+237699124022" });
    await waitFor(() => expect(screen.getByRole("button", { name: /Renvoyer sur WhatsApp/ })).toHaveTextContent(/· 0:5[0-9]|· 1:00/));
  });

  it("the code dies of age on screen", async () => {
    replies["/api/v1/phone-verifications"] = [
      { status: 201, body: { phoneMasked: MASKED, expiresAt: new Date(Date.now() + 1_200).toISOString(), resendAfter: new Date().toISOString() } },
    ];
    renderStep();
    await askCode();
    await screen.findByLabelText("Code à 6 chiffres");
    expect(await screen.findByRole("heading", { name: "Ce code ne marche plus." }, { timeout: 3_000 })).toBeInTheDocument();
  });
});

const CURRENT = "/api/v1/phone-verifications/current";
const status = (deliveryStatus: string, deliveryError: string | null = null): Reply => ({
  status: 200,
  body: { phoneMasked: MASKED, expiresAt: "", resendAfter: "", deliveryStatus, deliveryError },
});

/** Story 03-06: what WhatsApp said of the code, asked every 3 s for 60 s after a send. */
describe("the code step follows WhatsApp's delivery status (story 03-06)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const polls = () => calls.filter((c) => c.path.startsWith(CURRENT)).length;

  it("not on WhatsApp state from the poll: « Ce numéro n’a pas WhatsApp. » with its two ways out", async () => {
    replies["/api/v1/phone-verifications"] = [sent()];
    replies[CURRENT] = [status("SENT"), status("FAILED", "NOT_ON_WHATSAPP")];
    renderStep();
    await askCode();
    await screen.findByRole("heading", { name: "Le code est sur WhatsApp." });
    expect(polls()).toBe(0);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(polls()).toBe(1);
    expect(screen.getByRole("heading", { name: "Le code est sur WhatsApp." })).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await screen.findByRole("heading", { name: "Ce numéro n’a pas WhatsApp." })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Utiliser un autre numéro" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Être rappelé par l’équipe" })).toBeInTheDocument();
    // Answered: no more asking.
    await vi.advanceTimersByTimeAsync(9_000);
    expect(polls()).toBe(2);
  });

  it("failed otherwise: « WhatsApp n’a pas pu remettre le code. », « Renvoyer » sends a new code, « Être rappelé » is there", async () => {
    replies["/api/v1/phone-verifications"] = [sent(), sent()];
    replies[CURRENT] = [status("FAILED", "UNDELIVERABLE")];
    renderStep();
    await askCode();
    await screen.findByRole("heading", { name: "Le code est sur WhatsApp." });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await screen.findByRole("heading", { name: "WhatsApp n’a pas pu remettre le code." })).toBeInTheDocument();
    expect(screen.getByText("Code non remis")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Être rappelé par l’équipe" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Renvoyer" }));
    expect(await screen.findByRole("heading", { name: "Le code est sur WhatsApp." })).toBeInTheDocument();
    expect(calls.filter((c) => c.path === "/api/v1/phone-verifications")).toHaveLength(2);
  });

  it("delivered or read: a quiet « Remis sur WhatsApp ✓ » under the boxes", async () => {
    replies["/api/v1/phone-verifications"] = [sent()];
    replies[CURRENT] = [status("READ")];
    renderStep();
    await askCode();
    await screen.findByRole("heading", { name: "Le code est sur WhatsApp." });
    expect(screen.queryByText("Remis sur WhatsApp ✓")).not.toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await screen.findByText("Remis sur WhatsApp ✓")).toBeInTheDocument();
    expect(codeField()).toBeEnabled();
  });

  it("asks for 60 s at most, then stops; leaving the code stops it too", async () => {
    replies["/api/v1/phone-verifications"] = [sent(), sent()];
    renderStep();
    await askCode();
    await screen.findByRole("heading", { name: "Le code est sur WhatsApp." });
    await vi.advanceTimersByTimeAsync(75_000);
    expect(polls()).toBe(20);
    // A new send asks again; changing the number stops it.
    fireEvent.click(screen.getByRole("button", { name: /Renvoyer sur WhatsApp/ }));
    await screen.findByRole("heading", { name: "Le code est sur WhatsApp." });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(polls()).toBe(21);
    fireEvent.click(screen.getByRole("button", { name: "Changer de numéro" }));
    await vi.advanceTimersByTimeAsync(9_000);
    expect(polls()).toBe(21);
  });

  it("follows the send it started (its id), not the account's latest code", async () => {
    replies["/api/v1/phone-verifications"] = [sent(0), sent()];
    renderStep();
    await askCode();
    await screen.findByRole("heading", { name: "Le code est sur WhatsApp." });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(calls.filter((c) => c.path.startsWith(CURRENT)).map((c) => c.path)).toEqual([`${CURRENT}?id=send-1`]);
    fireEvent.click(screen.getByRole("button", { name: /Renvoyer sur WhatsApp/ }));
    await waitFor(() => expect(calls.filter((c) => c.path === "/api/v1/phone-verifications")).toHaveLength(2));
    await vi.advanceTimersByTimeAsync(3_000);
    expect(calls.filter((c) => c.path.startsWith(CURRENT)).at(-1)!.path).toBe(`${CURRENT}?id=send-2`);
  });

  it("never two questions at once: a slow answer delays the next one; leaving aborts the one in flight", async () => {
    replies["/api/v1/phone-verifications"] = [sent()];
    replies[CURRENT] = [{ ...status("SENT"), delayMs: 10_000 }, { ...status("SENT"), delayMs: 10_000 }];
    renderStep();
    await askCode();
    await screen.findByRole("heading", { name: "Le code est sur WhatsApp." });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(polls()).toBe(1);
    // The first answer takes 10 s: no second question meanwhile.
    await vi.advanceTimersByTimeAsync(9_000);
    expect(polls()).toBe(1);
    // Answered (pending) at 13 s: the next question 3 s later.
    await vi.advanceTimersByTimeAsync(4_100);
    expect(polls()).toBe(2);
    const inFlight = signals.at(-1);
    expect(inFlight?.aborted).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Changer de numéro" }));
    expect(inFlight?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(polls()).toBe(2);
  });
});

describe("lib/phone-verification", () => {
  it("maps the API's answers and never sends an unchecked number", async () => {
    const reply = (status: number, body?: unknown) => (async () => (body === undefined ? new Response(null, { status }) : Response.json(body, { status }))) as typeof fetch;
    expect(await requestCode("12", reply(201, {}))).toEqual({ ok: false, error: "phoneInvalid" });
    expect(await requestCode("699124021", reply(429, { error: { code: "RESEND_TOO_SOON", details: { retryAfter: 31.2 } } }))).toEqual({
      ok: false,
      error: "resendTooSoon",
      retryAfter: 32,
    });
    expect(await requestCode("699124021", reply(422, { error: { code: "PHONE_REFUSED" } }))).toMatchObject({ error: "phoneRefused" });
    expect(await requestCode("699124021", reply(429))).toMatchObject({ error: "rateLimited" });
    const down = (async () => {
      throw new TypeError("offline");
    }) as typeof fetch;
    expect(await requestCode("699124021", down)).toMatchObject({ error: "failed" });
    expect(await checkCode("123456", reply(422, { error: { code: "CODE_INVALID", details: { attemptsLeft: 1 } } }))).toEqual({
      ok: false,
      error: "wrong",
      attemptsLeft: 1,
    });
    expect(await checkCode("123456", reply(410))).toEqual({ ok: false, error: "dead" });
    expect(await requestCode("699124021", reply(403, { error: { code: "EMAIL_NOT_CONFIRMED" } }))).toMatchObject({ error: "emailNotConfirmed" });
    expect(await requestCode("699124021", reply(429, { error: { code: "NUMBER_TOO_MANY_CODES", details: { retryAfter: 600 } } }))).toEqual({
      ok: false,
      error: "numberTooManyCodes",
      retryAfter: 600,
    });
    expect(await requestCallback("nope", reply(200))).toEqual({ ok: false, error: "phoneInvalid" });
    expect(await requestCallback("699124021", reply(200, { phoneMasked: "x", replaced: true }))).toEqual({ ok: true, replaced: true });
    expect(await requestCallback("699124021", reply(409, { error: { code: "CALLBACK_NOT_NEEDED" } }))).toEqual({ ok: false, error: "callbackNotNeeded" });
    expect(await requestCallback("699124021", reply(403, { error: { code: "EMAIL_NOT_CONFIRMED" } }))).toEqual({ ok: false, error: "emailNotConfirmed" });
  });

  it("maps the delivery status: delivered or read, no WhatsApp, undelivered, else pending", async () => {
    const reply = (status: number, body?: unknown) => (async () => (body === undefined ? new Response(null, { status }) : Response.json(body, { status }))) as typeof fetch;
    const current = (deliveryStatus: string, deliveryError: string | null = null) =>
      reply(200, { phoneMasked: "x", expiresAt: "", resendAfter: "", deliveryStatus, deliveryError });
    const ask = (send: typeof fetch) => deliveryOfCurrentCode("a b/c", undefined, send);
    expect(await ask(current("DELIVERED"))).toBe("delivered");
    expect(await ask(current("READ"))).toBe("delivered");
    expect(await ask(current("FAILED", "NOT_ON_WHATSAPP"))).toBe("noWhatsApp");
    expect(await ask(current("FAILED", "UNDELIVERABLE"))).toBe("undelivered");
    expect(await ask(current("FAILED", "OTHER"))).toBe("undelivered");
    expect(await ask(current("SENT"))).toBe("pending");
    expect(await ask(reply(404, { error: { code: "NO_CURRENT_CODE" } }))).toBe("pending");
    expect(await ask((async () => {
      throw new TypeError("offline");
    }) as typeof fetch)).toBe("pending");
    // The send's id, encoded, and the caller's signal.
    const seen: { url: string; signal?: AbortSignal | null }[] = [];
    const abort = new AbortController();
    await deliveryOfCurrentCode("a b/c", abort.signal, (async (url: string, init?: RequestInit) => {
      seen.push({ url, signal: init?.signal });
      return Response.json({}, { status: 200 });
    }) as typeof fetch);
    expect(seen).toEqual([{ url: "/api/v1/phone-verifications/current?id=a%20b%2Fc", signal: abort.signal }]);
  });
});

import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { PhoneCodeStep } = await import("@/components/onboarding/phone-code-step");
const { checkCode, requestCode, requestCallback } = await import("@/lib/phone-verification");

type Reply = { status: number; body?: unknown };
/** The API's answers, by path; each call is recorded with its body. */
let replies: Record<string, Reply[]> = {};
const calls: { path: string; body: unknown }[] = [];
const MASKED = "+237 6•• •• •• 21";
const sent = (resendInMs = 42_000): Reply => ({
  status: 201,
  body: {
    phoneMasked: MASKED,
    expiresAt: new Date(Date.now() + 600_000).toISOString(),
    resendAfter: new Date(Date.now() + resendInMs).toISOString(),
  },
});
const refused = (status: number, code: string, details?: unknown): Reply => ({ status, body: { error: { code, message: "…", details } } });

beforeEach(() => {
  replies = {};
  calls.length = 0;
  refresh.mockReset();
  for (const fn of Object.values(toast)) fn.mockReset();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const path = input as string;
    calls.push({ path, body: init?.body ? JSON.parse(init.body as string) : undefined });
    const reply = replies[path]?.shift() ?? { status: 500 };
    return reply.body === undefined ? new Response(null, { status: reply.status }) : Response.json(reply.body, { status: reply.status });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

function renderStep() {
  const onVerified = vi.fn();
  renderWithIntl(<PhoneCodeStep onVerified={onVerified} />);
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
    expect(field).toHaveFocus();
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

  it("a wrong code: « Encore N essais. », the boxes empty at the next digit; Entrée checks on desktop", async () => {
    replies["/api/v1/phone-verifications"] = [sent()];
    replies["/api/v1/phone-verifications/check"] = [refused(422, "CODE_INVALID", { attemptsLeft: 2 }), refused(422, "CODE_INVALID", { attemptsLeft: 1 })];
    renderStep();
    await askCode();
    fireEvent.change(await screen.findByLabelText("Code à 6 chiffres"), { target: { value: "471903" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Ce code ne correspond pas. Encore 2 essais.");
    expect(screen.getByText("Code faux")).toBeInTheDocument();
    expect(codeField()).toHaveAttribute("aria-invalid", "true");
    // The next digit typed starts a new code.
    fireEvent.change(codeField(), { target: { value: "4719035" } });
    expect(codeField()).toHaveValue("5");
    fireEvent.change(codeField(), { target: { value: "512345" } });
    expect(await screen.findByText("Ce code ne correspond pas. Encore 1 essai.")).toBeInTheDocument();
    // Entrée on six digits checks again.
    fireEvent.keyDown(codeField(), { key: "Enter" });
    await waitFor(() => expect(calls.filter((c) => c.path.endsWith("/check"))).toHaveLength(3));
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
    replies["/api/v1/phone-verifications/callback"] = [{ status: 204 }];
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
    expect(await requestCallback("nope", reply(204))).toBe(false);
    expect(await requestCallback("699124021", reply(204))).toBe(true);
  });
});

import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { SecondFactorGate } = await import("@/components/admin/second-factor-gate");

type Reply = { status: number; body?: unknown };
/** The API's answers, by path; each call is recorded with its body. */
let replies: Record<string, Reply[]> = {};
const calls: { path: string; body: unknown }[] = [];
const refused = (status: number, code: string): Reply => ({ status, body: { error: { code, message: "…" } } });
const SETUP = { secret: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP", otpauthUri: "otpauth://totp/Binah%20Shelf:a%40b.c?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Binah%20Shelf" };
const CODES = ["23456789AB", "CDEFGHJKMN", "PQRSTUVWXY", "Z23456789A", "BCDEFGHJKM", "NPQRSTUVWX", "YZ23456789", "ABCDEFGHJK", "MNPQRSTUVW", "XYZ2345678"];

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

const codeField = () => screen.getByLabelText("Code à 6 chiffres");
const type = (digits: string) => fireEvent.change(codeField(), { target: { value: digits } });

describe("the guichet's second factor (story 10-07)", () => {
  it("an enrolled admin: « Code de votre application », six boxes; the right code opens the page asked (refresh)", async () => {
    replies["/api/v1/me/second-factor/verify"] = [{ status: 200, body: { validUntil: "2026-12-14T20:00:00.000Z", recoveryCodesLeft: 10 } }];
    renderWithIntl(<SecondFactorGate enrolled />);
    expect(screen.getByRole("heading", { level: 1, name: "Code de votre application" })).toBeInTheDocument();
    // Nothing asked of the API before a code is typed.
    expect(calls).toEqual([]);
    type("123456");
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(calls).toEqual([{ path: "/api/v1/me/second-factor/verify", body: { code: "123456" } }]);
  });

  it("a wrong code: « Code incorrect : vérifiez l’heure de votre téléphone. », the boxes in red, no refresh", async () => {
    replies["/api/v1/me/second-factor/verify"] = [refused(400, "SECOND_FACTOR_INVALID")];
    renderWithIntl(<SecondFactorGate enrolled />);
    type("000000");
    expect(await screen.findByRole("alert")).toHaveTextContent("Code incorrect : vérifiez l’heure de votre téléphone.");
    expect(codeField()).toHaveAttribute("aria-invalid", "true");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("5 wrong codes in 15 minutes: « Trop d’essais », the boxes disabled; never « 15 minutes », as the third lock lasts 24 hours (review 2)", async () => {
    replies["/api/v1/me/second-factor/verify"] = [{ status: 429, body: { error: { code: "RATE_LIMITED", message: "…", details: { limit: "secondFactor", retryAfterSeconds: 86_400 } } } }];
    renderWithIntl(<SecondFactorGate enrolled />);
    type("111111");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Trop d’essais : la vérification est bloquée pour un moment. Réessayez plus tard.");
    expect(alert).not.toHaveTextContent("15 minutes");
    expect(codeField()).toBeDisabled();
  });

  it("a recovery code opens the guichet once and says how many are left, with a warning under 3", async () => {
    replies["/api/v1/me/second-factor/verify"] = [{ status: 200, body: { validUntil: "2026-12-14T20:00:00.000Z", recoveryCodesLeft: 2 } }];
    renderWithIntl(<SecondFactorGate enrolled />);
    fireEvent.click(screen.getByRole("button", { name: "Utiliser un code de secours" }));
    expect(screen.getByRole("heading", { level: 1, name: "Code de secours" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Code de secours", { selector: "input" }), { target: { value: "k7pq-m3xz9r" } });
    fireEvent.click(screen.getByRole("button", { name: "Valider" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Il vous reste 2 codes de secours" })).toBeInTheDocument();
    expect(calls).toEqual([{ path: "/api/v1/me/second-factor/verify", body: { recoveryCode: "k7pq-m3xz9r" } }]);
    expect(screen.getByText(/Il vous en reste peu/)).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("a recovery code already used is refused like a wrong code; « Utiliser l’application » goes back", async () => {
    replies["/api/v1/me/second-factor/verify"] = [refused(400, "SECOND_FACTOR_INVALID")];
    renderWithIntl(<SecondFactorGate enrolled />);
    fireEvent.click(screen.getByRole("button", { name: "Utiliser un code de secours" }));
    fireEvent.change(screen.getByLabelText("Code de secours", { selector: "input" }), { target: { value: "23456789AB" } });
    fireEvent.click(screen.getByRole("button", { name: "Valider" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Code incorrect");
    fireEvent.click(screen.getByRole("button", { name: "Utiliser l’application" }));
    expect(screen.getByRole("heading", { level: 1, name: "Code de votre application" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("the first time: the QR code and the secret, a wrong first code does not enrol, the right one shows the 10 recovery codes once", async () => {
    replies["/api/v1/me/second-factor/setup"] = [{ status: 200, body: SETUP }];
    replies["/api/v1/me/second-factor/confirm"] = [refused(400, "SECOND_FACTOR_INVALID"), { status: 200, body: { recoveryCodes: CODES, validUntil: "2026-12-14T20:00:00.000Z" } }];
    renderWithIntl(<SecondFactorGate enrolled={false} />);
    expect(await screen.findByRole("heading", { level: 1, name: "Protégez le guichet" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "QR code à scanner avec votre application d’authentification" })).toBeInTheDocument();
    expect(screen.getByText("JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP")).toBeInTheDocument();
    // Every setup replaces the earlier pending secret (review 4, P1): the page says so.
    expect(screen.getByText(/remplace le précédent/)).toBeInTheDocument();
    type("000000");
    expect(await screen.findByRole("alert")).toHaveTextContent("Code incorrect");
    expect(screen.queryByText("Vos 10 codes de secours")).not.toBeInTheDocument();
    type("123456");
    expect(await screen.findByRole("heading", { level: 1, name: "Vos 10 codes de secours" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(CODES);
    expect(calls.map((call) => call.path)).toEqual(["/api/v1/me/second-factor/setup", "/api/v1/me/second-factor/confirm", "/api/v1/me/second-factor/confirm"]);
    expect(calls[2]!.body).toEqual({ code: "123456" });
    expect(refresh).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "J’ai noté mes codes" }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("« Copier » puts the recovery codes on the clipboard, one per line", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    replies["/api/v1/me/second-factor/setup"] = [{ status: 200, body: SETUP }];
    replies["/api/v1/me/second-factor/confirm"] = [{ status: 200, body: { recoveryCodes: CODES, validUntil: "2026-12-14T20:00:00.000Z" } }];
    renderWithIntl(<SecondFactorGate enrolled={false} />);
    await screen.findByRole("heading", { level: 1, name: "Protégez le guichet" });
    type("123456");
    await screen.findByRole("heading", { level: 1, name: "Vos 10 codes de secours" });
    fireEvent.click(screen.getByRole("button", { name: "Copier" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(CODES.join("\n")));
    expect(toast.success).toHaveBeenCalledWith("Copié.");
  });

  it("enrolled meanwhile in another tab (409), or no longer an admin (404): the page asks the gate again", async () => {
    replies["/api/v1/me/second-factor/setup"] = [refused(409, "SECOND_FACTOR_ENROLLED")];
    renderWithIntl(<SecondFactorGate enrolled={false} />);
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    replies["/api/v1/me/second-factor/verify"] = [refused(404, "NOT_FOUND")];
    // The 404 first tries one session renewal (fetchWithSession), refused here.
    replies["/api/v1/auth/renew"] = [{ status: 204 }];
    renderWithIntl(<SecondFactorGate enrolled />);
    type("123456");
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
  });
});

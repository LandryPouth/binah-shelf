import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

const { ForgotPasswordForm } = await import("@/components/account/forgot-password-form");
const { ResetPasswordForm } = await import("@/components/account/reset-password-form");
const { ConfirmEmail } = await import("@/components/account/confirm-email");

const fetchMock = vi.fn<typeof fetch>();
const answer = (status: number, body: unknown = {}) =>
  fetchMock.mockResolvedValueOnce(
    new Response(status === 202 || status === 204 ? null : JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );
const sentBody = (call = 0) => JSON.parse(fetchMock.mock.calls[call]![1]!.body as string) as Record<string, unknown>;

beforeEach(() => {
  fetchMock.mockReset();
  refresh.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

describe("/forgot-password", () => {
  it("sends the address and answers the same « regardez votre boîte mail » for any of them", async () => {
    answer(202);
    renderWithIntl(<ForgotPasswordForm />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: " Aicha@Example.com " } });
    fireEvent.click(screen.getByRole("button", { name: "Recevoir le lien" }));
    expect(
      await screen.findByText("Si un compte existe pour cette adresse, un lien vient de partir. Il est valable 30 minutes."),
    ).toBeInTheDocument();
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/auth/password/forgot");
    expect(sentBody()).toEqual({ email: "aicha@example.com" });
  });

  it("checks the address first, and says when the limit is reached", async () => {
    renderWithIntl(<ForgotPasswordForm />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "pas-un-email" } });
    fireEvent.click(screen.getByRole("button", { name: "Recevoir le lien" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Saisissez une adresse email valide.");
    expect(fetchMock).not.toHaveBeenCalled();

    answer(429, { error: { code: "RATE_LIMITED" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "a@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Recevoir le lien" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Trop de demandes. Réessayez dans un quart d’heure.");
  });
});

describe("/reset-password", () => {
  it("posts the token and the new password, then sends the reader to sign in", async () => {
    answer(204);
    renderWithIntl(<ResetPasswordForm token="tok_123" />);
    fireEvent.change(screen.getByLabelText("Mot de passe"), { target: { value: "nouveau8" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le mot de passe" }));
    expect(await screen.findByText("Connectez-vous avec votre nouveau mot de passe.")).toBeInTheDocument();
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/auth/password/reset");
    expect(sentBody()).toEqual({ token: "tok_123", password: "nouveau8" });
    expect(screen.getByRole("link", { name: "Se connecter" })).toHaveAttribute("href", "/login");
    expect(refresh).toHaveBeenCalled();
  });

  it("refuses a short password before sending; an invalid link offers a new one", async () => {
    renderWithIntl(<ResetPasswordForm token="old" />);
    fireEvent.change(screen.getByLabelText("Mot de passe"), { target: { value: "7lettre" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le mot de passe" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("8 caractères minimum.");
    expect(fetchMock).not.toHaveBeenCalled();

    answer(400, { error: { code: "RESET_TOKEN_INVALID" } });
    fireEvent.change(screen.getByLabelText("Mot de passe"), { target: { value: "nouveau8" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le mot de passe" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Ce lien n’est plus valable.");
    expect(screen.getByRole("link", { name: "Demander un nouveau lien" })).toHaveAttribute("href", "/forgot-password");
  });
});

describe("/confirm-email", () => {
  it("confirms on arrival, once, and refreshes the page so the reminder goes", async () => {
    answer(204);
    renderWithIntl(<ConfirmEmail token="confirm_ok" />);
    expect(await screen.findByText("Merci. Vous pourrez commander dès que vous le souhaitez.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sentBody()).toEqual({ token: "confirm_ok" });
    expect(refresh).toHaveBeenCalled();
  });

  it("a used or expired link says so", async () => {
    answer(400, { error: { code: "CONFIRM_TOKEN_INVALID" } });
    renderWithIntl(<ConfirmEmail token="confirm_spent" />);
    expect(await screen.findByText(/Il a déjà servi ou il a expiré/)).toBeInTheDocument();
    await waitFor(() => expect(refresh).not.toHaveBeenCalled());
  });
});

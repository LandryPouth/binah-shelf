import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { type ReactNode, StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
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
const { resetPassword } = await import("@/lib/account-emails-client");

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
  window.history.replaceState(null, "", "/");
});

/** The address bar as the emailed link opens it. */
const openLink = (path: string) => window.history.replaceState(null, "", path);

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
    expect(sentBody()).toEqual({ email: "aicha@example.com", locale: "fr" });
    // The form is gone: focus moves to the new title, which screen readers then read.
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveFocus());
  });

  it("on /en the link is asked in English: the page's language goes in the body, whatever the browser's (review 12-02 round 1, P2-1)", async () => {
    answer(202);
    renderWithIntl(<ForgotPasswordForm />, "en");
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "aicha@example.com" } });
    fireEvent.submit(screen.getByLabelText("Email").closest("form")!);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(sentBody()).toEqual({ email: "aicha@example.com", locale: "en" });
  });

  it("clears the error once the address is edited, and says the same error again on the next try", async () => {
    renderWithIntl(<ForgotPasswordForm />);
    const field = screen.getByLabelText("Email");
    fireEvent.change(field, { target: { value: "pas-un-email" } });
    fireEvent.click(screen.getByRole("button", { name: "Recevoir le lien" }));
    const first = await screen.findByRole("alert");
    fireEvent.change(field, { target: { value: "pas-un-email-non-plus" } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(field).not.toHaveAttribute("aria-invalid");
    fireEvent.click(screen.getByRole("button", { name: "Recevoir le lien" }));
    const second = await screen.findByRole("alert");
    expect(second).toHaveTextContent("Saisissez une adresse email valide.");
    // Sent again unchanged: a new alert node, so assistive technologies announce it again.
    fireEvent.click(screen.getByRole("button", { name: "Recevoir le lien" }));
    await waitFor(() => expect(screen.getByRole("alert")).not.toBe(second));
    expect(first).not.toBe(second);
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

describe("/reset-password, the link", () => {
  it("a link without its token says at once it is no longer valid, and offers a new one", async () => {
    renderWithIntl(<ResetPasswordForm token="" />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ce lien n’est plus valable.");
    expect(screen.getByRole("link", { name: "Demander un nouveau lien" })).toHaveAttribute("href", "/forgot-password");
    expect(screen.queryByLabelText("Mot de passe")).toBeNull();
    expect(await resetPassword("", "nouveau8")).toEqual({ ok: false, error: "linkInvalid" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("drops the token from the address bar once read, and still sends it", async () => {
    openLink("/reset-password?token=tok_456");
    renderWithIntl(<ResetPasswordForm token="tok_456" />);
    expect(window.location.pathname).toBe("/reset-password");
    expect(window.location.search).toBe("");
    answer(204);
    fireEvent.change(screen.getByLabelText("Mot de passe"), { target: { value: "nouveau8" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le mot de passe" }));
    await screen.findByText("Connectez-vous avec votre nouveau mot de passe.");
    expect(sentBody()).toEqual({ token: "tok_456", password: "nouveau8" });
    // Focus moves in an effect after the « done » copy renders: wait for it, so a busy
    // machine does not race the assertion.
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveFocus());
  });
});

describe("/confirm-email", () => {
  it("does nothing on arrival: a link scanner opening the page confirms nothing", async () => {
    openLink("/confirm-email?token=confirm_ok");
    renderWithIntl(<ConfirmEmail token="confirm_ok" />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Confirmer votre adresse.");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(fetchMock).not.toHaveBeenCalled();
    // The token leaves the address bar (history, shared screens) once read.
    expect(window.location.search).toBe("");
  });

  it("« Confirmer mon adresse » sends one request, even clicked twice under StrictMode, then refreshes the page", async () => {
    answer(204);
    renderWithIntl(
      <StrictMode>
        <ConfirmEmail token="confirm_ok" />
      </StrictMode>,
    );
    const button = screen.getByRole("button", { name: "Confirmer mon adresse" });
    // Two clicks in the same frame, before React disables the button.
    act(() => {
      button.click();
      button.click();
    });
    fireEvent.click(button);
    expect(await screen.findByText("Merci. Vous pourrez commander dès que vous le souhaitez.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/auth/email/confirm");
    expect(sentBody()).toEqual({ token: "confirm_ok" });
    expect(refresh).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveFocus());
  });

  it("a used or expired link says so", async () => {
    answer(400, { error: { code: "CONFIRM_TOKEN_INVALID" } });
    renderWithIntl(<ConfirmEmail token="confirm_spent" />);
    fireEvent.click(screen.getByRole("button", { name: "Confirmer mon adresse" }));
    expect(await screen.findByText(/Il a déjà servi ou il a expiré/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ce lien n’est plus valable.");
    await waitFor(() => expect(refresh).not.toHaveBeenCalled());
  });

  it("a link without its token says at once it is no longer valid", () => {
    renderWithIntl(<ConfirmEmail token="" />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ce lien n’est plus valable.");
    expect(screen.queryByRole("button", { name: "Confirmer mon adresse" })).toBeNull();
  });

  it("a network failure is not an expired link: it says so and lets the reader try again", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    renderWithIntl(<ConfirmEmail token="confirm_ok" />);
    fireEvent.click(screen.getByRole("button", { name: "Confirmer mon adresse" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("La demande n’a pas abouti.");
    expect(screen.queryByText(/Il a déjà servi/)).toBeNull();
    answer(204);
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByText("Merci. Vous pourrez commander dès que vous le souhaitez.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

/**
 * Next's app router as of 16.4 (`next/dist/client/components/app-router.js`): it owns the
 * history entries whose state has `__NA`, a `replaceState` carrying `__NA` is taken for its
 * own and leaves its URL as it was, any other one gives it the new URL; `router.refresh()`
 * writes its URL back to the address bar.
 */
function withNextRouter() {
  const original = window.history.replaceState.bind(window.history);
  let routerUrl = window.location.href;
  original({ __NA: true }, "", routerUrl);
  const patched = vi
    .spyOn(window.history, "replaceState")
    .mockImplementation((data: unknown, unused: string, url?: string | URL | null) => {
      const ours = (data as { __NA?: boolean } | null)?.__NA === true;
      if (!ours && url) routerUrl = new URL(url, window.location.href).href;
      original(ours ? data : { ...(data as object | null), __NA: true }, unused, url);
    });
  refresh.mockImplementation(() => original({ __NA: true }, "", routerUrl));
  return patched;
}

describe("the link's token, once dropped, does not come back", () => {
  let patched: ReturnType<typeof withNextRouter> | undefined;
  afterEach(() => patched?.mockRestore());
  const withIntl = (ui: ReactNode) => (
    <NextIntlClientProvider locale="fr" messages={messages}>
      {ui}
    </NextIntlClientProvider>
  );

  it("/reset-password: not after the refresh that follows the new password", async () => {
    openLink("/reset-password?token=tok_789");
    patched = withNextRouter();
    const { rerender } = renderWithIntl(<ResetPasswordForm token="tok_789" />);
    expect(window.location.search).toBe("");
    answer(204);
    fireEvent.change(screen.getByLabelText("Mot de passe"), { target: { value: "nouveau8" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le mot de passe" }));
    await screen.findByText("Connectez-vous avec votre nouveau mot de passe.");
    expect(refresh).toHaveBeenCalled();
    expect(window.location.search).toBe("");
    // The refreshed page, rendered for an address without the token, still says it is done.
    rerender(withIntl(<ResetPasswordForm token="" />));
    expect(screen.getByText("Connectez-vous avec votre nouveau mot de passe.")).toBeInTheDocument();
  });

  it("/confirm-email: not after the refresh that follows the confirmation", async () => {
    openLink("/confirm-email?token=confirm_ok");
    patched = withNextRouter();
    const { rerender } = renderWithIntl(<ConfirmEmail token="confirm_ok" />);
    expect(window.location.search).toBe("");
    answer(204);
    fireEvent.click(screen.getByRole("button", { name: "Confirmer mon adresse" }));
    await screen.findByText("Merci. Vous pourrez commander dès que vous le souhaitez.");
    expect(refresh).toHaveBeenCalled();
    expect(window.location.search).toBe("");
    rerender(withIntl(<ConfirmEmail token="" />));
    expect(screen.getByText("Merci. Vous pourrez commander dès que vous le souhaitez.")).toBeInTheDocument();
  });

  it("/confirm-email: another link opened in the same page starts over", async () => {
    openLink("/confirm-email?token=confirm_a");
    patched = withNextRouter();
    answer(204);
    const { rerender } = renderWithIntl(<ConfirmEmail token="confirm_a" />);
    fireEvent.click(screen.getByRole("button", { name: "Confirmer mon adresse" }));
    await screen.findByText("Merci. Vous pourrez commander dès que vous le souhaitez.");
    rerender(withIntl(<ConfirmEmail token="confirm_b" />));
    expect(screen.getByRole("button", { name: "Confirmer mon adresse" })).toBeInTheDocument();
    answer(204);
    fireEvent.click(screen.getByRole("button", { name: "Confirmer mon adresse" }));
    await screen.findByText("Merci. Vous pourrez commander dès que vous le souhaitez.");
    expect(sentBody(1)).toEqual({ token: "confirm_b" });
  });
});

import { fireEvent, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "./intl";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/components/shell/client-messages", () => ({
  ClientMessages: ({ children }: { children: ReactNode }) => children,
}));

const { ReaderShell } = await import("@/components/shell/reader-shell");

const fetchMock = vi.fn<typeof fetch>();
const user = { name: "Aïcha Ngono" };
const notice = () => screen.queryByRole("complementary", { name: "Confirmez votre adresse email" });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  sessionStorage.clear();
});

describe("the « Confirmez votre adresse email » reminder", () => {
  it("shows while the address is unconfirmed, and is gone once it is", () => {
    const unconfirmed = renderWithIntl(
      <ReaderShell user={user} emailUnconfirmed>
        <p>page</p>
      </ReaderShell>,
    );
    expect(notice()).toBeInTheDocument();
    unconfirmed.unmount();
    // After the link: the layout reads `emailVerified: true` from /v1/auth/me.
    renderWithIntl(
      <ReaderShell user={user} emailUnconfirmed={false}>
        <p>page</p>
      </ReaderShell>,
    );
    expect(notice()).toBeNull();
  });

  it("is never shown signed out", () => {
    renderWithIntl(
      <ReaderShell emailUnconfirmed>
        <p>page</p>
      </ReaderShell>,
    );
    expect(notice()).toBeNull();
  });

  it("« Renvoyer le lien » asks the API for a new link, then says it is sent", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 202 }));
    renderWithIntl(
      <ReaderShell user={user} emailUnconfirmed>
        <p>page</p>
      </ReaderShell>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Renvoyer le lien" }));
    expect(await screen.findByText("Lien envoyé. Regardez votre boîte mail.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/auth/email/send-confirmation",
      expect.objectContaining({ method: "POST", credentials: "same-origin" }),
    );
    expect(screen.queryByRole("button", { name: "Renvoyer le lien" })).toBeNull();
  });

  it("can be dismissed for the session", () => {
    const shell = (
      <ReaderShell user={user} emailUnconfirmed>
        <p>page</p>
      </ReaderShell>
    );
    const first = renderWithIntl(shell);
    fireEvent.click(screen.getByRole("button", { name: "Masquer le rappel" }));
    expect(notice()).toBeNull();
    first.unmount();
    // The next page of this browser session.
    renderWithIntl(shell);
    expect(notice()).toBeNull();
  });
});

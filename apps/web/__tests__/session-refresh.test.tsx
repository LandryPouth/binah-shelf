import { screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "./intl";

const router = { refresh: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const refreshSession = vi.fn<() => Promise<boolean>>();
vi.mock("@/lib/session-client", () => ({ refreshSession: () => refreshSession() }));

const { SessionRefresh } = await import("@/components/auth/session-refresh");

describe("SessionRefresh (an expired access token on a page load)", () => {
  beforeEach(() => {
    router.refresh.mockReset();
    router.replace.mockReset();
    refreshSession.mockReset();
  });

  it("expired access refreshes once: renewed, the private page renders again signed in", async () => {
    refreshSession.mockResolvedValue(true);
    renderWithIntl(<SessionRefresh next="/account" />);
    expect(screen.getByRole("status")).toHaveTextContent("Un instant, on vous reconnecte…");
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    expect(router.replace).not.toHaveBeenCalled();
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });

  it("refused on a private page: to /login with the page as next", async () => {
    refreshSession.mockResolvedValue(false);
    renderWithIntl(<SessionRefresh next="/cart" />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login?next=%2Fcart"));
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("renewed but still not signed in on the server: to /login after a while, never a loop", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    refreshSession.mockResolvedValue(true);
    renderWithIntl(<SessionRefresh next="/shelf" />);
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    vi.advanceTimersByTime(8_000);
    expect(router.replace).toHaveBeenCalledWith("/login?next=%2Fshelf");
    expect(refreshSession).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("on a public page: renders nothing, refreshes in the background, never redirects", async () => {
    refreshSession.mockResolvedValue(false);
    const { container } = renderWithIntl(<SessionRefresh />);
    expect(container).toBeEmptyDOMElement();
    await waitFor(() => expect(refreshSession).toHaveBeenCalled());
    expect(router.replace).not.toHaveBeenCalled();
  });
});

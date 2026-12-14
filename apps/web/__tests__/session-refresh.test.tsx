import { act, screen, waitFor } from "@testing-library/react";
import { Component, use, useState, useTransition } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "./intl";

const router = { refresh: vi.fn(), replace: vi.fn() };
const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ useRouter: () => router, notFound: () => notFound() }));
const refreshSession = vi.fn<() => Promise<boolean>>();
vi.mock("@/lib/session-client", () => ({ refreshSession: () => refreshSession() }));

const { SessionRefresh } = await import("@/components/auth/session-refresh");

describe("SessionRefresh (an expired access token on a page load)", () => {
  // A failing test must not leave fake timers to the next ones.
  afterEach(() => vi.useRealTimers());

  beforeEach(() => {
    router.refresh.mockReset();
    router.replace.mockReset();
    refreshSession.mockReset();
  });

  /** The private layout: the gate until the server renders the reader, then the page. */
  function PrivateLayout() {
    const [signedIn, setSignedIn] = useState(false);
    router.refresh.mockImplementation(() => setSignedIn(true));
    return signedIn ? <p>Mon compte</p> : <SessionRefresh next="/account" />;
  }

  it("expired access refreshes once: renewed, the private page renders again signed in", async () => {
    refreshSession.mockResolvedValue(true);
    renderWithIntl(<PrivateLayout />);
    expect(screen.getByRole("status")).toHaveTextContent("Un instant, on vous reconnecte…");
    await waitFor(() => expect(screen.getByText("Mon compte")).toBeInTheDocument());
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });

  it("a slow renewal is waited for, however long: no /login while the page is still coming", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    refreshSession.mockResolvedValue(true);
    let arrive = () => {};
    const page = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    /** The server's answer, still on the way: suspends inside the refresh transition. */
    function Account() {
      use(page);
      return <p>Mon compte</p>;
    }
    function SlowLayout() {
      const [signedIn, setSignedIn] = useState(false);
      router.refresh.mockImplementation(() => setSignedIn(true));
      return signedIn ? <Account /> : <SessionRefresh next="/account" />;
    }
    renderWithIntl(<SlowLayout />);
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
    await act(async () => arrive());
    await waitFor(() => expect(screen.getByText("Mon compte")).toBeInTheDocument());
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("like Next, the renewed page comes back in its own transition: the gate waits for it, no /login", async () => {
    refreshSession.mockResolvedValue(true);
    let arrive = () => {};
    const page = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    function Account() {
      use(page);
      return <p>Mon compte</p>;
    }
    /** `router.refresh()` returns at once and delivers the server's answer in a transition. */
    function NextLikeLayout() {
      const [signedIn, setSignedIn] = useState(false);
      const [, startRouterTransition] = useTransition();
      router.refresh.mockImplementation(() => startRouterTransition(() => setSignedIn(true)));
      return signedIn ? <Account /> : <SessionRefresh next="/account" />;
    }
    renderWithIntl(<NextLikeLayout />);
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
    await act(async () => arrive());
    await waitFor(() => expect(screen.getByText("Mon compte")).toBeInTheDocument());
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("refused on a private page: to /login with the page as next", async () => {
    refreshSession.mockResolvedValue(false);
    renderWithIntl(<SessionRefresh next="/cart" />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login?next=%2Fcart"));
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("renewed but still not signed in on the server: to /login once the page came back, never a loop", async () => {
    refreshSession.mockResolvedValue(true);
    renderWithIntl(<SessionRefresh next="/shelf" />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login?next=%2Fshelf"));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });

  it("on a public page: renders nothing, refreshes in the background, never redirects", async () => {
    refreshSession.mockResolvedValue(false);
    const { container } = renderWithIntl(<SessionRefresh />);
    expect(container).toBeEmptyDOMElement();
    await waitFor(() => expect(refreshSession).toHaveBeenCalled());
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe("SessionRefresh on the guichet (hidden, story 10-07)", () => {
  beforeEach(() => {
    router.refresh.mockReset();
    router.replace.mockReset();
    refreshSession.mockReset();
    notFound.mockClear();
  });

  it("renewed: the guichet's layout asks again; nothing shown meanwhile, never a word about a session", async () => {
    refreshSession.mockResolvedValue(true);
    function AdminLayout() {
      const [signedIn, setSignedIn] = useState(false);
      router.refresh.mockImplementation(() => setSignedIn(true));
      return signedIn ? <p>Guichet</p> : <SessionRefresh next="/admin" hidden />;
    }
    const { container } = renderWithIntl(<AdminLayout />);
    expect(container).toBeEmptyDOMElement();
    await waitFor(() => expect(screen.getByText("Guichet")).toBeInTheDocument());
    expect(router.replace).not.toHaveBeenCalled();
    expect(notFound).not.toHaveBeenCalled();
  });

  it("refused: the site's 404, never /login?next=/admin", async () => {
    refreshSession.mockResolvedValue(false);
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    class Boundary extends Component<{ children: React.ReactNode }, { failed: string | null }> {
      state = { failed: null as string | null };
      static getDerivedStateFromError(error: Error) {
        return { failed: error.message };
      }
      render() {
        return this.state.failed ? <p>{this.state.failed}</p> : this.props.children;
      }
    }
    renderWithIntl(
      <Boundary>
        <SessionRefresh next="/admin" hidden />
      </Boundary>,
    );
    await waitFor(() => expect(screen.getByText("NEXT_NOT_FOUND")).toBeInTheDocument());
    expect(router.replace).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

import { render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = { refresh: vi.fn(), replace: vi.fn(), push: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const refreshSession = vi.fn<() => Promise<boolean>>();
vi.mock("@/lib/session-client", () => ({ refreshSession: () => refreshSession() }));

const reload = vi.fn();
Object.defineProperty(window, "location", { configurable: true, value: { ...window.location, reload } });

const { AdminSessionRenewal } = await import("@/components/auth/admin-session-renewal");

/**
 * The guichet answers 404 to anyone not signed in, with its status (story 10-07, review 1): the site's 404
 * page then renews once, in the browser, and renders the page again when the session came back.
 */
describe("AdminSessionRenewal (the 404 page of the guichet, story 10-07)", () => {
  let clock = 1_000_000;
  const now = () => clock;

  beforeEach(() => {
    router.refresh.mockReset();
    router.replace.mockReset();
    router.push.mockReset();
    refreshSession.mockReset();
    reload.mockReset();
    window.sessionStorage.clear();
    clock = 1_000_000;
  });

  it("renewed: the page is loaded again, whole (a router refresh keeps the not-found boundary, review 2); it draws nothing", async () => {
    refreshSession.mockResolvedValue(true);
    const { container } = render(<AdminSessionRenewal now={now} />);
    expect(container).toBeEmptyDOMElement();
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(router.refresh).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("refused: the 404 stays, never /login, never a render again", async () => {
    refreshSession.mockResolvedValue(false);
    render(<AdminSessionRenewal now={now} />);
    await waitFor(() => expect(refreshSession).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(reload).not.toHaveBeenCalled();
    expect(router.refresh).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("one try a minute: a renewal the server could not use never loops; a minute later it tries again", async () => {
    refreshSession.mockResolvedValue(true);
    const first = render(<AdminSessionRenewal now={now} />);
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    first.unmount();
    // Loaded again, still the 404 (the session the server could not use): no second renewal.
    clock += 59_000;
    const second = render(<AdminSessionRenewal now={now} />);
    await Promise.resolve();
    expect(refreshSession).toHaveBeenCalledTimes(1);
    second.unmount();
    clock += 2_000;
    render(<AdminSessionRenewal now={now} />);
    await waitFor(() => expect(refreshSession).toHaveBeenCalledTimes(2));
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchWithSession, refreshSession, signOut } from "@/lib/session-client";

const reply = (status: number) => new Response(status === 204 ? null : "{}", { status });

describe("browser session helpers", () => {
  beforeEach(() => vi.useRealTimers());

  it("expired access refreshes once, then retries the call once", async () => {
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(reply(401)) // the call
      .mockResolvedValueOnce(reply(200)) // refresh
      .mockResolvedValueOnce(reply(200)); // the retry
    const res = await fetchWithSession("/api/v1/cart", { method: "GET" }, send);
    expect(res.status).toBe(200);
    expect(send.mock.calls.map(([url]) => url)).toEqual(["/api/v1/cart", "/api/v1/auth/renew", "/api/v1/cart"]);
    expect(send.mock.calls[1]![1]).toMatchObject({ method: "POST", credentials: "same-origin" });
  });

  it("a refused refresh returns the first 401, and never loops", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValueOnce(reply(401)).mockResolvedValueOnce(reply(204));
    const res = await fetchWithSession("/api/v1/cart", undefined, send);
    expect(res.status).toBe(401);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("a second 401 after the retry is the answer: one refresh per call", async () => {
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(reply(401))
      .mockResolvedValueOnce(reply(200))
      .mockResolvedValueOnce(reply(401));
    expect((await fetchWithSession("/api/v1/cart", undefined, send)).status).toBe(401);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("calls of one tab share one refresh", async () => {
    let release!: (r: Response) => void;
    const send = vi.fn<typeof fetch>().mockReturnValue(new Promise((resolve) => (release = resolve)));
    const a = refreshSession(send);
    const b = refreshSession(send);
    release(reply(200));
    expect(await Promise.all([a, b])).toEqual([true, true]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("nothing to renew (204) or a server error is not a renewal", async () => {
    expect(await refreshSession(vi.fn<typeof fetch>().mockResolvedValue(reply(204)))).toBe(false);
    expect(await refreshSession(vi.fn<typeof fetch>().mockResolvedValue(reply(500)))).toBe(false);
  });

  it("an unreachable API is a failed refresh, not a crash", async () => {
    const send = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await refreshSession(send)).toBe(false);
  });

  it("sign-out posts to /api/v1/auth/logout", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(reply(204));
    expect(await signOut(send)).toBe(true);
    expect(send).toHaveBeenCalledWith("/api/v1/auth/logout", { method: "POST", credentials: "same-origin" });
    send.mockRejectedValueOnce(new TypeError("offline"));
    expect(await signOut(send)).toBe(false);
  });
});

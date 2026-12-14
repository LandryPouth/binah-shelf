import { beforeEach, describe, expect, it, vi } from "vitest";
import { removeCover } from "@/lib/edition-covers";
import { adminGateRefusal, fetchWithSession, refreshSession, refusedByAdminGate, signOut } from "@/lib/session-client";
import { removeTitleAlias } from "@/lib/title-aliases";

const reply = (status: number) => new Response(status === 204 ? null : "{}", { status });
const refusal = (status: number, code: string) => new Response(JSON.stringify({ error: { code, message: "…" } }), { status });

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

  it("the guichet's API hides an expired session behind its 404: the same one refresh, then the call again (story 10-07)", async () => {
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(refusal(404, "NOT_FOUND"))
      .mockResolvedValueOnce(reply(200))
      .mockResolvedValueOnce(reply(200));
    expect((await fetchWithSession("/api/v1/admin/ideas", undefined, send)).status).toBe(200);
    expect(send.mock.calls.map(([url]) => url)).toEqual(["/api/v1/admin/ideas", "/api/v1/auth/renew", "/api/v1/admin/ideas"]);
    const codes = vi.fn<typeof fetch>().mockResolvedValueOnce(refusal(404, "NOT_FOUND")).mockResolvedValueOnce(reply(204));
    expect((await fetchWithSession("/api/v1/me/second-factor/verify", { method: "POST" }, codes)).status).toBe(404);
  });

  it("a 404 of the guichet's own (an idea gone) or of another API is the answer: no refresh", async () => {
    const idea = vi.fn<typeof fetch>().mockResolvedValue(refusal(404, "IDEA_NOT_FOUND"));
    expect((await fetchWithSession("/api/v1/admin/ideas/x/read", { method: "POST" }, idea)).status).toBe(404);
    expect(idea).toHaveBeenCalledTimes(1);
    const book = vi.fn<typeof fetch>().mockResolvedValue(refusal(404, "NOT_FOUND"));
    expect((await fetchWithSession("/api/v1/administrators", undefined, book)).status).toBe(404);
    expect(book).toHaveBeenCalledTimes(1);
  });

  it("the guichet's gate refused: the unknown route's 404, the second factor asked, or signed out; not a 404 of its own", async () => {
    expect(await refusedByAdminGate(refusal(404, "NOT_FOUND"))).toBe(true);
    expect(await refusedByAdminGate(refusal(403, "SECOND_FACTOR_REQUIRED"))).toBe(true);
    expect(await refusedByAdminGate(reply(401))).toBe(true);
    expect(await refusedByAdminGate(refusal(404, "IDEA_NOT_FOUND"))).toBe(false);
    expect(await refusedByAdminGate(refusal(403, "FORBIDDEN"))).toBe(false);
    expect(await refusedByAdminGate(reply(500))).toBe(false);
    // The body stays readable for the caller.
    const res = refusal(404, "NOT_FOUND");
    await refusedByAdminGate(res);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("NOT_FOUND");
  });

  it("an admin action outside the guichet tells the second factor asked from a session gone (story 10-07, review 1)", async () => {
    expect(await adminGateRefusal(refusal(403, "SECOND_FACTOR_REQUIRED"))).toBe("secondFactor");
    expect(await adminGateRefusal(refusal(404, "NOT_FOUND"))).toBe("signedOut");
    expect(await adminGateRefusal(reply(401))).toBe("signedOut");
    expect(await adminGateRefusal(refusal(404, "ALIAS_NOT_FOUND"))).toBeNull();
    expect(await adminGateRefusal(refusal(403, "FORBIDDEN"))).toBeNull();
    expect(await adminGateRefusal(reply(500))).toBeNull();
  });

  describe("« Retirer ce titre » and « Retirer cette couverture » under the guichet's gate (story 10-07, review 1)", () => {
    /** The API's answer to the DELETE; the renewal finds nothing to renew (204), so the first answer comes back. */
    const api = (answer: () => Response) =>
      vi.fn<typeof fetch>(async (input) => (String(input).endsWith("/auth/renew") ? reply(204) : answer()));

    it("a title already gone (404 ALIAS_NOT_FOUND) is removed; the gate's 404 never is", async () => {
      expect(await removeTitleAlias("a1", api(() => reply(204)))).toEqual({ ok: true });
      expect(await removeTitleAlias("a1", api(() => refusal(404, "ALIAS_NOT_FOUND")))).toEqual({ ok: true });
      expect(await removeTitleAlias("a1", api(() => refusal(404, "NOT_FOUND")))).toEqual({ ok: false, error: "signedOut" });
      expect(await removeTitleAlias("a1", api(() => refusal(403, "SECOND_FACTOR_REQUIRED")))).toEqual({ ok: false, error: "secondFactor" });
      expect(await removeTitleAlias("a1", api(() => reply(500)))).toEqual({ ok: false, error: "failed" });
    });

    it("the cover's removal says the same", async () => {
      expect(await removeCover("e1", api(() => reply(204)))).toEqual({ ok: true });
      expect(await removeCover("e1", api(() => refusal(404, "NOT_FOUND")))).toEqual({ ok: false, error: "signedOut" });
      expect(await removeCover("e1", api(() => refusal(403, "SECOND_FACTOR_REQUIRED")))).toEqual({ ok: false, error: "secondFactor" });
      expect(await removeCover("e1", api(() => refusal(404, "EDITION_NOT_FOUND")))).toEqual({ ok: false, error: "failed" });
    });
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

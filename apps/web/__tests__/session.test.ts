import { beforeEach, describe, expect, it, vi } from "vitest";

let jar = new Map<string, string>();
let requestHeaders = new Headers();
vi.mock("next/headers", () => ({
  cookies: async () => ({ has: (name: string) => jar.has(name) }),
  headers: async () => requestHeaders,
}));
const GET = vi.fn();
vi.mock("@/lib/api", () => ({ visitorApi: async () => ({ GET }) }));
const redirect = vi.fn((to: string) => {
  throw new Error(`redirect:${to}`);
});
vi.mock("next/navigation", () => ({ redirect }));

const { getSessionUser, requireSession, canRefreshSession } = await import("@/lib/session");

describe("getSessionUser", () => {
  beforeEach(() => {
    GET.mockReset();
    jar = new Map();
  });

  it("a visitor without an access cookie costs the API nothing", async () => {
    expect(await getSessionUser()).toBeNull();
    expect(GET).not.toHaveBeenCalled();
  });

  it("with the cookie, asks /v1/auth/me; an unreachable API reads as signed out", async () => {
    jar.set("access_token", "x");
    GET.mockResolvedValueOnce({ data: { id: "u1", name: "Aïcha" } });
    expect(await getSessionUser()).toEqual({ id: "u1", name: "Aïcha" });
    expect(GET).toHaveBeenCalledWith("/v1/auth/me", { cache: "no-store" });
    GET.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    expect(await getSessionUser()).toBeNull();
  });
});

describe("private pages (requireSession)", () => {
  const reader = { id: "u1", name: "Aïcha", email: "a@b.c", role: "READER", emailVerified: false };

  beforeEach(() => {
    GET.mockReset();
    redirect.mockClear();
    jar = new Map();
    requestHeaders = new Headers();
  });

  it("private page redirects with next: signed out, no session hint, straight to /login", async () => {
    requestHeaders.set("x-binah-path", "/cart");
    await expect(requireSession("/cart")).rejects.toThrow("redirect:/login?next=%2Fcart");
    expect(GET).not.toHaveBeenCalled();
  });

  it("next keeps the exact page and its query, and only under the guarded section", async () => {
    requestHeaders.set("x-binah-path", "/account/orders?tab=open");
    await expect(requireSession("/account")).rejects.toThrow("redirect:/login?next=%2Faccount%2Forders%3Ftab%3Dopen");
    requestHeaders.set("x-binah-path", "/accounting");
    await expect(requireSession("/account")).rejects.toThrow("redirect:/login?next=%2Faccount");
    requestHeaders.set("x-binah-path", "//evil.example/cart");
    await expect(requireSession("/cart")).rejects.toThrow("redirect:/login?next=%2Fcart");
    requestHeaders.delete("x-binah-path");
    await expect(requireSession("/shelf")).rejects.toThrow("redirect:/login?next=%2Fshelf");
  });

  it("expired access refreshes once: with the session hint, the page asks the browser to refresh instead of redirecting", async () => {
    jar.set("signed_in", "1");
    requestHeaders.set("x-binah-path", "/account");
    expect(await requireSession("/account")).toEqual({ user: null, next: "/account" });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("signed in: the reader, no redirect", async () => {
    jar.set("access_token", "x");
    GET.mockResolvedValueOnce({ data: reader });
    expect(await requireSession("/cart")).toEqual({ user: reader });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("a public page tries a background refresh only with the hint and no reader", async () => {
    expect(await canRefreshSession(null)).toBe(false);
    jar.set("signed_in", "1");
    expect(await canRefreshSession(null)).toBe(true);
    expect(await canRefreshSession(reader as never)).toBe(false);
  });
});

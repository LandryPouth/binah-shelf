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

const { getSessionUser, requireSession, requireRole, canRefreshSession } = await import("@/lib/session");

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
    // An order's page (story 07-01, review round 1): signing in brings the reader back to that order.
    requestHeaders.set("x-binah-path", "/orders/BNH-1112-0001");
    await expect(requireSession("/orders")).rejects.toThrow("redirect:/login?next=%2Forders%2FBNH-1112-0001");
  });

  it("en guard keeps /en: signed out on /en/account, to /en/login with the English page as next (story 12-01)", async () => {
    requestHeaders.set("x-binah-path", "/en/account");
    await expect(requireSession("/account")).rejects.toThrow("redirect:/en/login?next=%2Fen%2Faccount");
    requestHeaders.set("x-binah-path", "/en/account/orders?tab=open");
    await expect(requireSession("/account")).rejects.toThrow("redirect:/en/login?next=%2Fen%2Faccount%2Forders%3Ftab%3Dopen");
    // Not under the section: the section itself, in the page's language.
    requestHeaders.set("x-binah-path", "/en/accounting");
    await expect(requireSession("/account")).rejects.toThrow("redirect:/en/login?next=%2Fen%2Faccount");
    requestHeaders.set("x-binah-path", "/fr/cart");
    await expect(requireSession("/cart")).rejects.toThrow("redirect:/fr/login?next=%2Ffr%2Fcart");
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

describe("seller and admin spaces (requireRole)", () => {
  const as = (role: string) => ({ id: "u1", name: "Aïcha", email: "a@b.c", role, emailVerified: true });
  const SELLER_SPACE = ["SELLER", "ADMIN"] as const;

  beforeEach(() => {
    GET.mockReset();
    redirect.mockClear();
    jar = new Map();
    requestHeaders = new Headers();
  });

  it("a reader is forbidden, not redirected: no loop through /login", async () => {
    jar.set("access_token", "x");
    GET.mockResolvedValueOnce({ data: as("READER") });
    expect(await requireRole("/seller", SELLER_SPACE)).toEqual({ kind: "forbidden", user: as("READER") });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("a seller and an admin enter the seller space; only an admin enters the admin one", async () => {
    jar.set("access_token", "x");
    GET.mockResolvedValueOnce({ data: as("SELLER") });
    expect((await requireRole("/seller", SELLER_SPACE)).kind).toBe("allowed");
    GET.mockResolvedValueOnce({ data: as("ADMIN") });
    expect((await requireRole("/seller", SELLER_SPACE)).kind).toBe("allowed");
    GET.mockResolvedValueOnce({ data: as("SELLER") });
    expect((await requireRole("/admin", ["ADMIN"])).kind).toBe("forbidden");
  });

  it("an admin whose address is not confirmed holds no role power, as on the API (story 02-04)", async () => {
    jar.set("access_token", "x");
    const unconfirmed = { ...as("ADMIN"), emailVerified: false };
    GET.mockResolvedValueOnce({ data: unconfirmed });
    expect(await requireRole("/admin", ["ADMIN"])).toEqual({ kind: "forbidden", user: unconfirmed });
    GET.mockResolvedValueOnce({ data: unconfirmed });
    expect((await requireRole("/seller", SELLER_SPACE)).kind).toBe("forbidden");
    GET.mockResolvedValueOnce({ data: { ...as("SELLER"), emailVerified: false } });
    expect((await requireRole("/seller", SELLER_SPACE)).kind).toBe("allowed");
  });

  it("signed out: /login?next=<the page>, or a refresh when the session hint is there", async () => {
    requestHeaders.set("x-binah-path", "/seller/stock");
    await expect(requireRole("/seller", SELLER_SPACE)).rejects.toThrow("redirect:/login?next=%2Fseller%2Fstock");
    jar.set("signed_in", "1");
    expect(await requireRole("/seller", SELLER_SPACE)).toEqual({ kind: "refresh", next: "/seller/stock" });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.fn((to: string) => {
  throw new Error(`redirect:${to}`);
});
const getSessionUser = vi.fn();
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/session", () => ({ getSessionUser }));

const { toAuthModal } = await import("@/lib/auth-redirect");
const go = (modal: "login" | "signup", next?: string) => toAuthModal(modal, Promise.resolve(next === undefined ? {} : { next }));

describe("/login and /signup", () => {
  beforeEach(() => {
    redirect.mockClear();
    getSessionUser.mockReset();
  });

  it("signed out: the home page with the modal open, a same-site next kept", async () => {
    getSessionUser.mockResolvedValue(null);
    await expect(go("login", "/cart")).rejects.toThrow("redirect:/?modal=login&next=%2Fcart");
    await expect(go("signup")).rejects.toThrow("redirect:/?modal=signup");
    await expect(go("login", "https://evil.example")).rejects.toThrow("redirect:/?modal=login");
  });

  it("a Google or Facebook sign-in sent back keeps its reason; anything else is dropped", async () => {
    getSessionUser.mockResolvedValue(null);
    const back = (query: Record<string, string>) => toAuthModal("login", Promise.resolve(query));
    await expect(back({ next: "/cart", social: "failed", social_provider: "google" })).rejects.toThrow(
      "redirect:/?modal=login&next=%2Fcart&social=failed&social_provider=google",
    );
    await expect(back({ social: "<b>", social_provider: "google" })).rejects.toThrow("redirect:/?modal=login");
    await expect(back({ social: "failed", social_provider: "myspace" })).rejects.toThrow("redirect:/?modal=login");
  });

  it("in a language: /en/login opens the modal on /en, next kept as is (story 12-01)", async () => {
    getSessionUser.mockResolvedValue(null);
    const goIn = (modal: "login" | "signup", locale: string, next?: string) =>
      toAuthModal(modal, Promise.resolve(next === undefined ? {} : { next }), locale);
    await expect(goIn("login", "en", "/en/account")).rejects.toThrow("redirect:/en?modal=login&next=%2Fen%2Faccount");
    await expect(goIn("signup", "fr")).rejects.toThrow("redirect:/fr?modal=signup");
    // The home in a language is no next; a sign-in page as next is refused.
    await expect(goIn("login", "en", "/en")).rejects.toThrow("redirect:/en?modal=login");
    await expect(goIn("login", "en", "/en/login")).rejects.toThrow("redirect:/en?modal=login");
    getSessionUser.mockResolvedValue({ id: "u1", name: "Aïcha", email: "a@b.c", role: "READER", emailVerified: true });
    await expect(goIn("login", "en")).rejects.toThrow("redirect:/en");
    await expect(goIn("login", "en", "/en/cart")).rejects.toThrow("redirect:/en/cart");
  });

  it("already signed in: straight to next, never the form", async () => {
    getSessionUser.mockResolvedValue({ id: "u1", name: "Aïcha", email: "a@b.c", role: "READER", emailVerified: false });
    await expect(go("login", "/cart")).rejects.toThrow("redirect:/cart");
    await expect(go("signup", "//evil.example")).rejects.toThrow("redirect:/");
  });
});

// @vitest-environment node
import { describe, expect, it } from "vitest";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import nextConfig from "../next.config";
import { config, proxy } from "../proxy";
import { routes } from "@/lib/navigation";
import { accountLocaleOfToken, localeOfAcceptLanguage, localeOfPath, pickLocale, withLocale, withoutLocale } from "@/lib/locale";

/** An unsigned token whose payload carries `claims`: the proxy only reads the `locale` claim. */
const tokenWith = (claims: object) =>
  `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;

function open(path: string, { cookie, account, acceptLanguage }: { cookie?: string; account?: string; acceptLanguage?: string } = {}) {
  const cookies = [cookie && `NEXT_LOCALE=${cookie}`, account && `access_token=${tokenWith({ sub: "u", locale: account })}`].filter(Boolean);
  const headers: Record<string, string> = {};
  if (cookies.length) headers.cookie = cookies.join("; ");
  if (acceptLanguage) headers["accept-language"] = acceptLanguage;
  return proxy(new NextRequest(`http://localhost${path}`, { headers }));
}

/** Where a response redirects, as a path and query of this site. */
const redirectedTo = (response: Response) => {
  const location = response.headers.get("location");
  if (!location) return null;
  const url = new URL(location);
  return url.pathname + url.search;
};

describe("locale routing (story 12-01)", () => {
  it("accept-language en redirects to /en: a visitor without cookie opening /", () => {
    const response = open("/", { acceptLanguage: "en-GB,en;q=0.9,fr;q=0.5" });
    expect(response.status).toBe(307);
    expect(redirectedTo(response)).toBe("/en");
  });

  it("every unprefixed route redirects under /fr with its query", () => {
    for (const path of Object.values(routes)) {
      const response = open(`${path}?from=mail&token=abc`);
      const bare = path === "/" ? "" : path;
      expect(redirectedTo(response), path).toBe(`/fr${bare}?from=mail&token=abc`);
    }
    // A page of a dynamic route, an old emailed link.
    expect(redirectedTo(open("/books/les-impatientes"))).toBe("/fr/books/les-impatientes");
    expect(redirectedTo(open("/confirm-email?token=t0k"))).toBe("/fr/confirm-email?token=t0k");
    // A bot without Accept-Language gets French.
    expect(redirectedTo(open("/search"))).toBe("/fr/search");
  });

  it("cookie beats account beats accept-language beats fr", () => {
    // Each signal alone.
    expect(redirectedTo(open("/cart", { cookie: "en" }))).toBe("/en/cart");
    expect(redirectedTo(open("/cart", { account: "en" }))).toBe("/en/cart");
    expect(redirectedTo(open("/cart", { acceptLanguage: "en" }))).toBe("/en/cart");
    expect(redirectedTo(open("/cart"))).toBe("/fr/cart");
    // In pairs: the first present wins.
    expect(redirectedTo(open("/cart", { cookie: "en", account: "fr" }))).toBe("/en/cart");
    expect(redirectedTo(open("/cart", { cookie: "fr", account: "en" }))).toBe("/fr/cart");
    expect(redirectedTo(open("/cart", { account: "en", acceptLanguage: "fr" }))).toBe("/en/cart");
    expect(redirectedTo(open("/cart", { account: "fr", acceptLanguage: "en" }))).toBe("/fr/cart");
    expect(redirectedTo(open("/cart", { cookie: "en", acceptLanguage: "fr" }))).toBe("/en/cart");
    // A cookie or a claim that is not a language of the site is no signal.
    expect(redirectedTo(open("/cart", { cookie: "de", account: "xx", acceptLanguage: "en" }))).toBe("/en/cart");
  });

  it("a prefixed page is served, not redirected, and learns its own address (a forged one replaced)", () => {
    for (const path of ["/fr", "/en", "/fr/books/x", "/en/account?tab=1"]) {
      const response = proxy(new NextRequest(`http://localhost${path}`, { headers: { "x-binah-path": "//evil.example", "accept-language": "en" } }));
      expect(redirectedTo(response), path).toBeNull();
      expect(response.headers.get("x-middleware-request-x-binah-path")).toBe(path);
    }
  });

  it("an English account opening a shared /fr link stays French", () => {
    expect(redirectedTo(open("/fr/books/x", { cookie: "en", account: "en", acceptLanguage: "en" }))).toBeNull();
  });

  it("the proxy runs on every page, never on Next's files, static files or webhooks", () => {
    for (const url of ["/", "/fr", "/en/books/x", "/account", "/books/les-impatientes", "/api/v1/auth/login"])
      expect(unstable_doesMiddlewareMatch({ config, nextConfig, url }), url).toBe(true);
    for (const url of ["/_next/static/chunk.js", "/icon.svg", "/apple-icon.png", "/webhooks/whatsapp"])
      expect(unstable_doesMiddlewareMatch({ config, nextConfig, url }), url).toBe(false);
  });

  it("the language redirect is never kept by a shared cache: it depends on the visitor (review 12-01 round 3)", () => {
    const response = open("/cart", { cookie: "en" });
    expect(redirectedTo(response)).toBe("/en/cart");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toBe("Cookie, Accept-Language");
  });

  it("the API rewrite is never redirected by language", () => {
    const response = open("/api/v1/auth/me", { cookie: "en" });
    expect(redirectedTo(response)).toBeNull();
  });
});

describe("lib/locale", () => {
  it("reads and changes a path's prefix, query kept", () => {
    expect(localeOfPath("/en/books/x")).toBe("en");
    expect(localeOfPath("/fr")).toBe("fr");
    expect(localeOfPath("/english")).toBeUndefined();
    expect(localeOfPath("/books")).toBeUndefined();
    expect(withoutLocale("/en/account?x=1")).toBe("/account?x=1");
    expect(withoutLocale("/en")).toBe("/");
    expect(withoutLocale("/en?modal=login")).toBe("/?modal=login");
    expect(withoutLocale("/english")).toBe("/english");
    expect(withLocale("/", "en")).toBe("/en");
    expect(withLocale("/?modal=login", "en")).toBe("/en?modal=login");
    expect(withLocale("/fr/search?q=a", "en")).toBe("/en/search?q=a");
    expect(withLocale("/search", "fr")).toBe("/fr/search");
  });

  it("weighs Accept-Language", () => {
    expect(localeOfAcceptLanguage("de-DE,en;q=0.8,fr;q=0.9")).toBe("fr");
    expect(localeOfAcceptLanguage("de-DE")).toBeUndefined();
    expect(localeOfAcceptLanguage("en;q=0,fr;q=0.1")).toBe("fr");
    expect(localeOfAcceptLanguage(null)).toBeUndefined();
    expect(pickLocale({})).toBe("fr");
  });

  it("reads the account's language from its token, nothing from a broken one", () => {
    expect(accountLocaleOfToken(tokenWith({ locale: "en" }))).toBe("en");
    expect(accountLocaleOfToken(tokenWith({ locale: "de" }))).toBeUndefined();
    expect(accountLocaleOfToken(tokenWith({}))).toBeUndefined();
    expect(accountLocaleOfToken("not-a-token")).toBeUndefined();
    expect(accountLocaleOfToken("a.%%%.b")).toBeUndefined();
    expect(accountLocaleOfToken(undefined)).toBeUndefined();
  });
});

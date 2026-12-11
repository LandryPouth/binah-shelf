import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import nextConfig from "../next.config";
import { NextRequest } from "next/server";
import { config, proxy } from "../proxy";
import { edgeHeaders, visitorAddress } from "@/lib/edge";

describe("naming the visitor to the API", () => {
  it("reads the platform's address, x-real-ip first", () => {
    expect(visitorAddress(new Headers({ "x-real-ip": "41.202.1.7", "x-forwarded-for": "9.9.9.9" }))).toBe("41.202.1.7");
    expect(visitorAddress(new Headers({ "x-forwarded-for": "41.202.1.7, 10.0.0.1" }))).toBe("41.202.1.7");
    expect(visitorAddress(new Headers())).toBeNull();
  });

  it("replaces whatever the browser sent under the API's header names", () => {
    const forged = new Headers({ "x-real-ip": "41.202.1.7", "x-binah-client-ip": "6.6.6.6", "x-binah-edge": "guess" });
    const named = edgeHeaders(forged, "s3cret");
    expect(named.get("x-binah-client-ip")).toBe("41.202.1.7");
    expect(named.get("x-binah-edge")).toBe("s3cret");
  });

  it("without the shared secret, names no one and drops the forged headers", () => {
    const named = edgeHeaders(new Headers({ "x-real-ip": "41.202.1.7", "x-binah-client-ip": "6.6.6.6" }), undefined);
    expect(named.has("x-binah-client-ip")).toBe(false);
    expect(named.has("x-binah-edge")).toBe(false);
  });

  it("in production, only Vercel's headers are believed", () => {
    const sent = new Headers({ "x-real-ip": "41.202.1.7" });
    expect(visitorAddress(sent, { NODE_ENV: "production" })).toBeNull();
    expect(visitorAddress(sent, { NODE_ENV: "production", VERCEL: "1" })).toBe("41.202.1.7");
    expect(edgeHeaders(sent, "s3cret", { NODE_ENV: "production" }).has("x-binah-client-ip")).toBe(false);
  });

  it("the proxy sees every path the rewrite forwards to the API", async () => {
    expect(nextConfig.experimental?.caseSensitiveRoutes).toBe(true);
    for (const url of ["/api/v1/auth/login", "/api/v1/books?page=2"])
      expect(unstable_doesMiddlewareMatch({ config, nextConfig, url })).toBe(true);
    // Since story 12-01 the proxy runs on every page too (its language), never on Next's files.
    expect(unstable_doesMiddlewareMatch({ config, nextConfig, url: "/_next/static/x.js" })).toBe(false);
  });

  it("a private page learns its own address, language prefix included; a forged one is replaced", () => {
    for (const url of ["/fr/account", "/en/account/orders", "/fr/cart", "/fr/shelf", "/fr/sell/onboarding", "/fr/seller", "/en/seller/books?x=1", "/fr/admin"])
      expect(unstable_doesMiddlewareMatch({ config, nextConfig, url })).toBe(true);
    // What stays outside: Next's own files, Vercel's, webhooks and any file with an extension.
    for (const url of ["/_next/image?url=x", "/_vercel/insights/script.js", "/webhooks/whatsapp", "/favicon.ico", "/robots.txt"])
      expect(unstable_doesMiddlewareMatch({ config, nextConfig, url })).toBe(false);

    const request = new NextRequest("http://localhost/fr/cart?coupon=1", { headers: { "x-binah-path": "//evil.example" } });
    const forwarded = proxy(request).headers.get("x-middleware-request-x-binah-path");
    expect(forwarded).toBe("/fr/cart?coupon=1");
  });

  it("a page whose address holds a dot still goes through the proxy: its forged address is replaced (review 12-01)", () => {
    for (const url of ["/fr/seller/books/a.b", "/en/books/vol.2", "/fr/admin/x.y"])
      expect(unstable_doesMiddlewareMatch({ config, nextConfig, url })).toBe(true);
    // Files of `public/` stay outside, in any folder.
    for (const url of ["/brand/binah-shelf-icon-48.png", "/providers/google.svg", "/seed/listings/a.jpg"])
      expect(unstable_doesMiddlewareMatch({ config, nextConfig, url })).toBe(false);
    const request = new NextRequest("http://localhost/fr/seller/books/a.b", { headers: { "x-binah-path": "//evil.example" } });
    expect(proxy(request).headers.get("x-middleware-request-x-binah-path")).toBe("/fr/seller/books/a.b");
  });

  it("a page with a broken %-encoding still never forwards a forged address (review 12-01 round 3)", () => {
    // next-intl answers such a path with a bare `next()`, which would forward the browser's own headers.
    const request = new NextRequest("http://localhost/fr/account/%E0%A4%A", { headers: { "x-binah-path": "//evil.example" } });
    const response = proxy(request);
    expect(response.headers.get("x-middleware-request-x-binah-path")).toBe("/fr/account/%E0%A4%A");
    expect(response.headers.get("x-middleware-override-headers")).toContain("x-binah-path");
  });

  it("only the folders /api/ and /webhooks/ are skipped, not every path that starts with those words", () => {
    for (const url of ["/apiary", "/webhooksx"]) expect(unstable_doesMiddlewareMatch({ config, nextConfig, url })).toBe(true);
    for (const url of ["/api/health", "/webhooks/whatsapp"]) expect(unstable_doesMiddlewareMatch({ config, nextConfig, url })).toBe(false);
  });

  it("no public file lives under /fr/ or /en/: the proxy would take it for a page (review 12-01 round 2)", () => {
    // The matcher sends every path under /fr/ and /en/ through the proxy, dots included.
    expect(unstable_doesMiddlewareMatch({ config, nextConfig, url: "/fr/logo.png" })).toBe(true);
    for (const folder of ["fr", "en"]) expect(existsSync(path.join(process.cwd(), "public", folder))).toBe(false);
  });
});

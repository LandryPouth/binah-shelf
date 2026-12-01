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
    expect(unstable_doesMiddlewareMatch({ config, nextConfig, url: "/books/les-impatientes" })).toBe(false);
  });

  it("a private page learns its own address; a forged one is replaced", () => {
    for (const url of ["/account", "/account/orders", "/cart", "/shelf", "/sell/onboarding", "/seller", "/seller/stock?x=1", "/admin"])
      expect(unstable_doesMiddlewareMatch({ config, nextConfig, url })).toBe(true);
    for (const url of ["/", "/accounting", "/books/les-impatientes", "/sell", "/sellers", "/administration"])
      expect(unstable_doesMiddlewareMatch({ config, nextConfig, url })).toBe(false);

    const request = new NextRequest("http://localhost/cart?coupon=1", { headers: { "x-binah-path": "//evil.example" } });
    const forwarded = proxy(request).headers.get("x-middleware-request-x-binah-path");
    expect(forwarded).toBe("/cart?coupon=1");
  });
});

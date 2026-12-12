import { describe, expect, it } from "vitest";
import { robotsFor } from "@/app/robots";

describe("/robots.txt (story 14-06)", () => {
  it("a preview deployment, or no deployment at all, disallows everything", () => {
    for (const env of [{ VERCEL_ENV: "preview" }, { VERCEL_ENV: "development" }, {}]) {
      expect(robotsFor({ NEXT_PUBLIC_SITE_URL: "https://binah.example", ...env })).toEqual({ rules: { userAgent: "*", disallow: "/" } });
    }
  });

  it("production lists the private paths in both locales and the sitemap", () => {
    const robots = robotsFor({ VERCEL_ENV: "production", NEXT_PUBLIC_SITE_URL: "https://binah.example/" });
    expect(robots.sitemap).toBe("https://binah.example/sitemap.xml");
    const rules = robots.rules as { allow: string; disallow: string[] };
    expect(rules.allow).toBe("/");
    for (const path of ["account", "cart", "checkout", "orders", "seller", "admin"])
      for (const locale of ["fr", "en"]) expect(rules.disallow).toContain(`/${locale}/${path}`);
    expect(rules.disallow).toContain("/api/");
    // The public pages stay open.
    expect(rules.disallow.some((path) => /books|stores|search/.test(path))).toBe(false);
  });

  it("production with no site URL fails loudly rather than pointing at localhost", () => {
    expect(() => robotsFor({ VERCEL_ENV: "production" })).toThrow(/NEXT_PUBLIC_SITE_URL/);
  });
});

// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { unstable_doesMiddlewareMatch, unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import nextConfig from "../next.config";
import { config, proxy } from "../proxy";
import {
  contentSecurityPolicy,
  CSP_HEADER,
  CSP_REPORT_ONLY_HEADER,
  cspHeaderName,
  newNonce,
  FALLBACK_CSP,
  PERMISSIONS_POLICY,
  PROXY_SKIPPED_FILES,
  PROXY_SKIPPED_FOLDERS,
  securityHeaderRules,
  sentryIngestOrigin,
  staticSecurityHeaders,
} from "@/lib/security-headers";
import { securityContactProblem } from "@/lib/security-contact";
import { FALLBACK_SECURITY_CONTACT, securityTxt } from "@/lib/security-txt";

/** The policy as directive → sources. */
function directives(policy: string): Map<string, string[]> {
  return new Map(
    policy
      .split(";")
      .map((part) => part.trim().split(/\s+/))
      .filter((parts) => parts[0])
      .map(([name, ...sources]) => [name ?? "", sources]),
  );
}

describe("the page's Content-Security-Policy (story 13-02)", () => {
  const policy = directives(contentSecurityPolicy("abc123", { https: true, enforced: true }, { NEXT_PUBLIC_SENTRY_DSN: "https://k@o1.ingest.de.sentry.io/42" }));

  it("runs only the scripts carrying this request's nonce, never inline or eval", () => {
    expect(policy.get("script-src")).toEqual(["'self'", "'nonce-abc123'", "'strict-dynamic'"]);
    const all = [...policy.values()].flat();
    expect(all).not.toContain("'unsafe-eval'");
    expect(policy.get("script-src")).not.toContain("'unsafe-inline'");
  });

  it("lets nothing frame a page, and loads no plugin", () => {
    expect(policy.get("frame-ancestors")).toEqual(["'none'"]);
    expect(policy.get("object-src")).toEqual(["'none'"]);
    expect(policy.get("base-uri")).toEqual(["'self'"]);
    expect(policy.get("form-action")).toEqual(["'self'"]);
  });

  it("allows only the site, Cloudinary and Sentry's EU ingest to be reached", () => {
    expect(policy.get("default-src")).toEqual(["'self'"]);
    expect(policy.get("img-src")).toEqual(["'self'", "data:", "blob:", "https://res.cloudinary.com"]);
    expect(policy.get("connect-src")).toEqual(["'self'", "https://api.cloudinary.com", "https://o1.ingest.de.sentry.io"]);
    expect(policy.get("font-src")).toEqual(["'self'"]);
  });

  it("upgrades insecure requests on https only (a plain-http local check keeps its assets)", () => {
    expect(policy.has("upgrade-insecure-requests")).toBe(true);
    expect(directives(contentSecurityPolicy("n", { https: false, enforced: true }, {})).has("upgrade-insecure-requests")).toBe(false);
  });

  // A browser ignores the directive in a report-only policy and says so as a console error on every page.
  it("leaves the upgrade out of a report-only policy", () => {
    expect(directives(contentSecurityPolicy("n", { https: true, enforced: false }, {})).has("upgrade-insecure-requests")).toBe(false);
  });

  it("reaches Sentry only with an https DSN", () => {
    expect(sentryIngestOrigin({})).toBeNull();
    expect(sentryIngestOrigin({ NEXT_PUBLIC_SENTRY_DSN: "not a url" })).toBeNull();
    expect(sentryIngestOrigin({ NEXT_PUBLIC_SENTRY_DSN: "http://k@sentry.local/1" })).toBeNull();
    expect(directives(contentSecurityPolicy("n", { https: true, enforced: true }, {})).get("connect-src")).toEqual(["'self'", "https://api.cloudinary.com"]);
  });

  it("is a fresh, unguessable nonce on every call", () => {
    const nonces = new Set(Array.from({ length: 200 }, () => newNonce()));
    expect(nonces.size).toBe(200);
    for (const nonce of nonces) expect(atob(nonce)).toHaveLength(16);
  });

  it("is absent in development, report-only by default, enforced only with CSP_ENFORCE=true", () => {
    expect(cspHeaderName({ NODE_ENV: "development" })).toBeNull();
    expect(cspHeaderName({ NODE_ENV: "development", CSP_ENFORCE: "true" })).toBeNull();
    expect(cspHeaderName({ NODE_ENV: "production" })).toBe(CSP_REPORT_ONLY_HEADER);
    expect(cspHeaderName({ NODE_ENV: "production", CSP_ENFORCE: "false" })).toBe(CSP_REPORT_ONLY_HEADER);
    expect(cspHeaderName({ NODE_ENV: "production", CSP_ENFORCE: "yes" })).toBe(CSP_REPORT_ONLY_HEADER);
    expect(cspHeaderName({ NODE_ENV: "production", CSP_ENFORCE: "true" })).toBe(CSP_HEADER);
  });
});

describe("the proxy stamps each page with its policy (story 13-02)", () => {
  afterEach(() => vi.unstubAllEnvs());

  const page = (url: string, headers: Record<string, string> = {}) => proxy(new NextRequest(url, { headers }));
  /** What the page itself receives: the request headers the proxy forwards. */
  const forwarded = (response: Response, name: string) => response.headers.get(`x-middleware-request-${name}`);

  it("in production with CSP_ENFORCE=true, the page and the browser get the same policy, with a nonce per request", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CSP_ENFORCE", "true");
    const first = page("https://binah.cm/fr");
    const second = page("https://binah.cm/fr");
    const policy = first.headers.get(CSP_HEADER) ?? "";
    expect(policy).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]{24}' 'strict-dynamic'/);
    expect(policy).toContain("frame-ancestors 'none'");
    expect(forwarded(first, "content-security-policy")).toBe(policy);
    const nonce = forwarded(first, "x-nonce");
    expect(policy).toContain(`'nonce-${nonce}'`);
    expect(second.headers.get(CSP_HEADER)).not.toBe(policy);
    expect(first.headers.get(CSP_REPORT_ONLY_HEADER)).toBeNull();
  });

  it("without CSP_ENFORCE (a preview), the policy is report-only", () => {
    vi.stubEnv("NODE_ENV", "production");
    const response = page("https://preview.binah.cm/en/search?q=x");
    expect(response.headers.get(CSP_REPORT_ONLY_HEADER)).toMatch(/'nonce-/);
    expect(response.headers.get(CSP_REPORT_ONLY_HEADER)).not.toContain("upgrade-insecure-requests");
    expect(response.headers.get(CSP_HEADER)).toBeNull();
  });

  it("a nonce or a policy the browser sends never reaches the page", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CSP_ENFORCE", "true");
    const response = page("https://binah.cm/fr", { "x-nonce": "forged", "content-security-policy": "script-src *" });
    expect(forwarded(response, "x-nonce")).not.toBe("forged");
    expect(forwarded(response, "content-security-policy")).not.toContain("script-src *");
  });

  it("in development, no policy at all (Next's overlay and hot reload keep working)", () => {
    vi.stubEnv("NODE_ENV", "development");
    const response = page("http://localhost:3000/fr");
    expect(response.headers.get(CSP_HEADER)).toBeNull();
    expect(response.headers.get(CSP_REPORT_ONLY_HEADER)).toBeNull();
    expect(forwarded(response, "x-nonce")).toBeNull();
  });

  it("the API rewrite and the language redirect carry no page policy", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CSP_ENFORCE", "true");
    expect(page("https://binah.cm/api/v1/books").headers.get(CSP_HEADER)).toBeNull();
    const redirect = page("https://binah.cm/");
    expect(redirect.status).toBe(307);
    expect(redirect.headers.get(CSP_HEADER)).toBeNull();
  });
});

describe("the fixed headers of every answer (story 13-02)", () => {
  const value = (headers: { key: string; value: string }[], key: string) => headers.find((header) => header.key === key)?.value;

  it("outside development: HSTS a year with subdomains, nosniff, DENY, the referrer policy; no CSP on every path", () => {
    const headers = staticSecurityHeaders({ NODE_ENV: "production" });
    expect(value(headers, "Strict-Transport-Security")).toBe("max-age=31536000; includeSubDomains");
    expect(value(headers, "X-Content-Type-Options")).toBe("nosniff");
    expect(value(headers, "X-Frame-Options")).toBe("DENY");
    expect(value(headers, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(value(headers, "Permissions-Policy")).toBe(PERMISSIONS_POLICY);
    // Never beside a page's own policy: the minimal one has a rule of its own, for the paths the proxy skips.
    expect(value(headers, "Content-Security-Policy")).toBeUndefined();
    expect(FALLBACK_CSP).toBe("frame-ancestors 'none'; object-src 'none'; base-uri 'self'");
    expect(PERMISSIONS_POLICY).toMatch(/geolocation=\(\)/);
    expect(PERMISSIONS_POLICY).toMatch(/microphone=\(\)/);
  });

  it("in development, no HSTS (localhost over plain http) and no CSP", () => {
    const headers = staticSecurityHeaders({ NODE_ENV: "development" });
    expect(value(headers, "Strict-Transport-Security")).toBeUndefined();
    expect(value(headers, "Content-Security-Policy")).toBeUndefined();
    expect(securityHeaderRules({ NODE_ENV: "development" }).flatMap((rule) => rule.headers).filter((header) => header.key === CSP_HEADER)).toEqual([]);
  });

  it("the page's own policy holds every directive of the minimal one (both sent, nothing changes)", () => {
    const page = directives(contentSecurityPolicy("n", { https: true, enforced: true }, {}));
    for (const [name, sources] of directives(FALLBACK_CSP)) expect(page.get(name), name).toEqual(sources);
  });

  // The policy is fixed when the document loads and a click inside the site loads none: a seller who
  // enters at `/fr` keeps the headers of `/fr` in the studio, where « Scanner » needs the camera (15-10).
  it("allows the camera to the site itself on every page, one rule for all, never to a third party", () => {
    expect(PERMISSIONS_POLICY).toMatch(/^camera=\(self\), /);
    const rules = securityHeaderRules({ NODE_ENV: "production" });
    expect(rules.filter((rule) => rule.headers.some((header) => header.key === "Permissions-Policy")).map((rule) => rule.source)).toEqual(["/:path*"]);
    expect(rules.flatMap((rule) => rule.headers).filter((header) => header.key === "Permissions-Policy").map((header) => header.value)).toEqual([PERMISSIONS_POLICY]);
  });

  it("next.config loads with no `@/` import on its way (Next does not resolve the alias there: the build stops)", () => {
    const WEB = path.resolve(__dirname, "..");
    const seen = new Set<string>();
    const aliased: string[] = [];
    const visit = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const [statement, from = ""] of readFileSync(file, "utf8").matchAll(/^(?:import|export)\b[^;]*?from\s+"([^"]+)"/gm)) {
        // Erased when the config is compiled.
        if (/^(import|export) type\b/.test(statement)) continue;
        if (from.startsWith("@/")) aliased.push(`${path.relative(WEB, file)} → ${from}`);
        if (from.startsWith(".")) visit(path.resolve(path.dirname(file), from.endsWith(".ts") ? from : `${from}.ts`));
      }
    };
    visit(path.join(WEB, "next.config.ts"));
    expect(aliased).toEqual([]);
    expect(seen.size).toBeGreaterThan(4);
  });

  it("next.config sends them, hides X-Powered-By and serves security.txt at its well-known address", async () => {
    expect(nextConfig.poweredByHeader).toBe(false);
    expect(await nextConfig.headers?.()).toEqual(securityHeaderRules());
    const rewrites = await nextConfig.rewrites?.();
    expect(Array.isArray(rewrites) ? rewrites : []).toContainEqual({ source: "/.well-known/security.txt", destination: "/security.txt" });
  });
});

// Every address is either a page's (the proxy gives it its policy and nonce) or a file's (next.config
// gives it the minimal one): never neither, never both, so no host has to pick between two policies.
describe("which policy each address gets (story 13-02)", () => {
  const WEB = path.resolve(__dirname, "..");
  const stamped = (address: string) => unstable_doesMiddlewareMatch({ config, url: `https://binah.cm${address}` });
  const minimal = async (address: string) => {
    const response = await unstable_getResponseFromNextConfig({ url: `https://binah.cm${address}`, nextConfig: { headers: nextConfig.headers! } });
    return response.headers.get(CSP_HEADER);
  };

  it.each([
    "/",
    "/fr",
    "/en/search?q=a.b",
    "/fr/books/a.b",
    "/%66r/books/a.b",
    "/%66r/books/le-livre",
    "/foo.bar",
    "/wp-login.php",
    "/api",
    "/apiary.json",
    "/brand/books/a.b",
    "/seed/books/x",
    "/robots.txt.php",
    "/.well-known/books/a.b",
    "/en/api/x",
  ])("%s goes through the proxy, and gets no second policy", async (address) => {
    expect(stamped(address)).toBe(true);
    expect(await minimal(address)).toBeNull();
  });

  /** Every file the site serves from `public/` and Next's metadata files of `app/`. */
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((entry) => (statSync(path.join(dir, entry)).isDirectory() ? files(path.join(dir, entry)).map((name) => `${entry}/${name}`) : [entry]));

  it("the proxy skips every file of public/ (a new kind of file is added to its list)", async () => {
    const served = files(path.join(WEB, "public"));
    expect(served.length).toBeGreaterThan(10);
    for (const file of served) {
      expect(stamped(`/${file}`), file).toBe(false);
      expect(await minimal(`/${file}`), file).toBe(FALLBACK_CSP);
    }
  });

  it.each([
    "/favicon.ico",
    "/icon.svg",
    "/apple-icon.png",
    "/robots.txt",
    "/sitemap.xml",
    "/security.txt",
    "/.well-known/security.txt",
    "/_next/static/chunks/main.js",
    "/_next/image?url=%2Fbrand%2Fa.png&w=64&q=75",
    "/_vercel/insights/script.js",
    "/api/health",
    "/webhooks/whatsapp",
  ])("%s is not a page: skipped by the proxy, under the minimal policy", async (address) => {
    expect(stamped(address)).toBe(false);
    expect(await minimal(address)).toBe(FALLBACK_CSP);
  });

  it("the API rewrite goes through the proxy unstamped, under the minimal policy", async () => {
    expect(stamped("/api/v1/books")).toBe(true);
    expect(await minimal("/api/v1/books")).toBe(FALLBACK_CSP);
  });

  it("the proxy's matcher (a literal, as Next reads it) skips what next.config covers", () => {
    expect(config.matcher).toEqual(["/api/v1/:path*", `/((?!${PROXY_SKIPPED_FOLDERS}|(?:${PROXY_SKIPPED_FILES})$).*)`]);
  });
});

describe("/.well-known/security.txt (story 13-02)", () => {
  const now = new Date("2026-12-18T10:00:00Z");

  it("names the operator's contact, an expiry under a year, the languages and its canonical address", () => {
    const text = securityTxt({ SECURITY_CONTACT: "mailto:security@binah.cm", NEXT_PUBLIC_SITE_URL: "https://binah.cm" }, now);
    expect(text).toBe(
      ["Contact: mailto:security@binah.cm", "Expires: 2027-06-16T00:00:00Z", "Preferred-Languages: fr, en", "Canonical: https://binah.cm/.well-known/security.txt", ""].join("\n"),
    );
    const expires = new Date(/Expires: (\S+)/.exec(text)?.[1] ?? "");
    expect(expires.getTime() - now.getTime()).toBeLessThan(365 * 24 * 3600 * 1000);
    expect(expires.getTime()).toBeGreaterThan(now.getTime());
  });

  // A preview or a local build has no public address set: it announced `http://localhost:3000`.
  it("names no canonical address without NEXT_PUBLIC_SITE_URL, never localhost", () => {
    for (const env of [{}, { VERCEL_ENV: "preview" }, { NEXT_PUBLIC_SITE_URL: "  " }]) {
      const text = securityTxt(env, now);
      expect(text).not.toContain("Canonical");
      expect(text).not.toContain("localhost");
    }
  });

  it("refuses a placeholder contact, at the production build and when the file is written", () => {
    for (const bad of ["mailto:security@example.invalid", "https://www.example.invalid/security", "mailto:security@example.com", "https://binah.example/security", "https://localhost/security", "mailto:security@EXAMPLE.org"]) {
      expect(securityContactProblem(bad), bad).toMatch(/placeholder/);
      expect(securityTxt({ SECURITY_CONTACT: bad }, now), bad).toContain(`Contact: ${FALLBACK_SECURITY_CONTACT}\n`);
    }
    expect(securityContactProblem("mailto:security@notexample.com")).toBeNull();
  });

  it("is written once per build, so an abandoned site's file expires", async () => {
    const route = await import("../app/security.txt/route");
    expect(route.dynamic).toBe("force-static");
  });

  it("without a valid contact, the repository's report form stands in (never an empty Contact)", () => {
    expect(securityTxt({}, now)).toContain(`Contact: ${FALLBACK_SECURITY_CONTACT}\n`);
    expect(securityTxt({ SECURITY_CONTACT: "javascript:alert(1)" }, now)).toContain(`Contact: ${FALLBACK_SECURITY_CONTACT}\n`);
  });

  it("accepts mailto:, tel: and https: contacts only", () => {
    for (const ok of ["mailto:security@binah.cm", "tel:+237690000000", "https://binah.cm/security"]) expect(securityContactProblem(ok), ok).toBeNull();
    for (const bad of ["security@binah.cm", "http://binah.cm/security", "mailto:nobody", "javascript:alert(1)"]) expect(securityContactProblem(bad), bad).not.toBeNull();
  });

  it("is served as plain text", async () => {
    const { GET } = await import("../app/security.txt/route");
    const response = GET();
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await response.text()).toMatch(/^Contact: .+\nExpires: \d{4}-\d{2}-\d{2}T00:00:00Z\n/);
  });
});

describe("nothing sensitive in the browser's storage (story 13-02)", () => {
  const ROOT = path.resolve(__dirname, "..", "..", "..");
  const SOURCES = ["apps/web", "packages/ui/src"];
  const SKIPPED = new Set(["node_modules", ".next", "__tests__", "test"]);
  function sources(dir: string, out: string[] = []): string[] {
    for (const entry of readdirSync(dir)) {
      if (SKIPPED.has(entry)) continue;
      const file = path.join(dir, entry);
      if (statSync(file).isDirectory()) sources(file, out);
      else if (/\.(ts|tsx)$/.test(entry) && !/\.(test|spec)\./.test(entry)) out.push(file);
    }
    return out;
  }

  // Every key the browser keeps, by the file that writes it: never a token nor a personal datum.
  const ALLOWED: Record<string, string[]> = {
    // The time of the last admin session renewal (sessionStorage).
    "apps/web/components/auth/admin-session-renewal.tsx": ["binah.adminRenewal"],
    // « notice closed » for this tab (sessionStorage).
    "apps/web/components/shell/confirm-email-notice.tsx": ["binah:confirm-email-dismissed"],
    // The account lined up with the interface language, and a language choice still to be sent.
    "apps/web/lib/locale-client.ts": ["binah:locale-pending", "binah:locale-synced"],
    // The visitor's own recent searches.
    "apps/web/lib/recent-searches.ts": ["binah.recent-searches"],
  };

  const code = (file: string) => readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  const users = SOURCES.flatMap((folder) => sources(path.join(ROOT, folder)))
    .map((file) => ({ name: path.relative(ROOT, file), text: code(file) }))
    .filter(({ text }) => /\b(localStorage|sessionStorage)\b/.test(text));

  it("only the known keys are kept, in the web app and in packages/ui (a new one is reviewed here)", () => {
    const kept = Object.fromEntries(
      users.map(({ name, text }) => [name, [...text.matchAll(/\bconst\s+\w*KEY\s*=\s*["'`]([^"'`]*)["'`]/g)].map((match) => match[1] ?? "").sort()]),
    );
    expect(kept).toEqual(ALLOWED);
  });

  it("every write names one of those key constants, never a key written in place", () => {
    for (const { name, text } of users) {
      // `write(key, value)` is locale-client's wrapper: its own calls are checked like `setItem`'s.
      const written = [...text.matchAll(/(?<!function )\b(?:setItem|write)\(\s*([^,)]+)/g)].map((match) => match[1]?.trim() ?? "");
      for (const key of written) expect(key, name).toMatch(/^([A-Z_]*KEY|key)$/);
      expect(text, `${name}: a storage property written directly`).not.toMatch(/(local|session)Storage\s*(\[|\.(?!(getItem|setItem|removeItem)\b)\w)/);
    }
  });
});

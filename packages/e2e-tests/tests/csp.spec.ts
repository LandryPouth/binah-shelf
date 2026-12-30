import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { localeOf, type Locale, markPaid, placePickupOrder } from "../fixtures/journeys";
import { type AccountName, authState, BOOK } from "../fixtures/test-data";

/**
 * The production site under its enforced Content-Security-Policy (story 13-02), run by
 * `test:e2e:csp` only. Each page must load with no violation, no failing script and no broken
 * image, and carry a policy of its own whose nonce its scripts hold.
 */

type Watch = { violations: string[]; errors: string[] };

/** Every violation the browser reports on any page of the context, and every uncaught error. */
async function watch(context: BrowserContext): Promise<Watch> {
  const seen: Watch = { violations: [], errors: [] };
  await context.exposeFunction("reportCspViolation", (text: string) => void seen.violations.push(text));
  await context.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      const report = (window as unknown as { reportCspViolation: (text: string) => void }).reportCspViolation;
      report(`${location.pathname}: ${event.effectiveDirective} blocked ${event.blockedURI}`);
    });
  });
  context.on("weberror", (error) => seen.errors.push(error.error().message));
  return seen;
}

/** Opens a page and checks its policy, its nonce, its scripts and its images. Returns the nonce. */
async function openPage(page: Page, path: string): Promise<string> {
  const failedScripts: string[] = [];
  page.on("requestfailed", (request) => {
    if (request.resourceType() === "script") failedScripts.push(request.url());
  });
  const response = await page.goto(path);
  expect(response?.status(), path).toBe(200);
  const policy = response?.headers()["content-security-policy"] ?? "";
  const nonce = /'nonce-([^']+)'/.exec(policy)?.[1] ?? "";
  expect(nonce, `${path}: nonce`).not.toBe("");
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).not.toContain("unsafe-eval");

  await page.waitForLoadState("networkidle");
  // Lazy images load once on screen.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
  });
  await page.waitForLoadState("networkidle");

  // The browser hides `nonce` from the attribute, never from the property.
  const parsed = await page.evaluate(() =>
    [...document.querySelectorAll("script")].filter((script) => script.type !== "application/ld+json").map((script) => script.nonce),
  );
  expect(parsed, `${path}: a script holds the nonce`).toContain(nonce);
  // React hydrated: the page's scripts ran.
  expect(await page.evaluate(() => [...document.body.querySelectorAll("*")].some((element) => Object.keys(element).some((key) => key.startsWith("__reactProps")))), `${path}: hydrated`).toBe(true);
  const broken = await page.evaluate(() =>
    [...document.images].filter((image) => image.complete && image.naturalWidth === 0 && image.currentSrc !== "").map((image) => image.currentSrc),
  );
  expect(broken, `${path}: broken images`).toEqual([]);
  expect(failedScripts, `${path}: failed scripts`).toEqual([]);
  return nonce;
}

const PAGES: { as: AccountName | null; paths: (locale: Locale) => string[] }[] = [
  {
    as: null,
    paths: (l) => [`/${l}`, `/${l}/search?q=${encodeURIComponent(BOOK.title)}`, `/${l}/books/${BOOK.slug}`, `/${l}/stores/${BOOK.shop}`, `/${l}/login`, `/${l}/help`],
  },
  { as: "reader", paths: (l) => [`/${l}`, `/${l}/cart`, `/${l}/account`, `/${l}/requests`] },
  { as: "seller", paths: (l) => [`/${l}/seller`, `/${l}/seller/books`, `/${l}/seller/books/new`] },
  { as: "admin", paths: (l) => [`/${l}/admin`, `/${l}/admin/catalogue`, `/${l}/admin/journal`] },
];

for (const { as, paths } of PAGES) {
  test(`pages of ${as ?? "a visitor"} work under the enforced policy`, async ({ browser }, info) => {
    const context = await browser.newContext({ ...info.project.use, storageState: as ? authState(as) : undefined });
    const seen = await watch(context);
    const page = await context.newPage();
    const nonces: string[] = [];
    for (const path of paths(localeOf(info))) nonces.push(await openPage(page, path));
    expect(seen).toEqual({ violations: [], errors: [] });
    expect(new Set(nonces).size, "a nonce per request").toBe(nonces.length);
    await context.close();
  });
}

test("a reader checks out under the enforced policy", async ({ browser }, info) => {
  const context = await browser.newContext({ ...info.project.use, storageState: authState("reader") });
  const seen = await watch(context);
  const page = await context.newPage();
  const ref = await placePickupOrder(page, localeOf(info));
  // Paid, so it no longer counts among the reader's pending orders (3 at most, this suite places 4).
  markPaid(ref);
  expect(seen).toEqual({ violations: [], errors: [] });
  await context.close();
});

test("the seller's form may upload a photo to Cloudinary and preview it; anything else is refused", async ({ browser }, info) => {
  const context = await browser.newContext({ ...info.project.use, storageState: authState("seller") });
  const seen = await watch(context);
  // Nothing leaves the machine: the policy decides before the request is answered here.
  const pixel = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const cors = { "access-control-allow-origin": "*" };
  await context.route("https://api.cloudinary.com/**", (route) => route.fulfill({ json: { ok: true }, headers: cors }));
  await context.route("https://res.cloudinary.com/**", (route) => route.fulfill({ contentType: "image/png", body: pixel, headers: cors }));
  await context.route("https://elsewhere.example/**", (route) => route.fulfill({ json: { ok: true }, headers: cors }));
  const page = await context.newPage();
  await openPage(page, `/${localeOf(info)}/seller/books/new`);

  const loads = (src: string) =>
    page.evaluate((url) => new Promise<boolean>((resolve) => {
      const image = new Image();
      image.addEventListener("load", () => resolve(true));
      image.addEventListener("error", () => resolve(false));
      image.src = url;
    }), src);
  const posts = (url: string) =>
    page.evaluate((target) => fetch(target, { method: "POST", body: new FormData() }).then((answer) => answer.ok, () => false), url);

  expect(await posts("https://api.cloudinary.com/v1_1/demo/image/upload")).toBe(true);
  expect(await loads("https://res.cloudinary.com/demo/image/upload/v1/a.png")).toBe(true);
  const preview = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    return URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
  }, pixel.toString("base64"));
  expect(await loads(preview)).toBe(true);
  expect(seen).toEqual({ violations: [], errors: [] });

  // The control: the policy is enforced, so another origin and an inline script are both stopped.
  expect(await posts("https://elsewhere.example/collect")).toBe(false);
  const inlineRan = await page.evaluate(() => {
    const script = document.createElement("div");
    script.innerHTML = `<img src="data:," onerror="window.inlineRan = true">`;
    document.body.append(script);
    return new Promise<boolean>((resolve) => setTimeout(() => resolve("inlineRan" in window), 300));
  });
  expect(inlineRan).toBe(false);
  await expect.poll(() => seen.violations.map((line) => line.split(": ")[1]?.split(" ")[0]).sort((a, b) => (a ?? "").localeCompare(b ?? ""))).toEqual(["connect-src", "script-src-attr"]);
  await context.close();
});

test("security.txt is served as text at its well-known address", async ({ request }) => {
  const response = await request.get("/.well-known/security.txt", { maxRedirects: 0 });
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("text/plain; charset=utf-8");
  expect(await response.text()).toMatch(/^Contact: (mailto|tel|https):\S+\nExpires: \S+Z\n/);
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  expect(response.headers()["strict-transport-security"]).toBe("max-age=31536000; includeSubDomains");
  expect(response.headers()["x-powered-by"]).toBeUndefined();
});

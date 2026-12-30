import { type Browser, type BrowserContext, expect, type Page, test, type TestInfo } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { API_DIR } from "../fixtures/e2e-env";
import { isPhone, localeOf, type Locale, markPaid, message, placePickupOrder } from "../fixtures/journeys";
import { type AccountName, authState, BOOK, urls } from "../fixtures/test-data";

/**
 * The production site under its enforced Content-Security-Policy (story 13-02), run by
 * `test:e2e:csp` only. Each page must load with no violation, no failing script and no broken
 * image, and carry a policy of its own whose nonce its scripts hold.
 */

type Watch = { violations: string[]; errors: string[]; failedScripts: string[] };
const CLEAN: Watch = { violations: [], errors: [], failedScripts: [] };

/** Every violation the browser reports on any page of the context, every uncaught error, every script that did not load. */
async function watch(context: BrowserContext): Promise<Watch> {
  const seen: Watch = { violations: [], errors: [], failedScripts: [] };
  await context.exposeFunction("reportCspViolation", (text: string) => void seen.violations.push(text));
  await context.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      const report = (window as unknown as { reportCspViolation: (text: string) => void }).reportCspViolation;
      report(`${location.pathname}: ${event.effectiveDirective} blocked ${event.blockedURI}`);
    });
  });
  context.on("weberror", (error) => seen.errors.push(error.error().message));
  context.on("requestfailed", (request) => {
    // A script still on its way when the reader leaves the page is not a broken one.
    if (request.resourceType() === "script" && request.failure()?.errorText !== "net::ERR_ABORTED") seen.failedScripts.push(request.url());
  });
  context.on("response", (response) => {
    if (response.request().resourceType() === "script" && response.status() >= 400) seen.failedScripts.push(`${response.status()} ${response.url()}`);
  });
  return seen;
}

/**
 * A context signed in as `as`, or a visitor's, in the project's language. The accounts are registered in
 * French and the first page of a visit turns into the account's language (story 12-01): the account
 * takes the project's first, or `/en` would be examined in French.
 */
async function contextOf(browser: Browser, info: TestInfo, as: AccountName | null): Promise<BrowserContext> {
  const context = await browser.newContext({ ...info.project.use, storageState: as ? authState(as) : undefined });
  if (as) {
    const saved = await context.request.patch("/api/v1/me", { data: { locale: localeOf(info) }, headers: { Origin: urls.web } });
    expect(saved.ok(), `${as}: language saved`).toBe(true);
  }
  return context;
}

/** Opens a page and checks its policy, its nonce, its scripts and its images. Returns the nonce. */
async function openPage(page: Page, path: string): Promise<string> {
  const response = await page.goto(path);
  expect(response?.status(), path).toBe(200);
  const policy = response?.headers()["content-security-policy"] ?? "";
  const nonce = /'nonce-([^']+)'/.exec(policy)?.[1] ?? "";
  expect(nonce, `${path}: nonce`).not.toBe("");
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).not.toContain("unsafe-eval");
  // One policy: the page's replaces the minimal one of next.config's headers.
  expect(policy.match(/frame-ancestors/g), path).toHaveLength(1);

  await inspect(page);
  expect(new URL(page.url()).pathname.split("/")[1], `${path}: still in its language`).toBe(path.split("/")[1]);
  // The browser hides `nonce` from the attribute, never from the property.
  const parsed = await page.evaluate(() =>
    [...document.querySelectorAll("script")].filter((script) => script.type !== "application/ld+json").map((script) => script.nonce),
  );
  expect(parsed, `${path}: a script holds the nonce`).toContain(nonce);
  return nonce;
}

/** The page on screen, however the visitor reached it: its scripts ran and none of its images is broken. */
async function inspect(page: Page): Promise<void> {
  const path = new URL(page.url()).pathname;
  await page.waitForLoadState("networkidle");
  // Lazy images load once on screen.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForLoadState("networkidle");

  // React hydrated: the page's scripts ran.
  expect(await page.evaluate(() => [...document.body.querySelectorAll("*")].some((element) => Object.keys(element).some((key) => key.startsWith("__reactProps")))), `${path}: hydrated`).toBe(true);
  const broken = await page.evaluate(() =>
    [...document.images].filter((image) => image.complete && image.naturalWidth === 0 && image.currentSrc !== "").map((image) => image.currentSrc),
  );
  expect(broken, `${path}: broken images`).toEqual([]);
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
    const context = await contextOf(browser, info, as);
    const seen = await watch(context);
    const page = await context.newPage();
    const nonces: string[] = [];
    for (const path of paths(localeOf(info))) nonces.push(await openPage(page, path));
    expect(seen).toEqual(CLEAN);
    expect(new Set(nonces).size, "a nonce per request").toBe(nonces.length);
    await context.close();
  });
}

test("a reader checks out under the enforced policy", async ({ browser }, info) => {
  const context = await contextOf(browser, info, "reader");
  const seen = await watch(context);
  const page = await context.newPage();
  const visited: string[] = [];
  const ref = await placePickupOrder(page, localeOf(info), async (current) => {
    await inspect(current);
    visited.push(new URL(current.url()).pathname.split("/")[2] ?? "");
  });
  expect(visited).toEqual(["books", "cart", "checkout", "orders"]);
  // Paid, so it no longer counts among the reader's pending orders (3 at most, this suite places 4).
  markPaid(ref);
  expect(seen).toEqual(CLEAN);
  await context.close();
});

/** A 1×1 PNG. */
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const CORS = { "access-control-allow-origin": "*" };

test("a seller adds a photo in the form under the enforced policy: sent to Cloudinary, previewed, ready", async ({ browser }, info) => {
  const locale = localeOf(info);
  const context = await contextOf(browser, info, "seller");
  const seen = await watch(context);
  // The ticket, Cloudinary and the confirmation answer here: nothing leaves the machine, no upload is
  // left in the database. The browser still builds and sends each request, which is what the policy judges.
  const id = "7d2f0c1e-3b7a-4a55-9b1d-0c5a2f4e8d11";
  const uploadUrl = "https://api.cloudinary.com/v1_1/e2e/image/upload";
  const sent: string[] = [];
  await context.route("**/api/v1/seller/photo-uploads", (route) => {
    sent.push("ticket");
    return route.fulfill({
      status: 201,
      json: { id, uploadUrl, apiKey: "e2e", timestamp: 1, uploadPreset: "e2e", assetFolder: "e2e/listings", publicId: id, signature: "0".repeat(40) },
    });
  });
  await context.route(uploadUrl, (route) => {
    const body = route.request().postDataBuffer();
    sent.push(body?.includes(PIXEL) ? "file" : "no file");
    return route.fulfill({ json: { version: 1, signature: "a".repeat(40) }, headers: CORS });
  });
  await context.route(`**/api/v1/seller/photo-uploads/${id}/confirm`, (route) => {
    sent.push(`confirm ${route.request().postData()}`);
    return route.fulfill({ json: { id, url: `https://res.cloudinary.com/e2e/image/upload/v1/${id}.png`, width: 1, height: 1 } });
  });

  const page = await context.newPage();
  await openPage(page, `/${locale}/seller/books/new`);
  // « Photos » is the third step: listed on a wide screen, reached by « Suivant » on a phone.
  if (isPhone(page)) {
    for (let step = 0; step < 2; step += 1) await page.getByRole("button", { name: message(locale, "studio.next"), exact: true }).click();
  } else {
    await page.getByRole("navigation", { name: message(locale, "studio.stepsLabel") }).getByRole("button", { name: message(locale, "studio.steps.photos") }).click();
  }
  const photos = page.getByRole("list", { name: message(locale, "listingPhotos.listLabel") });
  await expect(photos).toBeVisible();
  const chooser = page.waitForEvent("filechooser");
  const cover = message(locale, "listingPhotos.guides.0");
  await photos.getByRole("button", { name: message(locale, "listingPhotos.add", { slot: cover }) }).click();
  await (await chooser).setFiles({ name: "couverture.png", mimeType: "image/png", buffer: PIXEL });

  const photo = photos.locator('[data-slot="photo"]');
  await expect(photo).toHaveAttribute("data-status", "ready");
  await expect(photo.getByText(message(locale, "listingPhotos.ready", { slot: cover }))).toBeVisible();
  const preview = photo.getByRole("img", { name: cover });
  await expect(preview).toHaveAttribute("src", /^blob:/);
  expect(await preview.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth)).toBe(1);
  expect(sent).toEqual(["ticket", "file", `confirm ${JSON.stringify({ version: 1, signature: "a".repeat(40) })}`]);
  expect(seen).toEqual(CLEAN);
  await context.close();
});

test("a seller who enters by the home page and clicks through to the studio keeps the camera", async ({ browser }, info) => {
  const locale = localeOf(info);
  const context = await contextOf(browser, info, "seller");
  const seen = await watch(context);
  const page = await context.newPage();
  await openPage(page, `/${locale}`);
  // Gone if any step below loads a new document, which would bring its own headers.
  await page.evaluate(() => void Object.assign(window, { sameDocument: true }));
  const follow = async (path: string) => {
    await page.locator(`a[href="/${locale}${path}"]`).filter({ visible: true }).first().click();
    await page.waitForLoadState("networkidle");
  };
  await follow("/account");
  await expect(page).toHaveURL(new RegExp(`/${locale}/account`));
  await follow("/seller");
  await expect(page).toHaveURL(new RegExp(`/${locale}/seller$`));
  await follow("/seller/books/new");
  await expect(page).toHaveURL(new RegExp(`/${locale}/seller/studio/`));
  expect(await page.evaluate(() => "sameDocument" in window), "client-side links only").toBe(true);

  // The document's own Permissions-Policy, as Chromium applies it: `getUserMedia` obeys it.
  const allows = (feature: string) =>
    page.evaluate((name) => (document as unknown as { featurePolicy: { allowsFeature: (feature: string) => boolean } }).featurePolicy.allowsFeature(name), feature);
  expect(await allows("camera"), "camera").toBe(true);
  expect(await allows("microphone"), "microphone").toBe(false);
  expect(seen).toEqual(CLEAN);
  await context.close();
});

test("the seller's form reaches Cloudinary only: another origin and an inline handler are refused", async ({ browser }, info) => {
  const context = await contextOf(browser, info, "seller");
  const seen = await watch(context);
  // Nothing leaves the machine: the policy decides before the request is answered here.
  await context.route("https://api.cloudinary.com/**", (route) => route.fulfill({ json: { ok: true }, headers: CORS }));
  await context.route("https://res.cloudinary.com/**", (route) => route.fulfill({ contentType: "image/png", body: PIXEL, headers: CORS }));
  await context.route("https://elsewhere.example/**", (route) => route.fulfill({ json: { ok: true }, headers: CORS }));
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
  expect(seen).toEqual(CLEAN);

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

/**
 * `500.html`: Next's own page (`builtin/app-error`, not `app/global-error.tsx`), prerendered without a
 * nonce, for a host to send when a page's code cannot start. `next start` 16.4 answers plain text there
 * (checked by breaking a page's build), so the built file is served here, under a real page's policy.
 */
test("the static 500 page, whose scripts the policy blocks, still reloads", async ({ browser }, info) => {
  const locale = localeOf(info);
  const context = await contextOf(browser, info, null);
  const seen = await watch(context);
  const page = await context.newPage();
  const address = `/${locale}/help`;
  const policy = (await context.request.get(address)).headers()["content-security-policy"] ?? "";
  expect(policy).toContain("'nonce-");
  const html = readFileSync(join(API_DIR, "..", "web", ".next", "server", "pages", "500.html"), "utf8");
  await page.route(`**${address}`, (route) =>
    route.fulfill({ status: 500, contentType: "text/html; charset=utf-8", headers: { "content-security-policy": policy }, body: html }),
  );
  await page.goto(address);
  // The premise: its scripts are refused.
  await expect.poll(() => seen.violations.some((line) => line.includes("script-src"))).toBe(true);
  await page.unroute(`**${address}`);
  // A plain form, no script behind it.
  await page.locator('button[type="submit"]').click();
  await expect(page.getByText(message(locale, "help.eyebrow")).first()).toBeVisible();
  await context.close();
});

test("an answer the proxy does not stamp carries the minimal policy", async ({ request }) => {
  const policyOf = async (path: string) => (await request.get(path, { maxRedirects: 0 })).headers()["content-security-policy"];
  const minimal = "frame-ancestors 'none'; object-src 'none'; base-uri 'self'";
  for (const path of ["/robots.txt", "/icon.svg", "/brand/binah-shelf-icon-48.png", "/brand/nowhere.png"]) expect(await policyOf(path), path).toBe(minimal);
  // The API's own, stricter policy goes through the site's rewrite unchanged.
  expect(await policyOf("/api/v1/health")).toContain("default-src 'none'");
});

// A dot skips nothing: `/%66r/books/a.b` renders the French route, and `/foo.bar` turns into a page too.
test("an address with a dot, its language written in percent or missing, is a page under its own policy", async ({ browser }, info) => {
  const context = await contextOf(browser, info, null);
  const seen = await watch(context);
  const page = await context.newPage();
  const encoded = localeOf(info) === "fr" ? "%66r" : "%65n";
  for (const path of [`/${encoded}/books/a.b`, "/foo.bar", `/${localeOf(info)}/books/a.b`]) {
    const response = await page.goto(path);
    const policy = response?.headers()["content-security-policy"] ?? "";
    const nonce = /'nonce-([^']+)'/.exec(policy)?.[1] ?? "";
    expect(nonce, `${path}: nonce`).not.toBe("");
    expect(policy.match(/frame-ancestors/g), path).toHaveLength(1);
    await inspect(page);
    const parsed = await page.evaluate(() =>
      [...document.querySelectorAll("script")].filter((script) => script.type !== "application/ld+json").map((script) => script.nonce),
    );
    expect(parsed, `${path}: a script holds the nonce`).toContain(nonce);
  }
  expect(seen).toEqual(CLEAN);
  await context.close();
});

// The deployment guide checks the live site with `curl -sI`, which asks with HEAD.
test("a HEAD request shows the page's enforced policy, with a new nonce each time", async ({ request }) => {
  const nonceOf = async () => /'nonce-([^']+)'/.exec((await request.head("/fr")).headers()["content-security-policy"] ?? "")?.[1] ?? "";
  const first = await nonceOf();
  expect(first).not.toBe("");
  expect(await nonceOf()).not.toBe(first);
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

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, type TestInfo } from "@playwright/test";
import { withE2eDb } from "./db-sql";
import { API_DIR } from "./e2e-env";
import { isRemoteMode, journeyDatabaseUrl, remoteTarget } from "./remote-mode";
import { BOOK, urls } from "./test-data";

export type Locale = "fr" | "en";

/** The project's language (`metadata.locale` in playwright.config.ts). */
export const localeOf = (info: TestInfo): Locale => (info.project.metadata.locale === "en" ? "en" : "fr");

/** Phone layout below the web's `wide` breakpoint (901 px). */
export const isPhone = (page: Page): boolean => (page.viewportSize()?.width ?? 1440) < 901;

type Messages = Record<string, unknown>;
const cache = new Map<Locale, Messages>();

/**
 * One message of the web's catalogue, its ICU arguments filled with `values`: the journeys find
 * buttons by the words the reader reads, in either language, without copying them here.
 */
export function message(locale: Locale, key: string, values: Record<string, string> = {}): string {
  if (!cache.has(locale)) {
    cache.set(locale, JSON.parse(readFileSync(join(API_DIR, "..", "web", "messages", `${locale}.json`), "utf8")) as Messages);
  }
  const text = key.split(".").reduce<unknown>((node, part) => (node as Messages | undefined)?.[part], cache.get(locale));
  if (typeof text !== "string") throw new Error(`e2e: message ${locale}:${key} introuvable`);
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => values[name] ?? whole);
}

/** A regex matching a message with its `{arguments}` left free. */
export function messagePattern(locale: Locale, key: string): RegExp {
  const parts = message(locale, key).split(/\{\w+\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(parts.join(".+"));
}

/**
 * Journey 1's path, also the start of journey 2: search the book, add Page 237's copy, open the
 * cart, check out with pickup. Returns the order's reference (`BNH-DDMM-NNNN`). `onPage` looks at
 * each page on the way, once it is there and before the reader acts on it.
 */
export async function placePickupOrder(page: Page, locale: Locale, onPage: (page: Page) => Promise<void> = async () => {}): Promise<string> {
  const m = (key: string, values?: Record<string, string>) => message(locale, key, values);

  // A cart holds one shop's books and the reader's cart lives on the server: start from an empty one,
  // so an earlier journey's book does not change what « Ajouter au panier » does.
  const emptied = await page.request.delete("/api/v1/cart", { headers: { Origin: urls.web } });
  expect(emptied.ok()).toBe(true);
  // The run's accounts are made in French, and a signed-in browser's first page turns into the
  // account's language (story 12-01): the reader takes the journey's before browsing in it.
  const chosen = await page.request.patch("/api/v1/me", { data: { locale }, headers: { Origin: urls.web } });
  expect(chosen.ok()).toBe(true);

  await page.goto(`/${locale}/search?q=${encodeURIComponent(BOOK.title)}`);
  // In the results: a computer's bar says the query too, in the name of the link that opens the search panel.
  await page.getByRole("main").getByRole("link", { name: new RegExp(BOOK.title) }).first().click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/books/${BOOK.slug}`));
  await onPage(page);

  await page.getByRole("button", { name: new RegExp(`^${escape(m("cart.add"))}`) }).first().click();
  await expect(page.getByText(m("cart.added"))).toBeVisible();

  // The reader's own way in: the cart link of the header, at both widths. The add
  // refreshes the page's data first; a click during that refresh can be dropped by the router, so
  // the page settles, and a dropped navigation is clicked once more, never more. The header
  // steps aside while the page is scrolled down (`data-bars-hidden`): back to the top, as a
  // reader would, and the link must be on screen before the click.
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => window.scrollTo(0, 0));
  const cartLink = page.locator(`a[href$="/${locale}/cart"], a[href="/cart"]`).filter({ visible: true }).first();
  await expect(cartLink).toBeInViewport();
  await cartLink.click();
  const onCart = new RegExp(`/${locale}/cart(\\?|$)`);
  try {
    await page.waitForURL(onCart, { timeout: 15_000 });
  } catch {
    await cartLink.click();
    await page.waitForURL(onCart);
  }
  await expect(page.getByText(BOOK.title).first()).toBeVisible();
  await onPage(page);
  // « Passer la commande » in the summary; the phone's bottom bar says « Commander ».
  const order = new RegExp(`^(${escape(m("cart.order"))}|${escape(m("cart.barOrder"))})$`);
  await page.getByRole("link", { name: order }).or(page.getByRole("button", { name: order })).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/checkout`));
  await onPage(page);

  const pickup = m("checkout.modes.CUSTOMER_PICKUP");
  if (isPhone(page)) {
    await page.getByRole("button", { name: new RegExp(escape(m("checkout.receive"))) }).click();
    await page.getByRole("radio", { name: new RegExp(escape(pickup)) }).check();
    await page.getByRole("button", { name: m("checkout.done") }).click();
    await page.getByRole("button", { name: new RegExp(escape(m("checkout.slot"))) }).click();
    await fillPickup(page, locale);
    await page.getByRole("button", { name: m("checkout.done") }).click();
  } else {
    await page.getByRole("radio", { name: new RegExp(escape(pickup)) }).check();
    await fillPickup(page, locale);
  }

  await page.getByRole("button", { name: messagePattern(locale, "checkout.pay") }).filter({ visible: true }).click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/orders/BNH-\\d{4}-\\d{4}`));
  const ref = /BNH-\d{4}-\d{4}/.exec(page.url())?.[0];
  if (!ref) throw new Error("e2e: référence de commande absente de l’URL");
  await onPage(page);
  return ref;
}

async function fillPickup(page: Page, locale: Locale): Promise<void> {
  await page.getByRole("radiogroup", { name: message(locale, "checkout.fields.slots") }).getByRole("radio").first().click();
  await page.getByRole("textbox", { name: message(locale, "checkout.fields.name") }).fill("Lectrice E2E");
  await page.getByRole("textbox", { name: message(locale, "checkout.fields.pickupPhone") }).fill("+237 6 90 00 00 01");
}

/** The order's status and its hold, read in the journeys' database. */
export async function orderState(ref: string): Promise<{ status: string; hold: string | null; holdLeftMs: number | null }> {
  return withE2eDb(journeyDatabaseUrl(), async (db) => {
    const { rows } = await db.query<{ status: string; hold: string | null; left: string | null }>(
      `SELECT o.status::text AS status, r.status::text AS hold,
              (EXTRACT(EPOCH FROM (r."expiresAt" - now())) * 1000)::bigint::text AS left
       FROM "Order" o LEFT JOIN "StockReservation" r ON r."holderRef" = o.id::text
       WHERE o.ref = $1`,
      [ref],
    );
    const row = rows[0];
    if (!row) throw new Error(`e2e: commande ${ref} introuvable dans la base des parcours`);
    return { status: row.status, hold: row.hold, holdLeftMs: row.left === null ? null : Number(row.left) };
  });
}

/**
 * The dev fixture `order:mark-paid` (story 07-06) on the journeys' database: no money moves. On the
 * remote preview the script needs its own opt-in and the production host it must refuse.
 */
export function markPaid(ref: string): void {
  const remote = isRemoteMode() ? { BINAH_DEV_SCRIPT_ALLOW_REMOTE_DB: "1", PRODUCTION_DB_HOST: remoteTarget().productionHost } : {};
  execFileSync("pnpm", ["run", "order:mark-paid", "--", ref], {
    cwd: API_DIR,
    stdio: "inherit",
    env: { ...process.env, ...remote, DATABASE_URL: journeyDatabaseUrl(), NODE_ENV: "development", RESEND_API_KEY: "", SENTRY_DSN: "" },
  });
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

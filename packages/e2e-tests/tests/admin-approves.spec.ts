import { expect, test } from "@playwright/test";
import { pendingShopSql, withE2eDb } from "../fixtures/db-sql";
import { localeOf, message } from "../fixtures/journeys";
import { journeyDatabaseUrl } from "../fixtures/remote-mode";
import { authState } from "../fixtures/test-data";

test.use({ storageState: authState("admin") });

/**
 * Journey 3 (story 14-07): a new shop's application waits in the admin's queue; the admin
 * approves it, and its page becomes public. Each run brings its own application.
 */
test("the admin approves a pending shop and its page goes public", async ({ page, browser }, info) => {
  const locale = localeOf(info);
  const stamp = `${Date.now()}-${info.project.name}`;
  const slug = `librairie-e2e-${stamp}`;
  const name = `Librairie E2E ${stamp}`;
  await withE2eDb(journeyDatabaseUrl(), (db) => db.query(pendingShopSql({ ownerEmail: `e2e.applicant.${stamp}@binah.local`, slug, name })));

  // Not public while it waits.
  const visitor = await browser.newContext();
  const before = await visitor.request.get(`/${locale}/stores/${slug}`);
  expect(before.status()).toBe(404);

  await page.goto(`/${locale}/admin`);
  await page.getByRole("button", { name: message(locale, "adminDesk.row.verifyNamed", { name }) }).click();
  await page.getByRole("button", { name: message(locale, "adminDesk.decide.approve") }).filter({ visible: true }).first().click();
  // The confirmation (« Valider … ? »), a drawer on the phone and a dialog on the desktop.
  await page.getByRole("alertdialog").or(page.getByRole("dialog")).getByRole("button", { name: message(locale, "adminDesk.decide.approve") }).click();

  await expect.poll(async () => (await visitor.request.get(`/${locale}/stores/${slug}`)).status()).toBe(200);
  const shopPage = await visitor.newPage();
  await shopPage.goto(`/${locale}/stores/${slug}`);
  await expect(shopPage.getByRole("heading", { name })).toBeVisible();
  await visitor.close();
});

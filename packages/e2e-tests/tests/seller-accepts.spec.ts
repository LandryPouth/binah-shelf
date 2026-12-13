import { expect, test } from "@playwright/test";
import { localeOf, markPaid, message, orderState, placePickupOrder } from "../fixtures/journeys";
import { authState } from "../fixtures/test-data";

/**
 * Journey 2 (story 14-07): the reader's order is paid by the dev fixture (no payment before epic
 * 08), then Page 237's seller finds it in « Vos colis », accepts it, and it moves to « À préparer ».
 */
test("the shop accepts a paid order and it waits to be prepared", async ({ browser }, info) => {
  const locale = localeOf(info);
  const viewport = info.project.use.viewport ?? null;

  const reader = await browser.newContext({ storageState: authState("reader"), viewport });
  const ref = await placePickupOrder(await reader.newPage(), locale);
  await reader.close();

  markPaid(ref);
  expect((await orderState(ref)).status).toBe("PAID");

  const seller = await browser.newContext({ storageState: authState("seller"), viewport });
  const page = await seller.newPage();
  await page.goto(`/${locale}/seller/orders`);
  await page.getByRole("link", { name: new RegExp(ref) }).first().click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/seller/orders/${ref}`));
  await page.getByRole("button", { name: message(locale, "sellerParcels.accept") }).filter({ visible: true }).first().click();
  await expect(page.getByText(message(locale, "sellerParcel.steps.prepare")).first()).toBeVisible();
  await expect.poll(async () => (await orderState(ref)).status).toBe("ACCEPTED");
  await seller.close();
});

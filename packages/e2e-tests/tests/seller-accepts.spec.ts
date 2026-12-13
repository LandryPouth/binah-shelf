import { expect, test } from "@playwright/test";
import { localeOf, markPaid, message, orderState, placePickupOrder } from "../fixtures/journeys";
import { authState } from "../fixtures/test-data";

/**
 * Journey 2 (story 14-07): the reader's order is paid by the dev fixture (no payment before epic
 * 08), then Page 237's seller finds it in « Vos colis », accepts it from the desk, and its row offers « Préparer ».
 */
test("the shop accepts a paid order and it waits to be prepared", async ({ browser }, info) => {
  const locale = localeOf(info);
  // A context made by hand keeps the project's device: phone touch and mobile layout, locale, agent.
  const { viewport, isMobile, hasTouch, locale: browserLocale, userAgent, deviceScaleFactor, baseURL } = info.project.use;
  const device = { viewport, isMobile, hasTouch, locale: browserLocale, userAgent, deviceScaleFactor, baseURL };

  const reader = await browser.newContext({ ...device, storageState: authState("reader") });
  const ref = await placePickupOrder(await reader.newPage(), locale);
  await reader.close();

  markPaid(ref);
  expect((await orderState(ref)).status).toBe("PAID");

  const seller = await browser.newContext({ ...device, storageState: authState("seller") });
  const page = await seller.newPage();
  // « Vos colis »: the paid order's row carries « Accepter »; once accepted, the same row offers « Préparer ».
  await page.goto(`/${locale}/seller/orders`);
  const lane = (key: string) => page.getByRole("list", { name: message(locale, `sellerParcels.lanes.${key}`) });
  const parcel = `[data-slot="parcel"][data-ref="${ref}"]`;
  const waiting = lane("toAccept").locator(parcel);
  await expect(waiting).toBeVisible();
  await waiting.getByRole("button", { name: message(locale, "sellerParcels.accept") }).click();
  // The page reads again: the row moves to « À préparer », with its « Préparer » link.
  const accepted = lane("toPrepare").locator(parcel);
  await expect(accepted.getByRole("link", { name: message(locale, "sellerParcels.prepare") })).toBeVisible();
  await expect.poll(async () => (await orderState(ref)).status).toBe("ACCEPTED");
  await seller.close();
});

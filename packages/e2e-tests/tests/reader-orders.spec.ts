import { expect, test } from "@playwright/test";
import { localeOf, orderState, placePickupOrder } from "../fixtures/journeys";
import { authState } from "../fixtures/test-data";

test.use({ storageState: authState("reader") });

/**
 * Journey 1 (story 14-07): a reader finds « Les Impatientes », adds Page 237's copy, checks out
 * with pickup, and lands on an order awaiting payment while the copy is held for 15 minutes.
 */
test("a reader orders a book for pickup and the copy is held", async ({ page }, info) => {
  const ref = await placePickupOrder(page, localeOf(info));
  await expect(page.getByText(ref).first()).toBeVisible();

  const state = await orderState(ref);
  expect(state.status).toBe("PENDING_PAYMENT");
  expect(state.hold).toBe("ACTIVE");
  // Held for the checkout's 15 minutes, still running when the journey ends.
  expect(state.holdLeftMs).toBeGreaterThan(5 * 60_000);
  expect(state.holdLeftMs).toBeLessThanOrEqual(15 * 60_000);
});

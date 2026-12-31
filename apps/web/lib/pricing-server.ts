import type { ApiClient } from "@binah/openapi-client";
import { visitorApi } from "./api";

/**
 * The shop's share of the « Frais de service » (story 08-12), in basis points of the books' price,
 * for the seller texts. Asked at every visit, never from Next's cache, which serves an expired answer
 * once more: a saved change shows on the next page, not minutes or days later (review P2-1). The route
 * is public; it is called as the visitor so that each one counts against their own rate limit, not
 * against the web server's address. Null when the API cannot say: a text then promises nothing about
 * who pays.
 */
export async function getShopRateBps(client?: ApiClient): Promise<number | null> {
  // Outside the try: reading the cookies is what keeps the page rendered per request, never swallowed.
  const asked = client ?? (await visitorApi());
  try {
    const { data } = await asked.GET("/v1/pricing", { cache: "no-store", signal: AbortSignal.timeout(3_000) });
    const bps = data?.shopRateBps;
    return typeof bps === "number" && Number.isInteger(bps) && bps >= 0 && bps <= 10_000 ? bps : null;
  } catch {
    return null;
  }
}

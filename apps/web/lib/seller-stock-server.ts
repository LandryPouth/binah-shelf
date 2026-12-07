import type { ApiClient, StockSummary } from "@binah/openapi-client";

/**
 * The shop's « Stock bas », « Épuisés », « Réservés » counts (story 05-04), from
 * `@Roles('SELLER')` with the visitor's cookies. `null` when the API does not answer them (signed
 * out, not a seller, no shop, a failure): the page shows what it can without them.
 */
export async function getStockSummary(client: ApiClient): Promise<StockSummary | null> {
  try {
    const { data } = await client.GET("/v1/seller/stock/summary", { cache: "no-store" });
    return data ?? null;
  } catch {
    return null;
  }
}

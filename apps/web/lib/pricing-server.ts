import type { ApiClient } from "@binah/openapi-client";
import { api } from "./api";

/** Seconds the share is reused: a change of rates shows on the seller pages within a minute. */
const PRICING_REVALIDATE_S = 60;

/**
 * The shop's share of the « Frais de service » (story 08-12), in basis points of the books' price,
 * for the seller texts: public, so asked without cookies. Null when the API cannot say: a text then
 * promises nothing about who pays.
 */
export async function getShopRateBps(client?: ApiClient): Promise<number | null> {
  try {
    const { data } = await (client ?? api).GET("/v1/pricing", { next: { revalidate: PRICING_REVALIDATE_S }, signal: AbortSignal.timeout(3_000) });
    const bps = data?.shopRateBps;
    return typeof bps === "number" && Number.isInteger(bps) && bps >= 0 && bps <= 10_000 ? bps : null;
  } catch {
    return null;
  }
}

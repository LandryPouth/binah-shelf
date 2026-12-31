import type { ApiClient, PayoutNumberView } from "@binah/openapi-client";

export type MyPayoutNumber = { kind: "payout"; payout: PayoutNumberView } | { kind: "unavailable" };

/**
 * « Réglages » › Versements (story 08-05), from `@Roles('SELLER', 'ADMIN')` with the visitor's
 * cookies (the layout's gate is UX only, RULES.md). A refusal (signed out, no approved shop) is
 * said by the page's other reads: here it only means there is nothing to show.
 */
export async function getMyPayoutNumber(client: ApiClient): Promise<MyPayoutNumber> {
  const { data, response } = await client.GET("/v1/seller/payout-number", { cache: "no-store" });
  if (response.status === 401 || response.status === 403) return { kind: "unavailable" };
  if (!data) throw new Error(`GET /v1/seller/payout-number failed with status ${response.status}`);
  return { kind: "payout", payout: data };
}

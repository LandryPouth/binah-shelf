import type { ApiClient, NextPayoutView } from "@binah/openapi-client";

export type MyNextPayout = { kind: "payout"; payout: NextPayoutView } | { kind: "signedOut" } | { kind: "notApproved" } | { kind: "forbidden" } | { kind: "failed" };

/**
 * « Prochain versement » (story 08-06), from `@Roles('SELLER', 'ADMIN')` with the visitor's cookies
 * (the layout's gate is UX only, RULES.md). 403 `SHOP_NOT_APPROVED`: no shop of theirs; any other
 * 403: not a seller. Anything else unreadable is said on the page, never an empty figure.
 */
export async function getMyNextPayout(client: ApiClient): Promise<MyNextPayout> {
  try {
    const { data, error, response } = await client.GET("/v1/seller/payouts/next", { cache: "no-store" });
    if (response.status === 401) return { kind: "signedOut" };
    if (response.status === 403) return (error as { error?: { code?: string } } | undefined)?.error?.code === "SHOP_NOT_APPROVED" ? { kind: "notApproved" } : { kind: "forbidden" };
    return data ? { kind: "payout", payout: data } : { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}

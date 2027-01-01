import type { ApiClient, ReliabilityView } from "@binah/openapi-client";

export type ReliabilityRead = { kind: "ready"; reliability: ReliabilityView } | { kind: "signedOut" } | { kind: "notApproved" } | { kind: "forbidden" } | { kind: "failed" };

type Answer = { data?: ReliabilityView; error?: unknown; response: Response };

/** A refusal by its status and code; anything else unreadable is said on the page, never an empty history. */
async function read(get: () => Promise<Answer>): Promise<ReliabilityRead> {
  try {
    const { data, error, response } = await get();
    if (response.status === 401) return { kind: "signedOut" };
    if (response.status === 403) return (error as { error?: { code?: string } } | undefined)?.error?.code === "SHOP_NOT_APPROVED" ? { kind: "notApproved" } : { kind: "forbidden" };
    return data ? { kind: "ready", reliability: data } : { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}

/** « Ma fiabilité » (story 18-01), with the visitor's cookies: their own facts only. */
export const getMyReliability = (client: ApiClient) => read(() => client.GET("/v1/me/reliability", { cache: "no-store" }));

/** « Fiabilité de la boutique », from `@Roles('SELLER', 'ADMIN')` with the visitor's cookies: their own shop only. */
export const getShopReliability = (client: ApiClient) => read(() => client.GET("/v1/seller/reliability", { cache: "no-store" }));

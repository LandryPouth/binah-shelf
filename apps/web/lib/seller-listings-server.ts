import type { ApiClient, ListingShop } from "@binah/openapi-client";

export type MyListingShop =
  | { kind: "signedOut" }
  /** Not a seller (an admin, a reader): the layout already shows what applies. */
  | { kind: "forbidden" }
  /** A seller whose shop is not approved (none, pending, refused…). */
  | { kind: "notApproved" }
  | { kind: "shop"; shop: ListingShop };

/**
 * The shop a new copy goes to (story 04-02), from `@Roles('SELLER')` with the visitor's cookies:
 * the API decides from their session (RULES.md: the layout's gate is UX only).
 */
export async function getListingShop(client: ApiClient): Promise<MyListingShop> {
  const { data, error, response } = await client.GET("/v1/seller/listings/shop", { cache: "no-store" });
  if (response.status === 401) return { kind: "signedOut" };
  if (response.status === 403)
    return (error as { error?: { code?: string } } | undefined)?.error?.code === "SHOP_NOT_APPROVED" ? { kind: "notApproved" } : { kind: "forbidden" };
  if (!data) throw new Error(`GET /v1/seller/listings/shop failed with status ${response.status}`);
  return { kind: "shop", shop: data };
}

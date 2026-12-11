import type { ApiClient, SellerDelivery } from "@binah/openapi-client";

export type MyDelivery = { kind: "delivery"; delivery: SellerDelivery } | { kind: "signedOut" } | { kind: "forbidden" } | { kind: "notApproved" };

/**
 * The seller's delivery and pickup settings (story 07-03), from `@Roles('SELLER', 'ADMIN')` with
 * the visitor's cookies (the layout's gate is UX only, RULES.md). 403 `SHOP_NOT_APPROVED`: no
 * approved shop; any other 403: not a seller.
 */
export async function getMyDelivery(client: ApiClient): Promise<MyDelivery> {
  const { data, error, response } = await client.GET("/v1/seller/delivery", { cache: "no-store" });
  if (response.status === 401) return { kind: "signedOut" };
  if (response.status === 403) return (error as { error?: { code?: string } } | undefined)?.error?.code === "SHOP_NOT_APPROVED" ? { kind: "notApproved" } : { kind: "forbidden" };
  if (!data) throw new Error(`GET /v1/seller/delivery failed with status ${response.status}`);
  return { kind: "delivery", delivery: data };
}

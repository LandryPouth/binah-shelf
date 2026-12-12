import type { ApiClient, SellerOrders } from "@binah/openapi-client";
import { visitorApi } from "@/lib/api";

export type MyParcels = { kind: "orders"; orders: SellerOrders } | { kind: "signedOut" } | { kind: "forbidden" } | { kind: "notApproved" };

/**
 * « Vos colis » (story 07-06), from `@Roles('SELLER')` with the visitor's cookies (the layout's
 * gate is UX only, RULES.md). 403 `SHOP_NOT_APPROVED`: no approved shop; any other 403: not a seller.
 */
export async function getMyParcels(client: ApiClient): Promise<MyParcels> {
  const { data, error, response } = await client.GET("/v1/seller/orders", { cache: "no-store" });
  if (response.status === 401) return { kind: "signedOut" };
  if (response.status === 403) return (error as { error?: { code?: string } } | undefined)?.error?.code === "SHOP_NOT_APPROVED" ? { kind: "notApproved" } : { kind: "forbidden" };
  if (!data) throw new Error(`GET /v1/seller/orders failed with status ${response.status}`);
  return { kind: "orders", orders: data };
}

/**
 * The « Colis » count of the seller navigation (story 07-06): orders to accept plus orders to
 * prepare, read on every seller page with the visitor's cookies. No shop, not a seller, or a
 * failure: 0, never a guess, and the page still renders.
 */
export async function readParcelCount(): Promise<number> {
  try {
    const { data } = await (await visitorApi()).GET("/v1/seller/orders/count", { cache: "no-store" });
    return data ? data.toAccept + data.toPrepare : 0;
  } catch {
    return 0;
  }
}

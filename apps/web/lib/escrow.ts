import type { ApiClient, components } from "@binah/openapi-client";
import { ADMIN_REFUSALS } from "./session-client";

export type OrderEscrow = components["schemas"]["OrderEscrowDto"];
export type LateOrderList = components["schemas"]["LateOrderListDto"];
/** Whose page: the reader's order or the shop's parcel. */
export type EscrowSide = "reader" | "shop";

/**
 * Where the order's money stands (story 08-13), with the visitor's cookies; null when the platform
 * does not follow it, or when it cannot be read: the page then shows without the line.
 */
export async function readEscrow(client: ApiClient, ref: string, side: EscrowSide): Promise<OrderEscrow | null> {
  try {
    const { data } =
      side === "reader"
        ? await client.GET("/v1/orders/{ref}/escrow", { params: { path: { ref } }, cache: "no-store" })
        : await client.GET("/v1/seller/orders/{ref}/escrow", { params: { path: { ref } }, cache: "no-store" });
    return data?.escrow ?? null;
  } catch {
    return null;
  }
}

/** `GET /v1/admin/escrow/late`, server side: the orders paid 7 days ago and not handed over; null when the desk's gate refuses. */
export async function getLateOrders(client: ApiClient): Promise<LateOrderList | null> {
  const { data, response } = await client.GET("/v1/admin/escrow/late", { cache: "no-store" });
  if (ADMIN_REFUSALS.has(response.status)) return null;
  if (!data) throw new Error(`GET /v1/admin/escrow/late failed with status ${response.status}`);
  return data;
}

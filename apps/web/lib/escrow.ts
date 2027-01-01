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

/** The list of « Commandes »: read, refused by the desk's gate, or not read (the page shows without it). */
export type LateOrdersRead = { kind: "ready"; list: LateOrderList } | { kind: "refused" } | { kind: "unread" };

/** `GET /v1/admin/escrow/late`, server side: the orders paid 7 days ago and not handed over. A failed read never takes the page down. */
export async function getLateOrders(client: ApiClient): Promise<LateOrdersRead> {
  try {
    const { data, response } = await client.GET("/v1/admin/escrow/late", { cache: "no-store" });
    if (ADMIN_REFUSALS.has(response.status)) return { kind: "refused" };
    return data ? { kind: "ready", list: data } : { kind: "unread" };
  } catch {
    return { kind: "unread" };
  }
}

/** `GET /v1/admin/escrow/late/count`, for the desk's home: how many; null when refused or not read. */
export async function getLateOrderCount(client: ApiClient): Promise<number | null> {
  try {
    const { data } = await client.GET("/v1/admin/escrow/late/count", { cache: "no-store" });
    return data?.total ?? null;
  } catch {
    return null;
  }
}

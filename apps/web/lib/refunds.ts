import type { ApiClient, components } from "@binah/openapi-client";

export type OrderRefund = components["schemas"]["OrderRefundDto"];
/** `shopReceivesXaf`: the shop's page only; null when nothing was taken from its money. */
export type OrderRefunds = { refunds: OrderRefund[]; shopReceivesXaf: number | null };
/** Whose page: the reader's order, the shop's parcel, or the owner's dispute. */
export type RefundSide = "reader" | "shop" | "owner";

const NONE: OrderRefunds = { refunds: [], shopReceivesXaf: null };

/**
 * What is given back on an order (story 08-07), with the visitor's cookies; none when it cannot be
 * read: the page then shows without those lines.
 */
export async function readRefunds(client: ApiClient, ref: string, side: RefundSide): Promise<OrderRefunds> {
  const at = { params: { path: { ref } }, cache: "no-store" } as const;
  try {
    if (side === "shop") {
      const { data } = await client.GET("/v1/seller/orders/{ref}/refunds", at);
      return data ?? NONE;
    }
    const { data } = side === "reader" ? await client.GET("/v1/orders/{ref}/refunds", at) : await client.GET("/v1/admin/orders/{ref}/refunds", at);
    return data ? { refunds: data.refunds, shopReceivesXaf: null } : NONE;
  } catch {
    return NONE;
  }
}

/** Every sum given back on the order was sent (and there is one). */
export const allRefunded = (refunds: readonly OrderRefund[]) => refunds.length > 0 && refunds.every((refund) => refund.state === "REFUNDED");

/** The causes that give back money set aside, which was never the order's: a payment late or twice, a suspended shop. */
const SET_ASIDE: ReadonlySet<OrderRefund["cause"]> = new Set(["LATE_PAYMENT", "DOUBLE_PAYMENT", "SHOP_SUSPENDED_PAID"]);

/** The order's own money is given back, all of it: its parcel is not to be handed over (story 08-07). */
export const refundedWhole = (refunds: readonly OrderRefund[]) => refunds.some((refund) => refund.whole && !SET_ASIDE.has(refund.cause));

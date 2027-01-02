import type { Order } from "@binah/openapi-client";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { TermsPending } from "@/components/legal/terms-pending";
import { OrderView } from "@/components/cart/order-view";
import { RateShop } from "@/components/reputation/rate-shop";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { readDispute } from "@/lib/disputes";
import { readEscrow } from "@/lib/escrow";
import { readRefunds } from "@/lib/refunds";
import { orderRefOf, readOrder } from "@/lib/orders";
import { readPaymentOrUnread, withoutCode } from "@/lib/payments";
import { requireSession } from "@/lib/session";
import { readOrderRating } from "@/lib/ratings";
import { notFound } from "next/navigation";

const UNPAID: ReadonlySet<Order["status"]> = new Set(["PENDING_PAYMENT", "PAYMENT_EXPIRED", "CANCELLED"]);

/**
 * `/orders/BNH-…` (story 07-01): the buyer's own order, from `/v1/orders/{ref}` with their
 * cookies. Another reader's, or an unknown ref, is the 404 page. Story 07-05: its history, the
 * cancel and « Remettre dans le panier » (client buttons: the `orders` messages go down). Story
 * 11-08: « Écrire à <shop> sur WhatsApp » once the shop accepted, greeting with the recipient's
 * first name, else the account's (an order of 07-01 has no recipient). Story 09-04: the dispute's
 * entry, from `/v1/orders/{ref}/dispute`. Story 08-01: « Payer » while it awaits payment, or the
 * way back to the payment under way, from `/v1/orders/{ref}/payments/current`; read once the order
 * ended unpaid too (the money may come after), and never needed to show the order.
 * Story 08-02: this page shows no code, so none of an Orange payment's `dial` goes down with it.
 * Story 08-13: where a paid order's money stands, from `/v1/orders/{ref}/escrow`; not needed to show it.
 * Story 08-07: what is given back, from `/v1/orders/{ref}/refunds`, whatever the order's status.
 */
export default async function OrderPage({ params }: { params: Promise<{ ref: string }> }) {
  const ref = orderRefOf((await params).ref);
  if (!ref) notFound();
  const here = `${routes.orders}/${ref}`;
  // `requireSession` keeps the page asked for under /orders: signing in returns to this order.
  const access = await requireSession(routes.orders);
  if (!access.user) return <SessionRefresh next={access.next} />;
  if (access.user.termsAccepted === false) return <TermsPending />;
  const client = await visitorApi();
  const [read, dispute, { refunds }] = await Promise.all([readOrder(client, ref), readDispute(client, ref, "reader"), readRefunds(client, ref, "reader")]);
  if (read.kind === "signedOut") return <SessionRefresh next={here} />;
  if (read.kind === "notFound") notFound();
  const payment = UNPAID.has(read.order.status) ? await readPaymentOrUnread(client, ref) : null;
  // Story 08-13: where the money of a paid order stands, under its total.
  const escrow = UNPAID.has(read.order.status) ? null : await readEscrow(client, ref, "reader");
  // Story 09-04: « Un souci avec cette commande ? » while the window is open, or the dispute's link.
  const view = dispute.kind === "view" ? dispute.view : null;
  const disputeEntry = view?.dispute ? ("see" as const) : view && view.openable.length > 0 ? ("open" as const) : null;
  // Story 18-04: the reader's own rating, once the books are handed over.
  const rating = read.order.status === "HANDED_OVER" ? await readOrderRating(client, ref, "reader") : null;
  return (
    <ClientMessages segment="orders">
      <OrderView order={read.order} readerName={access.user.name} disputeEntry={disputeEntry} escrow={escrow} payment={payment?.kind === "payment" ? { ...withoutCode(payment.payment), dial: null } : null} paymentUnread={payment !== null && payment.kind !== "payment" && payment.kind !== "none"} refunds={refunds}>
        {rating ? <RateShop orderRef={ref} storeName={read.order.store.name} view={rating} /> : null}
      </OrderView>
    </ClientMessages>
  );
}

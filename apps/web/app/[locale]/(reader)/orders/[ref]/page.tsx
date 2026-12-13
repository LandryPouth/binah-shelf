import { SessionRefresh } from "@/components/auth/session-refresh";
import { OrderView } from "@/components/cart/order-view";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { orderRefOf, readOrder } from "@/lib/orders";
import { requireSession } from "@/lib/session";
import { notFound } from "next/navigation";

/**
 * `/orders/BNH-…` (story 07-01): the buyer's own order, from `/v1/orders/{ref}` with their
 * cookies. Another reader's, or an unknown ref, is the 404 page. Story 07-05: its history, the
 * cancel and « Remettre dans le panier » (client buttons: the `orders` messages go down). Story
 * 11-08: « Écrire à <shop> sur WhatsApp » once the shop accepted, greeting with the recipient's
 * first name, else the account's (an order of 07-01 has no recipient).
 */
export default async function OrderPage({ params }: { params: Promise<{ ref: string }> }) {
  const ref = orderRefOf((await params).ref);
  if (!ref) notFound();
  const here = `${routes.orders}/${ref}`;
  // `requireSession` keeps the page asked for under /orders: signing in returns to this order.
  const access = await requireSession(routes.orders);
  if (!access.user) return <SessionRefresh next={access.next} />;
  const read = await readOrder(await visitorApi(), ref);
  if (read.kind === "signedOut") return <SessionRefresh next={here} />;
  if (read.kind === "notFound") notFound();
  return (
    <ClientMessages segment="orders">
      <OrderView order={read.order} readerName={access.user.name} />
    </ClientMessages>
  );
}

import { SessionRefresh } from "@/components/auth/session-refresh";
import { OrderView } from "@/components/cart/order-view";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { readOrder } from "@/lib/orders";
import { requireSession } from "@/lib/session";
import { notFound } from "next/navigation";

/**
 * `/orders/BNH-…` (story 07-01): the buyer's own order, from `/v1/orders/{ref}` with their
 * cookies. Another reader's, or an unknown ref, is the 404 page. Bare until story 07-05.
 */
export default async function OrderPage({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  const here = `${routes.orders}/${encodeURIComponent(ref)}`;
  const access = await requireSession(routes.orders);
  if (!access.user) return <SessionRefresh next={access.next} />;
  const read = await readOrder(await visitorApi(), decodeURIComponent(ref));
  if (read.kind === "signedOut") return <SessionRefresh next={here} />;
  if (read.kind === "notFound") notFound();
  return <OrderView order={read.order} />;
}

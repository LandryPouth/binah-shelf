import type { Order } from "@binah/openapi-client";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { PaymentView } from "@/components/payments/payment-view";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { type Locale, withLocale } from "@/lib/locale";
import { routes } from "@/lib/navigation";
import { orderRefOf, readOrder } from "@/lib/orders";
import { paymentHref, readPayment, withoutCode } from "@/lib/payments";
import { allRefunded, readRefunds } from "@/lib/refunds";
import { requireSession } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("orders.payment");
  return { title: t("metaTitle") };
}

/** « C'est payé, {shop} prépare vos livres » holds until the parcel is ready (or a payment read just before its order moved). */
const PREPARING: ReadonlySet<Order["status"]> = new Set(["PENDING_PAYMENT", "PAID", "ACCEPTED"]);

/**
 * `/orders/BNH-…/pay` (story 08-01, boards Paiement and Paiement-mobile): the payment under way,
 * read with the buyer's cookies. Another reader's order, or an unknown ref, is the 404 page; an
 * order nobody asked to pay yet goes back to its page, where « Payer » is; so does a paid
 * one once past its preparation (ready, handed over, cancelled): its page says where it stands. So
 * does money received and already given back (story 08-07).
 */
export default async function OrderPaymentPage({ params }: { params: Promise<{ ref: string; locale: string }> }) {
  const { ref: raw, locale } = await params;
  const ref = orderRefOf(raw);
  if (!ref) notFound();
  const access = await requireSession(routes.orders);
  if (!access.user) return <SessionRefresh next={access.next} />;
  const client = await visitorApi();
  const [order, payment] = await Promise.all([readOrder(client, ref), readPayment(client, ref)]);
  if (order.kind === "signedOut" || payment.kind === "signedOut") return <SessionRefresh next={paymentHref(ref)} />;
  if (order.kind === "notFound") notFound();
  if (payment.kind === "none" || (payment.payment.state === "PAID" && !PREPARING.has(order.order.status))) redirect(withLocale(`${routes.orders}/${ref}`, locale as Locale));
  if (payment.payment.state === "REFUND_DUE" && allRefunded((await readRefunds(client, ref, "reader")).refunds)) redirect(withLocale(`${routes.orders}/${ref}`, locale as Locale));
  return (
    <ClientMessages segment="orders">
      <PaymentView order={order.order} payment={withoutCode(payment.payment)} />
    </ClientMessages>
  );
}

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
import { paymentHref, readPayment } from "@/lib/payments";
import { requireSession } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("orders.payment");
  return { title: t("metaTitle") };
}

/**
 * `/orders/BNH-…/pay` (story 08-01, boards Paiement and Paiement-mobile): the payment under way,
 * read with the buyer's cookies. Another reader's order, or an unknown ref, is the 404 page; an
 * order nobody asked to pay yet goes back to its page, where « Payer » is.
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
  if (payment.kind === "none") redirect(withLocale(`${routes.orders}/${ref}`, locale as Locale));
  return (
    <ClientMessages segment="orders">
      <PaymentView order={order.order} payment={payment.payment} />
    </ClientMessages>
  );
}

import { redirect } from "next/navigation";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { TermsPending } from "@/components/legal/terms-pending";
import { CheckoutView } from "@/components/checkout/checkout-view";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { readCheckout } from "@/lib/checkout";
import { type Locale, withLocale } from "@/lib/locale";
import { routes } from "@/lib/navigation";
import { requireSession } from "@/lib/session";

/**
 * `/checkout` (story 07-04). The layout's guard does not re-run on a soft navigation: the page
 * checks the session itself, beside its data, which comes from `/v1/checkout` with the visitor's
 * cookies. An empty cart, a shop no longer approved, or a line no longer available in its
 * quantity: back to the cart in the page's language, which shows why.
 */
export default async function CheckoutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const access = await requireSession(routes.checkout);
  if (!access.user) return <SessionRefresh next={access.next} />;
  if (access.user.termsAccepted === false) return <TermsPending />;
  const read = await readCheckout(await visitorApi());
  if (read.signedOut) return <SessionRefresh next={routes.checkout} />;
  const { checkout } = read;
  if (!checkout.options || checkout.cart.items.length === 0 || checkout.cart.items.some((item) => item.available < item.quantity)) redirect(withLocale(routes.cart, locale as Locale));
  return (
    <ClientMessages segment="checkout">
      <CheckoutView checkout={checkout} />
    </ClientMessages>
  );
}

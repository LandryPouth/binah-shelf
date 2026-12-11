import { SessionRefresh } from "@/components/auth/session-refresh";
import { CartView } from "@/components/cart/cart-view";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { readCart } from "@/lib/cart";
import { routes } from "@/lib/navigation";
import { requireSession } from "@/lib/session";
import { storeHref } from "@/lib/stores";

/**
 * `/cart` (story 07-01). The layout's guard does not re-run on a soft navigation: the page checks
 * the session itself, beside its data, which comes from `/v1/cart` with the visitor's cookies.
 */
export default async function CartPage() {
  const access = await requireSession(routes.cart);
  if (!access.user) return <SessionRefresh next={access.next} />;
  const read = await readCart(await visitorApi());
  if (read.signedOut) return <SessionRefresh next={routes.cart} />;
  return (
    <ClientMessages segment="cart">
      <CartView cart={read.cart} shopHref={read.cart.store ? storeHref(read.cart.store.slug) : null} />
    </ClientMessages>
  );
}

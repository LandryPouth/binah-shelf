import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { TermsPending } from "@/components/legal/terms-pending";
import { CartView } from "@/components/cart/cart-view";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { readCart } from "@/lib/cart";
import { routes } from "@/lib/navigation";
import { requireSession } from "@/lib/session";
import { storeHref } from "@/lib/stores";

/**
 * `/cart` (stories 07-01, 07-02). The layout's guard does not re-run on a soft navigation: the
 * page checks the session itself, beside its data, which comes from `/v1/cart` with the visitor's
 * cookies. The shop's row (its page, « Bastos, Yaoundé ») is built here: `lib/stores` is server-only.
 */
export default async function CartPage() {
  const access = await requireSession(routes.cart);
  if (!access.user) return <SessionRefresh next={access.next} />;
  if (access.user.termsAccepted === false) return <TermsPending />;
  const read = await readCart(await visitorApi());
  if (read.signedOut) return <SessionRefresh next={routes.cart} />;
  const { store } = read.cart;
  const tFilters = await getTranslations("search.filters");
  const tBook = await getTranslations("book");
  const shop = store ? { href: storeHref(store.slug), where: tBook("where", { district: store.district, city: tFilters(`cities.${store.city}`) }) } : null;
  return (
    <ClientMessages segment="cart">
      <CartView cart={read.cart} shop={shop} />
    </ClientMessages>
  );
}

"use client";

import type { Cart, CartLine } from "@binah/openapi-client";
import { formatXaf } from "@binah/shared";
import { BookCover } from "@binah/ui/components/book-cover";
import { Button } from "@binah/ui/components/button";
import { EmptyState } from "@binah/ui/components/states";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { eyebrowClass, sectionTitleClass } from "@/components/home/section-head";
import { orderHref, placeOrder } from "@/lib/cart";
import { routes } from "@/lib/navigation";
import { useOverlays } from "@/lib/overlays";
import { listingHref } from "@/lib/search";

/**
 * `/cart` (story 07-01, boards Panier and Panier-mobile, structure only: quantities, removal and
 * « Aussi chez » are story 07-02). Every figure comes from the API (`GET /v1/cart`): the lines at
 * their current price, the books' total. « Passer la commande » creates the order (`POST
 * /v1/orders`) with a key made once per cart content, so a double tap or a retry never orders twice,
 * then opens the order's page. Until story 07-04, the order is collected at the shop.
 */
export function CartView({ cart, shopHref }: { cart: Cart; /** The shop's page, built on the server (`lib/stores` is server-only). */ shopHref: string | null }) {
  const t = useTranslations("cart");
  if (cart.items.length === 0) return <EmptyCart />;
  const count = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <div data-slot="cart" className="pb-24">
      <header className="pb-5 desktop:pb-[30px]">
        <p className={eyebrowClass}>{t("eyebrow")}</p>
        <h1 className={cn("mt-3 text-ink", sectionTitleClass)}>{t("title")}</h1>
      </header>
      <div className="grid gap-8 desktop:grid-cols-[minmax(0,1fr)_340px] desktop:items-start desktop:gap-11">
        <section aria-labelledby="cart-shop" className="min-w-0 rounded-dialog border border-line bg-surface p-4.5 desktop:p-6">
          {cart.store && shopHref ? (
            <div className="flex items-center gap-3 border-b border-line pb-4">
              <span aria-hidden="true" className="flex size-11 flex-none items-center justify-center rounded-full bg-accent-soft font-semibold text-accent-strong">
                {cart.store.name.charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0">
                <Link id="cart-shop" href={shopHref} className={cn("font-semibold text-ink no-underline hover:text-accent-strong", focusRing)}>
                  {cart.store.name}
                </Link>
                <span className="block text-[12.5px] text-muted">{cart.store.district}</span>
              </span>
            </div>
          ) : (
            <h2 id="cart-shop" className="sr-only">
              {t("lines")}
            </h2>
          )}
          <ul aria-label={t("lines")} className="divide-y divide-line">
            {cart.items.map((item) => (
              <CartRow key={item.copy.listingId} item={item} />
            ))}
          </ul>
          <p className="mt-4 rounded-tile bg-mist px-3.5 py-3 text-[13.5px] text-ink-2">
            <b className="font-semibold text-ink">{t("oneShop")}</b> {t("oneShopText")}
          </p>
        </section>
        {/* A new key per cart content: an order retried after the cart changed is a new order. */}
        <Summary key={cartContent(cart)} count={count} booksXaf={cart.booksXaf} />
      </div>
    </div>
  );
}

/** What the cart holds, line by line: the order's key is made anew whenever it changes. */
function cartContent(cart: Cart): string {
  return cart.items.map((item) => `${item.copy.listingId}:${item.quantity}`).join(",");
}

function CartRow({ item }: { item: CartLine }) {
  const t = useTranslations("cart");
  const tBook = useTranslations("book");
  const { copy } = item;
  const href = listingHref(copy.book.slug, copy.listingId);
  return (
    <li data-slot="cart-line" className="grid grid-cols-[64px_minmax(0,1fr)_auto] gap-3.5 py-4 desktop:grid-cols-[84px_minmax(0,1fr)_auto] desktop:gap-5">
      <Link href={href} aria-hidden="true" tabIndex={-1} className="block">
        <span className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-tile bg-mist">
          <BookCover
            title={copy.book.title}
            author={copy.book.author}
            photo={copy.photoUrl ? { src: copy.photoUrl, alt: "" } : undefined}
            className={copy.photoUrl ? "w-full" : "w-[70%]"}
          />
        </span>
      </Link>
      <div className="min-w-0">
        <Link href={href} className={cn("block font-serif text-[20px] leading-[1.1] text-ink no-underline hover:text-accent-strong desktop:text-[22px]", focusRing)}>
          {copy.book.title}
        </Link>
        <span className="block text-[13px] text-muted">{copy.book.author}</span>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-[12.5px]">
          <span className="rounded-full bg-mist px-2.5 py-0.5 text-ink-2">{tBook(`conditions.${copy.condition}`)}</span>
          <span className="text-muted">{t("quantity", { count: item.quantity })}</span>
          {item.available < item.quantity ? <span className="font-semibold text-accent-strong">{t("short", { count: item.available })}</span> : null}
        </p>
      </div>
      <span className="self-start font-mono text-[17px] whitespace-nowrap text-ink desktop:text-lg">{formatXaf(copy.priceXaf * item.quantity)}</span>
    </li>
  );
}

/** « Récapitulatif »: the books' total from the API, pickup at the shop, and « Passer la commande ». */
function Summary({ count, booksXaf }: { count: number; booksXaf: number }) {
  const t = useTranslations("cart");
  const router = useRouter();
  const { openModal } = useOverlays();
  // One key per cart content (plan « Technical Notes », review round 1): kept across retries of
  // the same cart, new once the cart changes (the parent remounts this summary) or an order is made.
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);

  async function order() {
    setBusy(true);
    const outcome = await placeOrder(idempotencyKey);
    if (outcome.ok) {
      setIdempotencyKey(crypto.randomUUID());
      router.push(orderHref(outcome.order.ref));
      return;
    }
    setBusy(false);
    if (outcome.error === "signedOut") openModal("login", { next: routes.cart });
    else {
      toast.error(outcome.error === "refused" ? outcome.message : t("errors.failed"));
      // A line taken meanwhile, an emptied cart: the page shows the cart as it now is.
      if (outcome.error === "refused") router.refresh();
    }
  }

  return (
    <aside aria-labelledby="cart-summary" className="rounded-dialog border border-line bg-surface p-4.5 desktop:sticky desktop:top-24 desktop:p-6">
      <h2 id="cart-summary" className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">
        {t("summary")}
      </h2>
      <dl className="mt-3 text-[14.5px]">
        <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.5">
          <dt className="text-ink-2">{t("books", { count })}</dt>
          <dd className="font-mono text-ink">{formatXaf(booksXaf)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.5">
          <dt className="text-ink-2">{t("handover")}</dt>
          <dd className="text-[13.5px] text-muted">{t("pickup")}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-3">
          <dt className="font-semibold text-ink">{t("total")}</dt>
          <dd className="font-mono text-[22px] text-ink">{formatXaf(booksXaf)}</dd>
        </div>
      </dl>
      <Button type="button" onClick={order} disabled={busy} className="mt-3 h-12 w-full text-[15px]">
        {t("order")}
      </Button>
      <p className="mt-3.5 text-[12.5px] text-muted">{t("holdNote")}</p>
    </aside>
  );
}

/** Board Etats: « Votre panier attend son premier livre. » */
function EmptyCart() {
  const t = useTranslations("cart.empty");
  return (
    <EmptyState
      linkAs={Link}
      level={1}
      art="empty"
      label={t("label")}
      title={t("title")}
      description={t("description")}
      actions={[{ href: routes.search, label: t("action"), variant: "ink" }]}
    />
  );
}

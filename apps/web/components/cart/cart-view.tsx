"use client";

import type { Cart, ShelfCopy as ListingCopy } from "@binah/openapi-client";
import { formatXaf } from "@binah/shared";
import { BookCover } from "@binah/ui/components/book-cover";
import { Button } from "@binah/ui/components/button";
import { GlassBar } from "@binah/ui/components/glass-bar";
import { EmptyState } from "@binah/ui/components/states";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { eyebrowClass, sectionTitleClass } from "@/components/home/section-head";
import { type CartFailure, orderHref, placeOrder, putCartItem } from "@/lib/cart";
import { setCartCount } from "@/lib/cart-count";
import { routes } from "@/lib/navigation";
import { useOverlays } from "@/lib/overlays";
import { listingHref } from "@/lib/search";
import { CartLine } from "./cart-line";

/** The shop's row, built on the server: its page (`lib/stores` is server-only) and « Bastos, Yaoundé ». */
export type CartShop = { href: string; where: string };

/**
 * `/cart` (stories 07-01, 07-02; boards Panier and Panier-mobile). Every figure comes from the
 * API: the page's `GET /v1/cart` first, then each answer of a change (a quantity, a removal, a
 * suggestion added), which also moves the bag's count (`setCartCount`). The summary is a column
 * on a computer and a `GlassBar` on a phone. « Passer la commande » waits for every line to be
 * orderable (`state` OK): the reader removes or lowers a line, nothing is fixed silently.
 * « Passer la commande » creates the order with a key made once per cart content, so a double
 * tap or a retry never orders twice, while a cart changed since is a new order (07-01 review).
 * Both order buttons wait while any change is on its way (a quantity, a removal, a suggestion
 * added): the order is always the cart the reader sees, never one a late answer changes after it
 * (review 2).
 */
export function CartView({ cart: initial, shop }: { cart: Cart; shop: CartShop | null }) {
  const t = useTranslations("cart");
  const router = useRouter();
  const [cart, setCart] = useState(initial);
  // The page read the cart again (a refresh after a change): it wins, from this render on.
  const [read, setRead] = useState(initial);
  if (read !== initial) {
    setRead(initial);
    setCart(initial);
  }

  function answered(next: Cart) {
    setCart(next);
    setCartCount(next.count);
  }
  function failed(failure: CartFailure) {
    if (failure.error === "refused") toast.error(failure.message);
    else if (failure.error === "signedOut") router.refresh();
    else toast.error(t("errors.failed"));
  }
  // Changes on their way: the order waits for every one of them.
  const [inFlight, setInFlight] = useState(0);
  const started = () => setInFlight((count) => count + 1);
  // Every change settled: the server's word (the bag in the layout, the cart) catches up.
  const settled = () => {
    setInFlight((count) => Math.max(0, count - 1));
    router.refresh();
  };

  if (cart.items.length === 0) return <EmptyCart />;
  const orderable = cart.items.every((item) => item.state === "OK");
  const onlyLow = !orderable && cart.items.every((item) => item.state === "OK" || item.state === "LOW");
  return (
    <div data-slot="cart" className="pb-28 desktop:pb-24">
      <header className="pb-5 desktop:pb-[30px]">
        <p className={eyebrowClass}>{t("eyebrow")}</p>
        <h1 className={cn("mt-3 text-ink", sectionTitleClass)}>{t("title")}</h1>
      </header>
      <div className="grid gap-8 desktop:grid-cols-[minmax(0,1fr)_340px] desktop:items-start desktop:gap-11">
        <div className="min-w-0">
          <section aria-labelledby="cart-shop" className="rounded-dialog border border-line bg-surface p-4.5 desktop:p-6">
            {cart.store && shop ? (
              <div className="flex items-center gap-3 border-b border-line pb-4">
                <span aria-hidden="true" className="flex size-11 flex-none items-center justify-center rounded-full bg-accent-soft font-semibold text-accent-strong">
                  {cart.store.name.charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <Link id="cart-shop" href={shop.href} className={cn("font-semibold text-ink no-underline hover:text-accent-strong", focusRing)}>
                    {cart.store.name}
                  </Link>
                  <span className="block text-[12.5px] text-muted">{shop.where}</span>
                </span>
                <span className="hidden h-6.5 items-center gap-1.5 rounded-full bg-ok-soft px-2.5 text-xs font-semibold whitespace-nowrap text-ok before:size-1.75 before:rounded-full before:bg-current desktop:inline-flex">
                  {t("verified")}
                </span>
              </div>
            ) : (
              <h2 id="cart-shop" className="sr-only">
                {t("lines")}
              </h2>
            )}
            <ul aria-label={t("lines")} className="divide-y divide-line">
              {cart.items.map((item) => (
                <CartLine key={item.copy.listingId} item={item} onCart={answered} onFailure={failed} onStarted={started} onSettled={settled} />
              ))}
            </ul>
          </section>
          <p className="mt-4 rounded-tile bg-mist px-3.5 py-3 text-[13.5px] text-ink-2">
            <b className="font-semibold text-ink">{t("oneShop")}</b> {t("oneShopText")}
          </p>
          {cart.store ? <Suggestions shop={cart.store.name} copies={cart.suggestions} onCart={answered} onFailure={failed} onStarted={started} onSettled={settled} /> : null}
        </div>
        {/* A new key per cart content: an order retried after the cart changed is a new order. */}
        <Summary key={cartContent(cart)} cart={cart} orderable={orderable} onlyLow={onlyLow} waiting={inFlight > 0} />
      </div>
    </div>
  );
}

/** What the cart holds, line by line: the order's key is made anew whenever it changes. */
function cartContent(cart: Cart): string {
  return cart.items.map((item) => `${item.copy.listingId}:${item.quantity}`).join(",");
}

/** « Passer la commande » and « Commander »: the order of the reader's cart, once per cart content. */
function useOrder() {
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
  return { order, busy };
}

/**
 * « Récapitulatif » (computer) and the glass bar (phone): the API's count and books' total,
 * pickup at the shop until story 07-04, and the order. Disabled while a line is not orderable or
 * a change is on its way (`waiting`).
 */
function Summary({ cart, orderable, onlyLow, waiting }: { cart: Cart; orderable: boolean; onlyLow: boolean; waiting: boolean }) {
  const t = useTranslations("cart");
  const { order, busy } = useOrder();
  return (
    <>
      <aside aria-labelledby="cart-summary" className="hidden desktop:sticky desktop:top-24 desktop:block">
        <div className="rounded-dialog border border-line bg-surface p-6">
          <h2 id="cart-summary" className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">
            {t("summary")}
          </h2>
          <dl className="mt-3 text-[14.5px]">
            <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.5">
              <dt className="text-ink-2">{t("books", { count: cart.count })}</dt>
              <dd className="font-mono text-ink">{formatXaf(cart.booksXaf)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.5">
              <dt className="text-ink-2">{t("handover")}</dt>
              <dd className="text-[13.5px] text-muted">{t("pickup")}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="font-semibold text-ink">{t("total")}</dt>
              <dd className="font-mono text-[22px] text-ink">{formatXaf(cart.booksXaf)}</dd>
            </div>
          </dl>
          <Button type="button" onClick={order} disabled={busy || waiting || !orderable} className="mt-3 h-12 w-full text-[15px]">
            {t("order")}
          </Button>
          {orderable ? null : <p className="mt-2.5 text-[12.5px] font-semibold text-ink-2">{onlyLow ? t("blockedLow") : t("blocked")}</p>}
          <p className="mt-3.5 text-[12.5px] text-muted">{t("holdNote")}</p>
        </div>
        <p className="mt-3.5 rounded-tile bg-ok-soft px-3.5 py-3 text-[13px] text-ink-2">{t("payNote")}</p>
      </aside>
      <GlassBar
        data-slot="cart-bar"
        className="inset-x-3.5 bottom-[calc(68px+1rem+10px+env(safe-area-inset-bottom))] mx-auto max-w-[420px] rounded-dialog pb-3 pl-4.5 desktop:hidden"
      >
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="text-xs text-muted">{t("barBooks", { count: cart.count })}</span>
          <span className="font-mono text-xl text-ink">{formatXaf(cart.booksXaf)}</span>
        </span>
        <Button type="button" onClick={order} disabled={busy || waiting || !orderable} className="h-11 px-5 text-[14.5px]">
          {t("barOrder")}
        </Button>
      </GlassBar>
    </>
  );
}

/**
 * « Aussi chez Page 237 · Même colis, même livraison. »: the API's suggestions (other copies in
 * stock of the cart's shop, none already in it), each opening its book, with « + Ajouter ».
 * None: no section (the page never shows an empty row).
 */
function Suggestions({
  shop,
  copies,
  onCart,
  onFailure,
  onStarted,
  onSettled,
}: {
  shop: string;
  copies: ListingCopy[];
  onCart: (cart: Cart) => void;
  onFailure: (failure: CartFailure) => void;
  onStarted: () => void;
  onSettled: () => void;
}) {
  const t = useTranslations("cart");
  if (copies.length === 0) return null;
  return (
    <section aria-labelledby="cart-also" className="mt-11">
      <h2 id="cart-also" className="font-serif text-[28px] leading-[1.05] text-ink desktop:text-[32px]">
        {t("alsoAt", { shop })}
      </h2>
      <p className="mt-1.5 text-[13.5px] text-muted">{t("alsoAtNote")}</p>
      <ul aria-label={t("suggestions", { shop })} className="mt-4.5 grid grid-cols-2 gap-3.5 desktop:grid-cols-4">
        {copies.map((copy) => (
          <Suggestion key={copy.listingId} copy={copy} onCart={onCart} onFailure={onFailure} onStarted={onStarted} onSettled={onSettled} />
        ))}
      </ul>
    </section>
  );
}

function Suggestion({
  copy,
  onCart,
  onFailure,
  onStarted,
  onSettled,
}: {
  copy: ListingCopy;
  onCart: (cart: Cart) => void;
  onFailure: (failure: CartFailure) => void;
  onStarted: () => void;
  onSettled: () => void;
}) {
  const t = useTranslations("cart");
  const [busy, setBusy] = useState(false);
  const price = formatXaf(copy.priceXaf);

  async function add() {
    setBusy(true);
    onStarted();
    const outcome = await putCartItem(copy.listingId, 1);
    setBusy(false);
    if (outcome.ok) {
      toast.success(t("added"));
      onCart(outcome.cart);
    } else onFailure(outcome);
    onSettled();
  }

  return (
    <li data-slot="cart-suggestion" className="min-w-0">
      <Link href={listingHref(copy.book.slug, copy.listingId)} className={cn("block text-ink no-underline", focusRing)}>
        <span className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-tile bg-mist">
          <BookCover
            title={copy.book.title}
            author={copy.book.author}
            photo={copy.photoUrl ? { src: copy.photoUrl, alt: "" } : undefined}
            className={copy.photoUrl ? "w-full" : "w-[70%]"}
          />
        </span>
        <span className="mt-2.5 block truncate font-serif text-[18px] leading-tight">{copy.book.title}</span>
      </Link>
      <span className="mt-1.5 flex items-center justify-between gap-2">
        <span className="font-mono text-sm text-ink">{price}</span>
        <Button
          type="button"
          variant="outline"
          aria-label={t("addSuggestionNamed", { title: copy.book.title, price })}
          disabled={busy}
          onClick={add}
          className="h-11 rounded-full px-3 text-[13px] desktop:h-[30px]"
        >
          {t("addSuggestion")}
        </Button>
      </span>
    </li>
  );
}

/** Board Etats: « Votre panier attend son premier livre. », the page's full height. */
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

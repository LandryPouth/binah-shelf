"use client";

import type { Cart, CartLine as CartLineData } from "@binah/openapi-client";

import { BookCover } from "@binah/ui/components/book-cover";
import { Button } from "@binah/ui/components/button";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { type CartFailure, removeCartItem } from "@/lib/cart";
import { useLineQuantity } from "@/lib/cart-sync";
import { listingHref } from "@/lib/search";
import { useFormat } from "@/lib/format";
import { CopyLanguage } from "@/components/catalog/copy-language";

/** At most this many copies of one line (the API's `CART_LINE_MAX`): the stepper's + stops there too. */
const LINE_MAX = 99;

/** The stepper's − and +: shadcn `Button`s, 44 px targets (the board's `.qty`). */
const stepButton = "size-11 rounded-full text-lg font-medium text-ink hover:bg-mist disabled:text-line-strong";

/**
 * One line of `/cart` (story 07-02, board Panier): cover, title, author, condition, the stock
 * line, the stepper « − n + » (+ stops at what the shop has available; − on a line asking more
 * than available brings it straight to what is available, as the API never saves more), « Retirer »
 * and the price.
 * A line sold out is dimmed with « Plus en stock », a withdrawn one with « Plus disponible »; both
 * keep only « Retirer ». The quantity goes to the API one request at a time (`useLineQuantity`);
 * every figure shown after an answer is the API's. « Retirer » waits while a quantity is on its
 * way, and − / + wait while a removal is, so a late PUT never puts back a line just removed
 * (reviews 2 and 3).
 */
export function CartLine({
  item,
  onCart,
  onFailure,
  onStarted,
  onSettled,
}: {
  item: CartLineData;
  /** An answer of the API: the cart as it now is. */
  onCart: (cart: Cart) => void;
  /** A refusal or a failure, for the page to say and read the cart again. */
  onFailure: (failure: CartFailure) => void;
  /** A change of this line is on its way (a quantity run, a removal): the page holds the order. */
  onStarted: () => void;
  /** Nothing more on its way for this change. */
  onSettled: () => void;
}) {
  const format = useFormat();
  const t = useTranslations("cart");
  const tBook = useTranslations("book");
  const { copy } = item;
  const title = copy.book.title;
  // In button names and the toast, the language too when not the page's: two copies of one title told apart by ear (story 15-15).
  const named = format.copyTitle(title, copy.language);
  const href = listingHref(copy.book.slug, copy.listingId);
  const [quantity, setQuantity, sending] = useLineQuantity(copy.listingId, item.quantity, {
    started: onStarted,
    answered: onCart,
    refused: onFailure,
    settled: onSettled,
  });
  const [removing, setRemoving] = useState(false);
  const gone = item.state === "SOLD_OUT" || item.state === "WITHDRAWN";

  async function remove() {
    setRemoving(true);
    onStarted();
    const outcome = await removeCartItem(copy.listingId);
    setRemoving(false);
    if (outcome.ok) {
      toast.success(t("removed", { title: named }));
      onCart(outcome.cart);
    } else onFailure(outcome);
    onSettled();
  }

  return (
    <li
      data-slot="cart-line"
      data-state={item.state}
      className="grid grid-cols-[64px_minmax(0,1fr)_auto] gap-3.5 py-4 desktop:grid-cols-[84px_minmax(0,1fr)_auto] desktop:gap-5"
    >
      <Link href={href} aria-hidden="true" tabIndex={-1} className={cn("block", gone && "opacity-50")}>
        <span className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-tile bg-mist">
          <BookCover
            title={title}
            author={copy.book.author}
            photo={copy.photoUrl ? { src: copy.photoUrl, alt: "" } : undefined}
            className={copy.photoUrl ? "w-full" : "w-[70%]"}
          />
        </span>
      </Link>
      <div className="min-w-0">
        <div className={cn(gone && "opacity-50")}>
          <Link href={href} className={cn("block font-serif text-[20px] leading-[1.1] text-ink no-underline hover:text-accent-strong desktop:text-[22px]", focusRing)}>
            {title}
          </Link>
          <span className="block text-[13px] text-muted">{copy.book.author}</span>
          <CopyLanguage language={copy.language} beforePaying className="block text-[13px] text-muted" />
        </div>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-[12.5px]">
          <span className={cn("rounded-full bg-mist px-2.5 py-0.5 text-ink-2", gone && "opacity-50")}>{tBook(`conditions.${copy.condition}`)}</span>
          <StockLine item={item} />
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3.5">
          {gone ? null : (
            <span className="inline-flex h-11 items-center rounded-full shadow-line-strong">
              <Button
                type="button"
                variant="ghost"
                aria-label={t("less", { title: named })}
                disabled={removing || quantity <= 1}
                onClick={() => setQuantity(Math.min(quantity - 1, item.available))}
                className={stepButton}
              >
                <span aria-hidden="true">−</span>
              </Button>
              <span data-slot="line-quantity" aria-hidden="true" className="min-w-[26px] text-center font-mono text-sm font-medium text-ink tabular-nums">
                {quantity}
              </span>
              <span className="sr-only" aria-live="polite">
                {t("quantityOf", { count: quantity, title: named })}
              </span>
              <Button
                type="button"
                variant="ghost"
                aria-label={t("more", { title: named })}
                disabled={removing || quantity >= Math.min(item.available, LINE_MAX)}
                onClick={() => setQuantity(quantity + 1)}
                className={stepButton}
              >
                <span aria-hidden="true">+</span>
              </Button>
            </span>
          )}
          <Button
            type="button"
            variant="bare"
            aria-label={t("removeNamed", { title: named })}
            disabled={removing || sending}
            onClick={remove}
            className="h-11 rounded-full px-1 text-[13px] text-muted underline-offset-4 hover:text-ink hover:underline"
          >
            {t("remove")}
          </Button>
        </div>
      </div>
      <span className={cn("self-start font-mono text-[17px] whitespace-nowrap text-ink desktop:text-lg", gone && "opacity-50")}>{format.price(copy.priceXaf)}</span>
    </li>
  );
}

/** « 3 en stock », « Plus que 1 en stock » (in the accent), « Plus en stock », « Plus disponible »: from the API's state. */
function StockLine({ item }: { item: CartLineData }) {
  const t = useTranslations("cart");
  if (item.state === "WITHDRAWN") return <span className="font-semibold text-ink-2">{t("withdrawn")}</span>;
  if (item.state === "SOLD_OUT") return <span className="font-semibold text-ink-2">{t("soldOut")}</span>;
  if (item.state === "LOW" || item.available === 1) return <span className="font-semibold text-accent-strong">{t("stockLast", { count: item.available })}</span>;
  return <span className="text-muted">{t("stock", { count: item.available })}</span>;
}

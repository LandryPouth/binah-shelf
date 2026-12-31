"use client";

import { Button } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { useTranslations } from "next-intl";
import { useFormat } from "@/lib/format";

/** The copy the reader tried to add, and its shop (« Feuillets », « Douala »). */
export type ConflictCopy = { title: string; language?: string | null; seller: { name: string; city: string } };

/**
 * « Votre panier est chez Page 237 » (story 07-02, board Panier-conflit-mobile): the one overlay
 * (a drawer on a phone, a dialog on a computer) when « Ajouter au panier » meets a cart of another
 * shop (409 `CART_OTHER_SHOP`). Three actions, decided by the owner on 07/12/2026: finish the
 * order at the cart's shop (`/cart`, nothing added), empty the cart and add this book (one
 * atomic request), or keep the book on the shelf (nothing in the cart). `cartShop` is the shop
 * the API named; `null` when it named none (its shop is no longer approved).
 */
export function CartConflict({
  open,
  onOpenChange,
  copy,
  cartShop,
  busy,
  onFinish,
  onReplace,
  onKeep,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  copy: ConflictCopy;
  cartShop: { name: string } | null;
  busy: boolean;
  onFinish: () => void;
  onReplace: () => void;
  onKeep: () => void;
}) {
  const t = useTranslations("cart.conflict");
  const format = useFormat();
  const initial = (name: string) => name.charAt(0).toUpperCase();
  return (
    <Overlay
      open={open}
      onOpenChange={onOpenChange}
      closeLabel={t("close")}
      title={cartShop ? t("title", { shop: cartShop.name }) : t("titleUnnamed")}
      description={t.rich("text", { title: format.copyTitle(copy.title, copy.language), seller: copy.seller.name, city: copy.seller.city, b: (chunks) => <b className="font-semibold text-ink">{chunks}</b> })}
      footer={
        <div data-slot="cart-conflict-actions" className="flex w-full flex-col gap-2.5">
          <Button type="button" variant="ink" disabled={busy} onClick={onFinish} className="h-12 w-full text-[15px]">
            {cartShop ? t("finish", { shop: cartShop.name }) : t("finishUnnamed")}
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={onReplace} className="h-12 w-full text-[15px]">
            {t("replace")}
          </Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={onKeep} className="h-12 w-full text-[15px]">
            {t("keep")}
          </Button>
        </div>
      }
    >
      {/* The two shops, the cart's then the book's (board Panier-conflit-mobile). */}
      <div aria-hidden="true" className="flex items-center gap-2.5">
        <span className="flex size-10 items-center justify-center rounded-full bg-accent-soft font-semibold text-accent-strong">
          {cartShop ? initial(cartShop.name) : "?"}
        </span>
        <span className="text-muted">→</span>
        <span className="flex size-10 items-center justify-center rounded-full bg-mist font-semibold text-ink-2">{initial(copy.seller.name)}</span>
      </div>
    </Overlay>
  );
}

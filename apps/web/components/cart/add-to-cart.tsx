"use client";

import { Button } from "@binah/ui/components/button";
import { errorText } from "@/lib/api-errors";
import { cn } from "@binah/ui/lib/utils";
import { useRouter } from "@/i18n/navigation";
import { useTrackLoading } from "@/lib/loading";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { type CartFailure, conflictShop, putCartItem } from "@/lib/cart";
import { setCartCount } from "@/lib/cart-count";
import { routes } from "@/lib/navigation";
import { useOverlays, withParams } from "@/lib/overlays";
import type { ShelfError } from "@/lib/shelf";
import { keptState, want } from "@/lib/shelf-sync";
import { CartConflict, type ConflictCopy } from "./cart-conflict";

/**
 * « Ajouter au panier » on one offer of the book page (stories 07-01, 07-02; boards Livre and
 * Livre-mobile). Signed out, it opens the sign-in modal with `next` back to this very copy
 * (`?listing=<id>`, whatever offer the address marked before), and adds nothing until tapped
 * again (as the heart, story 06-06). Signed in, it puts one copy in the cart: « Livre ajouté à
 * votre panier. » with « Voir » → `/cart` (board Toasts), and the bag's count follows. A cart of
 * another shop opens the conflict drawer (`CartConflict`); any other refusal shows the API's own
 * French words.
 */
export function AddToCart({
  listingId,
  userId,
  label,
  copy,
  kept = false,
  inCart = false,
  className,
}: {
  listingId: string;
  userId: string | null;
  label: string;
  /** The book and its shop, for the conflict drawer. */
  copy: ConflictCopy;
  /** Whether the server said the copy is on the reader's shelf (the drawer's « Garder »). */
  kept?: boolean;
  /**
   * Whether the server said the copy is already in the reader's cart: the button then sends
   * nothing (a put would set its quantity back to 1) and says so, with the way to `/cart`.
   */
  inCart?: boolean;
  className?: string;
}) {
  const t = useTranslations("cart");
  const tAll = useTranslations();
  const tShelf = useTranslations("shelf");
  const tStates = useTranslations("states");
  const router = useRouter();
  const trackLoading = useTrackLoading();
  const { openModal, pathname, params } = useOverlays();
  const [busy, setBusy] = useState(false);
  /** Back to the copy tapped, not the one the address happened to mark, without the modal's parameters. */
  const backToThisCopy = () =>
    withParams(pathname, params.toString(), { modal: null, next: null, social: null, social_provider: null, listing: listingId });
  const [conflict, setConflict] = useState<{ shop: { name: string } | null } | null>(null);

  function added(count: number) {
    setCartCount(count);
    toast.success(t("added"), { action: { label: t("see"), onClick: () => router.push(routes.cart) } });
    router.refresh();
  }

  function failed(outcome: CartFailure) {
    if (outcome.error === "signedOut") openModal("login", { next: backToThisCopy() });
    else if (outcome.error === "rateLimited") toast.error(tStates("rateLimited"));
    else toast.error(outcome.error === "refused" ? errorText(tAll, outcome) : t("errors.failed"));
  }

  async function add() {
    if (userId === null) {
      openModal("login", { next: backToThisCopy() });
      return;
    }
    if (inCart) {
      toast.info(t("alreadyIn"), { action: { label: t("see"), onClick: () => router.push(routes.cart) } });
      return;
    }
    setBusy(true);
    const outcome = await trackLoading(putCartItem(listingId, 1));
    setBusy(false);
    if (outcome.ok) added(outcome.cart.count);
    else if (outcome.error === "refused" && outcome.code === "CART_OTHER_SHOP") setConflict({ shop: conflictShop(outcome) });
    else failed(outcome);
  }

  async function replace() {
    setBusy(true);
    const outcome = await trackLoading(putCartItem(listingId, 1, { replace: true }));
    setBusy(false);
    setConflict(null);
    if (outcome.ok) added(outcome.cart.count);
    else failed(outcome);
  }

  function finish() {
    setConflict(null);
    router.push(routes.cart);
  }

  /** « Garder ce livre dans mon étagère »: the heart's own sync (06-06), so the page's hearts follow. */
  function keep() {
    setConflict(null);
    if (userId === null) return;
    if (keptState(userId, listingId, kept)) {
      toast.success(t("conflict.kept"));
      return;
    }
    want(userId, listingId, true, kept, {
      refused: (error: ShelfError) => {
        if (error === "signedOut") openModal("login", { next: backToThisCopy() });
        else toast.error(tShelf(`errors.${error}`));
      },
      changed: () => {
        toast.success(t("conflict.kept"));
        router.refresh();
      },
    });
  }

  return (
    <>
      <Button type="button" onClick={add} disabled={busy} aria-label={label} className={cn("h-[38px] px-4 text-[13.5px]", className)}>
        {t("add")}
      </Button>
      {conflict ? (
        <CartConflict
          open
          onOpenChange={(open) => (open ? null : setConflict(null))}
          copy={copy}
          cartShop={conflict.shop}
          busy={busy}
          onFinish={finish}
          onReplace={replace}
          onKeep={keep}
        />
      ) : null}
    </>
  );
}

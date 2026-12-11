"use client";

import { Button } from "@binah/ui/components/button";
import { cn } from "@binah/ui/lib/utils";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { putCartItem } from "@/lib/cart";
import { routes } from "@/lib/navigation";
import { useOverlays, withParams } from "@/lib/overlays";

/**
 * « Ajouter au panier » on one offer of the book page (story 07-01, boards Livre and Livre-mobile).
 * Signed out, it opens the sign-in modal with `next` back to this very copy (`?listing=<id>`,
 * whatever offer the address marked before), and adds nothing
 * until tapped again (as the heart, story 06-06). Signed in, it puts one copy in the cart:
 * « Livre ajouté à votre panier. » with « Voir » → `/cart` (board Toasts); a refusal (another
 * shop's cart, a copy no longer available) shows the API's own French words.
 */
export function AddToCart({ listingId, userId, label, className }: { listingId: string; userId: string | null; label: string; className?: string }) {
  const t = useTranslations("cart");
  const router = useRouter();
  const { openModal, pathname, params } = useOverlays();
  const [busy, setBusy] = useState(false);
  /** Back to the copy tapped, not the one the address happened to mark, without the modal's parameters. */
  const backToThisCopy = () =>
    withParams(pathname, params.toString(), { modal: null, next: null, social: null, social_provider: null, listing: listingId });

  async function add() {
    if (userId === null) {
      openModal("login", { next: backToThisCopy() });
      return;
    }
    setBusy(true);
    const outcome = await putCartItem(listingId, 1);
    setBusy(false);
    if (outcome.ok) {
      toast.success(t("added"), { action: { label: t("see"), onClick: () => router.push(routes.cart) } });
      router.refresh();
    } else if (outcome.error === "signedOut") openModal("login", { next: backToThisCopy() });
    else toast.error(outcome.error === "refused" ? outcome.message : t("errors.failed"));
  }

  return (
    <Button type="button" onClick={add} disabled={busy} aria-label={label} className={cn("h-[38px] px-4 text-[13.5px]", className)}>
      {t("add")}
    </Button>
  );
}

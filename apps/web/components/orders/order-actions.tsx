"use client";

import type { Order } from "@binah/openapi-client";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { useTranslations } from "next-intl";
import { useFormat } from "@/lib/format";
import { useState } from "react";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { useTrackLoading } from "@/lib/loading";
import { routes } from "@/lib/navigation";
import { cancelOrder, orderBackToCart, type OrderFailure } from "@/lib/orders";

/**
 * What the reader can do with their order (story 07-05): while it awaits payment, « Annuler la
 * commande » behind a confirmation (`AlertOverlay`: a bottom drawer on a phone); once its payment
 * did not come or it was cancelled, « Remettre dans le panier ». Each answer is the API's: the page
 * is read again after a cancel, and the toast names the books that could not go back (a copy
 * deleted since the order included, by its title). Story 08-01: neither while its payment holds money
 * (`paymentHolds`); « Remettre dans le panier » neither while its payment cannot be read.
 */
export function OrderActions({ order, paymentHolds = false, paymentUnread = false }: { order: Pick<Order, "ref" | "status">; paymentHolds?: boolean; paymentUnread?: boolean }) {
  const t = useTranslations("orders");
  const format = useFormat();
  const router = useRouter();
  const trackLoading = useTrackLoading();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  // A refusal speaks the page's language: its code picks our fr/en sentence (the API's message is
  // French only); a code we do not know says the action's own failure.
  function failed(failure: OrderFailure, fallback: string) {
    if (failure.error === "signedOut") return router.refresh();
    if (failure.error === "refused" && t.has(`refused.${failure.code}`)) return toast.error(t(`refused.${failure.code}`));
    toast.error(fallback);
  }

  async function cancel() {
    setBusy(true);
    const answer = await trackLoading(cancelOrder(order.ref));
    setBusy(false);
    if (answer.ok) toast.success(t("cancel.done"));
    else failed(answer, t("cancel.failed"));
    // Cancelled, or refused because it expired meanwhile: the page shows where it stands now.
    router.refresh();
  }

  async function backToCart() {
    setBusy(true);
    const answer = await trackLoading(orderBackToCart(order.ref));
    setBusy(false);
    if (!answer.ok) return failed(answer, t("backToCart.failed"));
    const { added, unavailable } = answer.data;
    const missing = unavailable.length > 0 ? t("backToCart.unavailable", { titles: unavailable.map((line) => format.copyTitle(line.title, line.language)).join(", ") }) : "";
    if (added.length === 0) return toast.error(t("backToCart.none"), { description: missing || undefined });
    const count = added.reduce((sum, line) => sum + line.quantity, 0);
    toast.success(t("backToCart.done", { count }), {
      description: missing || undefined,
      action: { label: t("backToCart.open"), onClick: () => router.push(routes.cart) },
    });
    router.refresh();
  }

  if (paymentHolds) return null;
  if (order.status === "PENDING_PAYMENT")
    return (
      <>
        <Button type="button" variant="outline" className="h-11.5 px-5.5" disabled={busy} onClick={() => setConfirming(true)}>
          {t("cancel.action")}
        </Button>
        <AlertOverlay
          open={confirming}
          onOpenChange={setConfirming}
          title={t("cancel.title")}
          description={t("cancel.description")}
          cancelLabel={t("cancel.keep")}
          confirmLabel={t("cancel.confirm")}
          destructive
          onConfirm={() => void cancel()}
        />
      </>
    );
  if (!paymentUnread && (order.status === "PAYMENT_EXPIRED" || order.status === "CANCELLED"))
    return (
      <Button type="button" variant="ink" className="h-11.5 px-5.5" disabled={busy} onClick={() => void backToCart()}>
        {t("backToCart.action")}
      </Button>
    );
  return null;
}

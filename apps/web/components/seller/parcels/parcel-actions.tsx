"use client";

import { Button } from "@binah/ui/components/button";
import { Link } from "@/i18n/navigation";
import { useRefreshWithLoading, useTrackLoading } from "@/lib/loading";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { routes } from "@/lib/navigation";
import { acceptOrder } from "@/lib/seller-orders";

/**
 * « Accepter » (story 07-06): the order moves to « À préparer »; the page and the « Colis » count
 * read again from the API (`router.refresh`), never guessed here.
 */
export function AcceptButton({ orderRef }: { orderRef: string }) {
  const t = useTranslations("sellerParcels");
  const refresh = useRefreshWithLoading();
  const trackLoading = useTrackLoading();
  const [busy, setBusy] = useState(false);
  async function accept() {
    setBusy(true);
    const outcome = await trackLoading(acceptOrder(orderRef));
    setBusy(false);
    if (outcome.ok) toast.success(t("accepted", { ref: orderRef }));
    else if (!outcome.signedOut) toast.error(t(`errors.${outcome.form ?? "failed"}`));
    // Accepted, signed out (the page then asks to sign in again), or gone: the page reads again.
    if (outcome.ok || outcome.signedOut || outcome.form === "gone") refresh();
  }
  return (
    <Button type="button" size="lg" className="h-10 rounded-full px-5 text-[14px]" disabled={busy} aria-busy={busy || undefined} onClick={accept}>
      {busy ? t("accepting") : t("accept")}
    </Button>
  );
}

/** « Préparer »: the parcel's page (story 07-07). */
export function ParcelLink({ orderRef, action }: { orderRef: string; action: "prepare" | "enterCode" | "view" }) {
  const t = useTranslations("sellerParcels");
  return (
    <Button asChild variant={action === "view" ? "outline" : "ink"} size="lg" className="h-10 rounded-full px-5 text-[14px]">
      <Link href={`${routes.sellerOrders}/${orderRef}`}>{action === "enterCode" ? t("enterCode") : action === "view" ? t("view") : t("prepare")}</Link>
    </Button>
  );
}

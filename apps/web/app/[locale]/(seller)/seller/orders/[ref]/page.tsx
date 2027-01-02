import { EmptyState } from "@binah/ui/components/states";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { ShopDispute } from "@/components/disputes/shop-dispute";
import { TermsPending } from "@/components/legal/terms-pending";
import { ParcelView } from "@/components/seller/parcel/parcel-view";
import { SuspendedNotice } from "@/components/seller/suspended-state";
import { RateReader } from "@/components/reputation/rate-reader";
import { ClientMessages } from "@/components/shell/client-messages";
import { Link } from "@/i18n/navigation";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { readDispute } from "@/lib/disputes";
import { readEscrow } from "@/lib/escrow";
import { readRefunds } from "@/lib/refunds";
import { getMyParcel } from "@/lib/seller-parcel-server";
import { getMySuspension } from "@/lib/shops";
import { awaitsTerms } from "@/lib/terms-page";
import { readOrderRating } from "@/lib/ratings";

export async function generateMetadata({ params }: { params: Promise<{ ref: string }> }): Promise<Metadata> {
  const { ref } = await params;
  const t = await getTranslations("sellerParcel");
  return { title: t("title", { ref: ref.toUpperCase() }) };
}

/**
 * `/seller/orders/{ref}` (story 07-07): « Préparer un colis », one order of the seller's approved
 * shop, read from `@Roles('SELLER')` with the visitor's cookies (the layout's gate is UX only,
 * RULES.md). Another shop's, unknown or unpaid: « introuvable » (the API answers 404). A suspended
 * shop (story 10-03, review 2) reads its parcel under the suspension's band, with no action.
 * Story 09-04: the order's « Litige » (`ShopDispute`), from `/v1/seller/orders/{ref}/dispute`.
 * Story 08-13: where its money stands, from `/v1/seller/orders/{ref}/escrow`, under « Pour vous ».
 * Story 08-07: what was refunded from it, from `/v1/seller/orders/{ref}/refunds`.
 */
export default async function SellerParcelPage({ params }: { params: Promise<{ ref: string }> }) {
  if (await awaitsTerms("seller")) return <TermsPending />;
  const ref = (await params).ref.toUpperCase();
  const client = await visitorApi();
  const [read, suspension, dispute, escrow, refunds] = await Promise.all([getMyParcel(client, ref), getMySuspension(client), readDispute(client, ref, "shop"), readEscrow(client, ref, "shop"), readRefunds(client, ref, "shop")]);
  if (read.kind === "signedOut") return <SessionRefresh next={`${routes.sellerOrders}/${ref}`} />;
  const t = await getTranslations("sellerParcels");
  if (read.kind === "forbidden")
    return <EmptyState linkAs={Link} level={1} label={t("forbidden.label")} title={t("forbidden.title")} description={t("forbidden.description")} />;
  if (read.kind === "notApproved")
    return (
      <EmptyState
        linkAs={Link}
        level={1}
        label={t("notApproved.label")}
        title={t("notApproved.title")}
        description={t("notApproved.description")}
        actions={[{ href: routes.sellOnboarding, label: t("notApproved.action"), variant: "ink" }]}
      />
    );
  if (read.kind === "notFound") {
    const tGone = await getTranslations("sellerParcel.notFound");
    return (
      <EmptyState
        linkAs={Link}
        level={1}
        label={tGone("label")}
        title={tGone("title")}
        description={tGone("description")}
        actions={[{ href: routes.sellerOrders, label: tGone("action"), variant: "ink" }]}
      />
    );
  }
  // Story 18-04: the shop rates the reader once the books are handed over; not while suspended.
  const rating = read.parcel.status === "HANDED_OVER" && !suspension ? await readOrderRating(client, ref, "shop") : null;
  return (
    <ClientMessages segment="sellerParcel">
      {suspension ? <SuspendedNotice since={suspension.since} reason={suspension.reason} /> : null}
      <ParcelView key={`${read.parcel.status}-${read.parcel.readyAt ?? ""}`} parcel={read.parcel} escrow={escrow} refunds={refunds} readOnly={suspension !== null}>
        {dispute.kind === "view" && dispute.view.dispute ? <ShopDispute view={dispute.view} refunds={refunds.refunds} readOnly={suspension !== null} /> : null}
        {rating ? <RateReader orderRef={ref} buyerName={read.parcel.buyer.name} view={rating} /> : null}
      </ParcelView>
    </ClientMessages>
  );
}
